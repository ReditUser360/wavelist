/* ============================================================
     SUPABASE SETUP
     ============================================================ */
  const SUPABASE_URL = 'https://lybkbfuwxpvhrwtiqmkj.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx5YmtiZnV3eHB2aHJ3dGlxbWtqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk4NjM3MTUsImV4cCI6MjEwNTQzOTcxNX0.-if6YoA2tOXeNclHEnZ5GYAKkTbaQCzufLe5gXRt-_M';

  const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  /* ============================================================
     PAGE ROUTING
     ============================================================ */
  /* ============================================================
     PAGE ROUTING — multi-page version
     Each page is now its own HTML file. showPage() navigates
     instead of toggling hidden divs. Same-page calls still
     run that page's refresh logic.
     ============================================================ */
  const PAGE_FILES = { home: 'index.html', list: 'list.html', leaderboard: 'leaderboard.html', submit: 'submit.html', account: 'account.html', event: 'event.html' };
  const CURRENT_PAGE = document.body?.dataset?.page || 'home';
  function runPageLogic(name) {
    document.querySelectorAll('.nav-links button').forEach(b => {
      b.classList.toggle('active', b.dataset.page === name);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (name === 'leaderboard') renderLeaderboard();
    if (name === 'event') { updateEventState(); updateEventStartCountdown(); updateEventCountdown(); if (isEventEnded() || !isEventStarted()) { stopEventAutoRefresh(); } else { updateEventGate(); if (currentUserLoggedIn) { if (currentEventTab === 'leaderboard') { renderEventLeaderboard(); } else { renderEventLevels(); } } startEventAutoRefresh(); } } else { stopEventAutoRefresh(); }
    if (name === 'submit') updateSubmitGate();
    if (name === 'account') renderAccountStats();
    if (name === 'admin') renderAdminSubmissions();
  }
  function showPage(name) {
    if (!PAGE_FILES[name]) return;
    if (name === CURRENT_PAGE) { runPageLogic(name); return; }
    window.location.href = PAGE_FILES[name];
  }

  function showTab(name) {
    document.querySelectorAll('#page-list .tab').forEach(t => {
      t.classList.toggle('active', t.dataset.tab === name);
    });
    document.querySelectorAll('#page-list .tab-panel').forEach(p => p.classList.remove('active'));
    document.getElementById('tab-' + name).classList.add('active');
  }

  function showSubmitTab(name) {
    document.querySelectorAll('#page-submit .tab').forEach(t => {
      t.classList.toggle('active', t.dataset.tab === name);
    });
    document.querySelectorAll('#page-submit .tab-panel').forEach(p => p.classList.remove('active'));
    document.getElementById('tab-' + name).classList.add('active');
  }

  let currentUserLoggedIn = false;

  /* ============================================================
     ADMIN PAGE
     Only shown for this account, and deliberately has no hash
     URL (see the navigation override at the bottom). Hiding it
     here is cosmetic — reading level_submissions is only truly
     locked down if Supabase RLS restricts SELECT on that table
     to this UUID.
     ============================================================ */
  const ADMIN_UUID = '12788a5c-a861-42d2-a0a1-7df1ed3880e4';
  let currentUserIsAdmin = false;
  window.__isWavelistAdmin = false;

  function updateAdminGate() {
    const btn = document.getElementById('nav-admin');
    if (btn) btn.style.display = currentUserIsAdmin ? '' : 'none';
    // If the Admin page is open but this account isn't the admin
    // (e.g. signed out while on it), leave the page.
    if (!currentUserIsAdmin &&
        document.getElementById('page-admin')?.classList.contains('active') &&
        typeof window.showPage === 'function') {
      window.showPage('home');
    }
  }

  let adminSubmissions = [];
  let adminUsernameById = {};
  let currentAdminSubmissionIndex = null;
  let adminPlaceSubmission = null;

  async function renderAdminSubmissions() {
    if (!currentUserIsAdmin) return;
    const container = document.getElementById('admin-submissions-content');
    if (!container) return;
    container.innerHTML = '<div class="loading">Loading submissions…</div>';

    const [subsRes, profilesRes] = await Promise.all([
      supabaseClient.from('level_submissions').select('*'),
      supabaseClient.from('profiles').select('id, username')
    ]);

    adminUsernameById = {};
    if (!profilesRes.error && profilesRes.data) {
      profilesRes.data.forEach(p => { adminUsernameById[p.id] = p.username; });
    }

    const countEl = document.getElementById('admin-submissions-count');

    if (subsRes.error) {
      if (countEl) countEl.textContent = '';
      container.innerHTML = `<div class="empty-state"><strong>Couldn't load submissions</strong>${escapeHtml(subsRes.error.message)}</div>`;
      return;
    }

    adminSubmissions = subsRes.data || [];
    // Newest first when the table has a created_at column.
    if (adminSubmissions.some(s => s.created_at)) {
      adminSubmissions.sort((a, b) =>
        String(b.created_at || '').localeCompare(String(a.created_at || '')));
    }

    if (countEl) {
      countEl.textContent = adminSubmissions.length
        ? `· ${adminSubmissions.length} pending`
        : '';
    }

    if (adminSubmissions.length === 0) {
      container.innerHTML = '<div class="empty-state"><strong>No submissions</strong>The level_submissions table is empty, or RLS is not letting this account read it.</div>';
      return;
    }

    container.innerHTML = adminSubmissions.map((s, i) => {
      const title = escapeHtml(s.name || 'Untitled level') +
        (s.level_id ? ` <span class="level-id">(${escapeHtml(s.level_id)})</span>` : '');
      const subParts = [s.creators, s.publisher ? 'Published by ' + s.publisher : '']
        .filter(Boolean).map(escapeHtml).join(' | ');
      const submitter = adminUsernameById[s.user_id] || '';
      const date = s.created_at ? formatAdminDate(s.created_at) : '';
      const meta = [submitter ? 'Submitted by ' + escapeHtml(submitter) : '',
                    date ? escapeHtml(date) : '']
        .filter(Boolean).join('<br>');
      return `
        <div class="admin-submission-row" onclick="openAdminSubmissionModal(${i})">
          <div class="admin-submission-info">
            <div class="admin-submission-title">${title}</div>
            <div class="admin-submission-sub">${subParts || 'Unknown creators'}</div>
          </div>
          <div class="admin-submission-meta">${meta}</div>
        </div>`;
    }).join('');
  }

  function formatAdminDate(value) {
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit'
    });
  }

  const ADMIN_FIELD_LABELS = {
    id: 'Row ID',
    name: 'Level Name',
    level_id: 'Level ID',
    creators: 'Creator(s)',
    publisher: 'Publisher',
    verifier: 'Verifier',
    verifier_username: 'Verifier Username',
    user_id: 'Submitted By',
    created_at: 'Submitted At',
    updated_at: 'Updated At'
  };
  const ADMIN_FIELD_ORDER = [
    'id', 'name', 'level_id', 'creators', 'publisher', 'verifier',
    'verifier_username', 'user_id',
    'created_at', 'updated_at'
  ];

  function adminFieldValueHtml(key, value) {
    if (value === null || value === undefined || value === '') {
      return '<span class="admin-field-empty">(empty)</span>';
    }
    if (typeof value === 'object') {
      return `<span class="admin-field-raw">${escapeHtml(JSON.stringify(value, null, 2))}</span>`;
    }
    const text = String(value);
    // UUID columns: show the username too when we know it.
    if ((key === 'user_id' || key === 'verifier') && adminUsernameById[text]) {
      return `${escapeHtml(adminUsernameById[text])}<span class="admin-field-raw">${escapeHtml(text)}</span>`;
    }
    if (key.endsWith('_at') && !isNaN(new Date(text).getTime())) {
      return `${escapeHtml(formatAdminDate(text))}<span class="admin-field-raw">${escapeHtml(text)}</span>`;
    }
    if (/^https?:\/\//i.test(text)) {
      return `<a href="${escapeHtml(text)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;
    }
    return formatMultiline(text);
  }

  function openAdminSubmissionModal(index) {
    const s = adminSubmissions[index];
    if (!s) return;
    currentAdminSubmissionIndex = index;

    const titleEl = document.getElementById('admin-modal-title');
    titleEl.textContent = (s.name || 'Untitled level') +
      (s.level_id ? ` (${s.level_id})` : '');

    // Big embedded video. Only embed actual YouTube links — anything
    // else just shows as a link so it doesn't become a broken embed.
    const videoEl = document.getElementById('admin-modal-video');
    const videoUrl = typeof s.video_url === 'string' ? s.video_url.trim() : '';
    const isYouTube = /youtube\.com|youtu\.be/i.test(videoUrl);
    const embedUrl = isYouTube ? toYouTubeEmbed(videoUrl) : '';
    if (embedUrl) {
      videoEl.innerHTML = `<iframe src="${escapeHtml(embedUrl)}" title="Verification video" loading="lazy" allowfullscreen allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe>`;
    } else if (videoUrl) {
      videoEl.innerHTML = `<div class="admin-modal-video-empty">This video link can't be embedded:<br><a href="${escapeHtml(videoUrl)}" target="_blank" rel="noopener" style="color:var(--accent-2)">${escapeHtml(videoUrl)}</a></div>`;
    } else {
      videoEl.innerHTML = '<div class="admin-modal-video-empty">No verification video on this submission.</div>';
    }

    // Every column on the row except video_url (the embed above covers
    // it) and contact_info (no longer used), known ones first in a
    // sensible order, then anything else the table has.
    const keys = Object.keys(s)
      .filter(key => key !== 'video_url' && key !== 'contact_info')
      .sort((a, b) => {
      const ia = ADMIN_FIELD_ORDER.indexOf(a);
      const ib = ADMIN_FIELD_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
        return a.localeCompare(b);
      });

    document.getElementById('admin-modal-fields').innerHTML = keys.map(key => {
      const label = ADMIN_FIELD_LABELS[key] ||
        key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      return `
        <div class="admin-field">
          <div class="admin-field-label">${escapeHtml(label)} <span class="admin-field-column">${escapeHtml(key)}</span></div>
          <div class="admin-field-value">${adminFieldValueHtml(key, s[key])}</div>
        </div>`;
    }).join('');

    document.getElementById('admin-submission-modal').classList.add('show');
  }

  function closeAdminSubmissionModal() {
    document.getElementById('admin-submission-modal').classList.remove('show');
    // Clear the iframe so the video stops playing.
    document.getElementById('admin-modal-video').innerHTML = '';
  }

  document.getElementById('admin-submission-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'admin-submission-modal') closeAdminSubmissionModal();
  });

  /* ============================================================
     ADMIN — ADD TO LEVELS TABLE
     Prefills every editable levels column from the submission.
     Placement goes through the add_level_at_position Postgres
     function, which shifts every level at or below the chosen
     position down by one, inserts the new level, and deletes
     the submission — all in one transaction, so a failure
     halfway through changes nothing.
     Not shown, filled automatically on insert:
       id           auto-generated by the table
       points       always 247 (outdated system, frontend ignores it)
       created_at   autofills when the row is added
       contact_info omitted, defaults to NULL
       submitted_by taken from the submission row (its user_id)
     ============================================================ */
  async function openAdminPlaceModal() {
    const s = adminSubmissions[currentAdminSubmissionIndex];
    if (!s) return;
    adminPlaceSubmission = s;

    const setVal = (id, value) => {
      document.getElementById(id).value = value == null ? '' : String(value);
    };
    setVal('place-position', '');
    setVal('place-name', s.name);
    setVal('place-level-id', s.level_id);
    setVal('place-level-creators', s.creators);
    setVal('place-publisher', s.publisher);
    setVal('place-level-verifier', s.verifier);
    setVal('place-video-url', s.video_url);
    setVal('place-special', s.special);

    const submitterId = s.submitted_by || s.user_id || '';
    const submitterName = adminUsernameById[submitterId];
    document.getElementById('admin-place-note').textContent =
      'Prefilled from the submission — edit anything before adding. ' +
      'Points will be set to 247 and submitted_by to ' +
      (submitterName ? submitterName + ' (' + submitterId + ')' : submitterId || 'the submitter') +
      ' automatically.';

    const verifierName = s.verifier_username ||
      (s.verifier ? adminUsernameById[s.verifier] : '');
    document.getElementById('place-verifier-hint').textContent = verifierName
      ? 'Verifier username: ' + verifierName + '. Clear this field if the verifier is not registered on the Wavelist.'
      : 'Leave blank if the verifier is not registered on the Wavelist.';

    document.getElementById('admin-place-modal').classList.add('show');

    // Prefill position with the next spot at the end of the list,
    // unless something was already typed while this was loading.
    const posEl = document.getElementById('place-position');
    posEl.placeholder = 'Loading…';
    const { data, error } = await supabaseClient
      .from('levels')
      .select('position')
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      posEl.placeholder = 'Enter position';
    } else {
      posEl.placeholder = '';
      if (posEl.value === '') {
        posEl.value = String(((data && data.position) || 0) + 1);
      }
    }
  }

  function closeAdminPlaceModal() {
    document.getElementById('admin-place-modal').classList.remove('show');
  }

  document.getElementById('admin-place-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'admin-place-modal') closeAdminPlaceModal();
  });

  async function submitAdminPlaceLevel() {
    if (!currentUserIsAdmin || !adminPlaceSubmission) return;
    const s = adminPlaceSubmission;

    const getVal = id => String(document.getElementById(id).value || '').trim();
    const positionText = getVal('place-position');
    const position = Number(positionText);
    const name = getVal('place-name');
    const levelId = getVal('place-level-id');
    const creators = getVal('place-level-creators');
    const publisher = getVal('place-publisher');
    const verifier = getVal('place-level-verifier');
    const videoUrl = getVal('place-video-url');
    const special = getVal('place-special');

    if (!positionText || !Number.isInteger(position) || position < 1) {
      return toast('Position must be a whole number of 1 or more.');
    }
    if (!name || !levelId || !creators || !publisher || !videoUrl) {
      return toast('Please fill in name, level ID, creators, publisher, and verification video.');
    }
    if (verifier &&
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(verifier)) {
      return toast('Verifier must be a Wavelist account UUID, or blank.');
    }

    setLoading('admin-place-submit-btn', true, 'Adding…', 'Add level');

    // One database function does the whole placement atomically:
    // shift levels at/below the chosen position down by one,
    // insert the new level there, and delete the submission.
    const { data: placed, error: placeError } = await supabaseClient
      .rpc('add_level_at_position', {
        p_level: {
          position: position,
          name: name,
          level_id: levelId,
          level_creators: creators,
          level_verifier: verifier || null,
          publisher: publisher,
          video_url: videoUrl,
          special: special,
          points: 247,
          submitted_by: s.submitted_by || s.user_id || null
        },
        p_submission_id: s.id == null ? null : String(s.id)
      });

    if (placeError) {
      setLoading('admin-place-submit-btn', false, '', 'Add level');
      return toast('Could not add level: ' + placeError.message);
    }

    // The function clamps a position past the end of the list to
    // the next spot, so report where it actually landed.
    const placedPosition = (placed && placed.position) || position;

    setLoading('admin-place-submit-btn', false, '', 'Add level');
    closeAdminPlaceModal();
    closeAdminSubmissionModal();
    adminPlaceSubmission = null;
    renderAdminSubmissions();

    toast('Added "' + name + '" at #' + placedPosition + ' to the levels table.');
  }

  function updateSubmitGate() {
    const locked  = document.getElementById('submit-locked');
    const content = document.getElementById('submit-content');
    if (!locked || !content) return;
    if (currentUserLoggedIn) {
      locked.style.display  = 'none';
      content.style.display = 'block';
    } else {
      locked.style.display  = 'block';
      content.style.display = 'none';
    }
  }

  /* ============================================================
     CHANGELOG
     ============================================================ */
  async function renderChangelog() {
    const container = document.getElementById('changelog-content');
    if (!container) return;
    container.innerHTML = '<div class="loading">Loading changelog…</div>';

    const { data: entries, error } = await supabaseClient
      .from('changelog')
      .select('id, header, change, reason, created_at')
      .order('created_at', { ascending: false, nullsFirst: false });

    if (error) {
      container.innerHTML = `<div class="empty-state"><strong>Couldn't load changelog</strong>${escapeHtml(error.message)}</div>`;
      return;
    }

    if (!entries || entries.length === 0) {
      container.innerHTML = '<div class="empty-state"><strong>No changes yet</strong>List updates and changes will be logged here.</div>';
      return;
    }

    container.innerHTML = entries.map(entry => {
      const headerHtml = `<div class="changelog-date">${escapeHtml(entry.header || '')}</div>`;

      const changeHtml = `
        <div class="changelog-field">
          <div class="changelog-label">Change:</div>
          <div class="changelog-value">${formatMultiline(entry.change)}</div>
        </div>
      `;

      let reasonHtml = '';
      if (entry.reason && entry.reason.trim() !== '') {
        reasonHtml = `
          <div class="changelog-field">
            <div class="changelog-label">Reason:</div>
            <div class="changelog-value">${formatMultiline(entry.reason)}</div>
          </div>
        `;
      }

      return `
        <div class="changelog-entry">
          ${headerHtml}
          ${changeHtml}
          ${reasonHtml}
        </div>
      `;
    }).join('');
  }

  /* ============================================================
     TOAST
     ============================================================ */
  let toastTimer;
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
  }

  function switchAuth(mode) {
    const loginCard = document.getElementById('login-card');
    const signupCard = document.getElementById('signup-card');
    if (loginCard) loginCard.style.display  = mode === 'login'  ? 'block' : 'none';
    if (signupCard) signupCard.style.display = mode === 'signup' ? 'block' : 'none';
  }

  function usernameToEmail(username) {
    return username.toLowerCase() + '@wavelist.local';
  }

  function setLoading(btnId, isLoading, loadingText, defaultText) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.disabled = isLoading;
    btn.textContent = isLoading ? loadingText : defaultText;
  }

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatMultiline(str) {
    if (str == null) return '';
    return escapeHtml(str).replace(/\n/g, '<br>');
  }

  function toYouTubeEmbed(url) {
    if (!url) return '';
    try {
      let videoId = '';
      if (url.includes('youtu.be/')) {
        videoId = url.split('youtu.be/')[1].split(/[?&]/)[0];
      } else if (url.includes('youtube.com/watch')) {
        const params = new URLSearchParams(url.split('?')[1] || '');
        videoId = params.get('v') || '';
      } else if (url.includes('youtube.com/embed/')) {
        videoId = url.split('youtube.com/embed/')[1].split(/[?&]/)[0];
      } else if (url.includes('youtube.com/shorts/')) {
        videoId = url.split('youtube.com/shorts/')[1].split(/[?&]/)[0];
      } else {
        videoId = url.trim();
      }
      if (!videoId) return '';
      return `https://www.youtube-nocookie.com/embed/${videoId}`;
    } catch (e) {
      return '';
    }
  }

  function formatPoints(pts) {
    const n = Number(pts || 0);
    return n.toFixed(1);
  }

  /**
   * Calculate a level's points from its rank (position), using the
   * formula y = round(100 * (1/100)^((x-1)/49), 1), so rank 1 = 100 pts
   * and rank 50 = 1 pt. Rounds to the nearest 10th.
   */
  function calculatePoints(position) {
    const x = Number(position);
    if (!x || x < 1) return 0;
    const raw = 100 * Math.pow(1 / 100, (x - 1) / 49);
    return Math.round(raw * 10) / 10;
  }

  function ensureDiscordPrefix(raw) {
    const trimmed = (raw || '').trim();
    if (!trimmed) return '';
    return trimmed.startsWith('@') ? trimmed : '@' + trimmed;
  }

  /* ============================================================
     EXTERNAL LINK CONFIRMATION
     ============================================================ */
  let pendingExternalUrl = null;

  function closeAllModals() {
    document.querySelectorAll('.modal-overlay.show').forEach(m => m.classList.remove('show'));
  }

  function requestExternalRedirect(url) {
    if (!url) return;
    closeAllModals();
    pendingExternalUrl = url;
    document.getElementById('external-url').textContent = url;
    document.getElementById('external-modal').classList.add('show');
  }

  function closeExternalModal() {
    pendingExternalUrl = null;
    document.getElementById('external-url').textContent = '—';
    document.getElementById('external-modal').classList.remove('show');
  }

  function confirmExternalRedirect() {
    const url = pendingExternalUrl;
    pendingExternalUrl = null;
    document.getElementById('external-url').textContent = '—';
    document.getElementById('external-modal').classList.remove('show');
    if (url) window.open(url, '_blank', 'noopener');
  }

  document.getElementById('external-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'external-modal') closeExternalModal();
  });

  // Intercept clicks on any element with class "external-link".
  document.body.addEventListener('click', (e) => {
    const anchor = e.target.closest('a.external-link');
    if (anchor) {
      e.preventDefault();
      requestExternalRedirect(anchor.getAttribute('href'));
    }
  });

  /* ============================================================
     MORE INFO ON RECORDS MODAL
     ============================================================ */
  function openRecordsInfoModal() {
    document.getElementById('records-info-modal').classList.add('show');
  }

  function closeRecordsInfoModal() {
    document.getElementById('records-info-modal').classList.remove('show');
  }

  document.getElementById('records-info-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'records-info-modal') closeRecordsInfoModal();
  });

  /* ============================================================
     SIGNUP
     ============================================================ */
  async function signup() {
    const username = document.getElementById('su-user').value.trim();
    const password = document.getElementById('su-pass').value;
    const gd       = document.getElementById('su-gd').value.trim();
    const discord  = ensureDiscordPrefix(document.getElementById('su-discord').value);

    if (!username || !password || !gd || !discord || discord === '@') {
      return toast('Please fill in all fields.');
    }

    setLoading('signup-btn', true, 'Creating account…', 'Create Account');

    const { data: existing, error: checkError } = await supabaseClient
      .from('profiles')
      .select('username')
      .eq('username', username)
      .maybeSingle();

    if (checkError) {
      setLoading('signup-btn', false, '', 'Create Account');
      return toast('Error checking username: ' + checkError.message);
    }

    if (existing) {
      setLoading('signup-btn', false, '', 'Create Account');
      return toast('That username is already taken.');
    }

    const { data, error } = await supabaseClient.auth.signUp({
      email: usernameToEmail(username),
      password: password,
      options: {
        data: {
          username: username,
          gd_username: gd,
          discord_username: discord
        }
      }
    });

    if (error) {
      setLoading('signup-btn', false, '', 'Create Account');
      return toast('Signup failed: ' + error.message);
    }

    setLoading('signup-btn', false, '', 'Create Account');

    document.getElementById('su-user').value = '';
    document.getElementById('su-pass').value = '';
    document.getElementById('su-gd').value = '';
    document.getElementById('su-discord').value = '';

    toast('Account created! You are now logged in.');
    await refreshAuthState();
  }

  /* ============================================================
     LOGIN
     ============================================================ */
  async function login() {
    const username = document.getElementById('login-user').value.trim();
    const password = document.getElementById('login-pass').value;

    if (!username || !password) {
      return toast('Please enter your username and password.');
    }

    setLoading('login-btn', true, 'Logging in…', 'Log In');

    const { error } = await supabaseClient.auth.signInWithPassword({
      email: usernameToEmail(username),
      password: password
    });

    setLoading('login-btn', false, '', 'Log In');

    if (error) {
      return toast('Invalid username or password.');
    }

    document.getElementById('login-user').value = '';
    document.getElementById('login-pass').value = '';

    toast('Logged in!');
    await refreshAuthState();
  }

  /* ============================================================
     LOGOUT (with confirmation modal)
     ============================================================ */
  function openLogoutModal() {
    document.getElementById('logout-modal').classList.add('show');
  }

  function closeLogoutModal() {
    document.getElementById('logout-modal').classList.remove('show');
  }

  async function confirmLogout() {
    closeLogoutModal();
    await supabaseClient.auth.signOut();
    toast('Logged out.');
    await refreshAuthState();
  }

  document.getElementById('logout-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'logout-modal') closeLogoutModal();
  });

  /* ============================================================
     CHANGE USERNAME
     ============================================================ */
  async function changeUsername() {
    const newName = document.getElementById('new-user').value.trim();
    if (!newName) return toast('Enter a new username.');

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return toast('You are not logged in.');

    const { data: existing } = await supabaseClient
      .from('profiles')
      .select('username')
      .eq('username', newName)
      .maybeSingle();

    if (existing) return toast('That username is already taken.');

    const { error } = await supabaseClient
      .from('profiles')
      .update({ username: newName })
      .eq('id', user.id);

    if (error) return toast('Update failed: ' + error.message);

    toast('Username updated.');
    await refreshAuthState();
  }

  /* ============================================================
     CHANGE GD USERNAME
     ============================================================ */
  async function changeGD() {
    const newGD = document.getElementById('new-gd').value.trim();
    if (!newGD) return toast('Enter a new GD username.');

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return toast('You are not logged in.');

    const { error } = await supabaseClient
      .from('profiles')
      .update({ gd_username: newGD })
      .eq('id', user.id);

    if (error) return toast('Update failed: ' + error.message);

    toast('GD username updated.');
    await refreshAuthState();
  }

  /* ============================================================
     CHANGE DISCORD USERNAME
     ============================================================ */
  async function changeDiscord() {
    const newDisc = ensureDiscordPrefix(document.getElementById('new-discord').value);
    if (!newDisc || newDisc === '@') return toast('Enter a new Discord username.');

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return toast('You are not logged in.');

    const { error } = await supabaseClient
      .from('profiles')
      .update({ discord_username: newDisc })
      .eq('id', user.id);

    if (error) return toast('Update failed: ' + error.message);

    toast('Discord username updated.');
    await refreshAuthState();
  }

  /* ============================================================
     CHANGE PASSWORD
     ============================================================ */
  async function changePassword() {
    const newPass     = document.getElementById('new-pass').value;
    const confirmPass = document.getElementById('confirm-pass').value;

    if (!newPass || !confirmPass) {
      return toast('Please fill in both password fields.');
    }
    if (newPass.length < 6) {
      return toast('New password must be at least 6 characters.');
    }
    if (newPass !== confirmPass) {
      return toast('Passwords do not match.');
    }

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return toast('You are not logged in.');

    setLoading('change-pass-btn', true, 'Updating…', 'Update Password');

    const { error } = await supabaseClient.auth.updateUser({ password: newPass });

    setLoading('change-pass-btn', false, '', 'Update Password');

    if (error) {
      return toast('Update failed: ' + error.message);
    }

    document.getElementById('new-pass').value = '';
    document.getElementById('confirm-pass').value = '';

    toast('Password updated.');
  }

  /* ============================================================
     REFRESH AUTH STATE
     ============================================================ */
  async function refreshAuthState() {
    const { data: { user } } = await supabaseClient.auth.getUser();

    currentUserLoggedIn = !!user;
    currentUserIsAdmin = !!user && user.id === ADMIN_UUID;
    window.__isWavelistAdmin = currentUserIsAdmin;
    updateAdminGate();

    const authView    = document.getElementById('auth-view');
    const profileView = document.getElementById('profile-view');
    const subtitle    = document.getElementById('account-subtitle');

    if (user) {
      const { data: profile, error } = await supabaseClient
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (error || !profile) {
        console.error('Profile fetch error:', error);
        if (authView) authView.style.display = 'block';
        if (profileView) profileView.style.display = 'none';
        if (subtitle) subtitle.textContent = 'Sign in or create an account';
      } else {
        if (authView) authView.style.display = 'none';
        if (profileView) profileView.style.display = 'block';
        if (subtitle) subtitle.textContent = 'Manage your account';
        const pUserEl = document.getElementById('p-user');
        const pGdEl = document.getElementById('p-gd');
        const pDiscordEl = document.getElementById('p-discord');
        if (pUserEl) pUserEl.textContent = profile.username;
        if (pGdEl) pGdEl.textContent = profile.gd_username;
        if (pDiscordEl) pDiscordEl.textContent = profile.discord_username;
        const newUserEl = document.getElementById('new-user');
        const newGdEl = document.getElementById('new-gd');
        const newDiscordEl = document.getElementById('new-discord');
        const newPassEl = document.getElementById('new-pass');
        const confirmPassEl = document.getElementById('confirm-pass');
        if (newUserEl) newUserEl.value = '';
        if (newGdEl) newGdEl.value = '';
        if (newDiscordEl) newDiscordEl.value = '';
        if (newPassEl) newPassEl.value = '';
        if (confirmPassEl) confirmPassEl.value = '';

        await renderAccountStats();
      }
    } else {
      if (authView) authView.style.display = 'block';
      if (profileView) profileView.style.display = 'none';
      if (subtitle) subtitle.textContent = 'Sign in or create an account';
    }

    renderHeroAuthButtons(!!user);
    updateSubmitGate();
    updateEventGate();
    if (!!user && document.getElementById('page-event')?.classList.contains('active')) { renderEventLevels(); startEventAutoRefresh(); } else if (!user) { stopEventAutoRefresh(); }
  }

  function renderHeroAuthButtons(loggedIn) {
    const container = document.getElementById('hero-auth-buttons');
    if (!container) return;

    if (loggedIn) {
      container.innerHTML = `
        <button class="btn" onclick="openStatsModal()">Statistics</button>
        <button class="btn" onclick="showPage('account')">View Account</button>
        <button class="btn danger" onclick="openLogoutModal()">Sign Out</button>
      `;
    } else {
      container.innerHTML = `
        <button class="btn" onclick="openStatsModal()">Statistics</button>
        <button class="btn" onclick="showPage('account')">Sign In</button>
      `;
    }
  }

  /* ============================================================
     DONATE MODAL
     ============================================================ */
  function openDonateModal() {
    document.getElementById('donate-modal').classList.add('show');
  }

  function closeDonateModal() {
    document.getElementById('donate-modal').classList.remove('show');
  }

  document.getElementById('donate-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'donate-modal') closeDonateModal();
  });

  /* ============================================================
     STATISTICS MODAL
     ============================================================ */
  async function openStatsModal() {
    document.getElementById('stats-levels').textContent          = '…';
    document.getElementById('stats-records').textContent         = '…';
    document.getElementById('stats-profiles').textContent        = '…';
    document.getElementById('stats-pending-records').textContent = '…';
    document.getElementById('stats-total-points').textContent    = '…';
    document.getElementById('stats-changelog').textContent       = '…';
    document.getElementById('stats-modal').classList.add('show');

    const [
      levelsRes,
      recordsRes,
      profilesRes,
      pendingRecordsRes,
      changelogRes,
      allLevelsRes,
      allRecordsRes
    ] = await Promise.all([
      supabaseClient.from('levels').select('*', { count: 'exact', head: true }),
      supabaseClient.from('records').select('*', { count: 'exact', head: true }).eq('status', 'accepted'),
      supabaseClient.from('profiles').select('*', { count: 'exact', head: true }),
      supabaseClient.from('records').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      supabaseClient.from('changelog').select('*', { count: 'exact', head: true }),
      supabaseClient.from('levels').select('id, position'),
      supabaseClient.from('records').select('user_id, level_id')
        .eq('status', 'accepted')
        .eq('percent', 100)
    ]);

    const setStat = (id, res) => {
      const el = document.getElementById(id);
      if (res.error) {
        console.error('Stats query error for ' + id + ':', res.error);
        el.textContent = '—';
        return;
      }
      el.textContent = res.count != null ? res.count : '0';
    };

    setStat('stats-levels', levelsRes);
    setStat('stats-records', recordsRes);
    setStat('stats-profiles', profilesRes);
    setStat('stats-pending-records', pendingRecordsRes);
    setStat('stats-changelog', changelogRes);

    const pointsEl = document.getElementById('stats-total-points');
    if (allLevelsRes.error || allRecordsRes.error) {
      console.error('Stats query error for total points:', allLevelsRes.error || allRecordsRes.error);
      pointsEl.textContent = '—';
    } else {
      const levelPoints = {};
      (allLevelsRes.data || []).forEach(l => {
        levelPoints[l.id] = calculatePoints(l.position);
      });

      let totalPoints = 0;
      (allRecordsRes.data || []).forEach(r => {
        totalPoints += levelPoints[r.level_id] || 0;
      });

      pointsEl.textContent = formatPoints(totalPoints);
    }
  }

  function closeStatsModal() {
    document.getElementById('stats-modal').classList.remove('show');
  }

  document.getElementById('stats-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'stats-modal') closeStatsModal();
  });

  /* ============================================================
     MAINLIST
     ============================================================ */
  async function renderMainlist() {
    const container = document.getElementById('mainlist-content');
    if (!container) return;
    container.innerHTML = '<div class="loading">Loading mainlist…</div>';

    const [levelsRes, profilesRes] = await Promise.all([
      supabaseClient.from('levels').select('*').order('position', { ascending: true }),
      supabaseClient.from('profiles').select('id, username')
    ]);

    if (levelsRes.error) {
      container.innerHTML = `<div class="empty-state"><strong>Couldn't load mainlist</strong>${escapeHtml(levelsRes.error.message)}</div>`;
      return;
    }

    const usernameById = {};
    if (!profilesRes.error && profilesRes.data) {
      profilesRes.data.forEach(p => { usernameById[p.id] = p.username; });
    }

    window.__levels = levelsRes.data || [];
    window.__usernameById = usernameById;

    const levels = levelsRes.data;
    if (!levels || levels.length === 0) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = levels.map(level => {
      const rank = level.position;
      const name = escapeHtml(level.name || '');
      const id   = level.level_id ? escapeHtml(level.level_id) : '';
      const creators = escapeHtml(level.level_creators || '');

      let verifierHtml = '';
      let verifierDisplay = '';
      if (level.level_verifier && usernameById[level.level_verifier]) {
        verifierDisplay = usernameById[level.level_verifier];
        const vid = level.level_verifier;
        verifierHtml = `<span class="level-verifier-name" onclick="event.stopPropagation(); openProfileModalById('${vid}')">${escapeHtml(verifierDisplay)}</span>`;
      } else if (level.level_verifier) {
        verifierHtml = 'Unknown verifier';
      } else {
        verifierHtml = 'Verifier is not registered on the Wavelist';
      }

      const points = calculatePoints(rank);
      const pointsDisplay = formatPoints(points);

      let titleHtml = `${rank}. ${name}`;
      if (id) {
        titleHtml += ` (<span class="level-id" onclick="event.stopPropagation(); copyLevelId('${id}')" title="Click to copy">${id}</span>)`;
      }

      let subHtml = '';
      if (creators && verifierHtml) {
        subHtml = `${creators} | ${verifierHtml}`;
      } else if (creators) {
        subHtml = creators;
      } else if (verifierHtml) {
        subHtml = verifierHtml;
      } else {
        subHtml = 'Unknown';
      }

      let submittedHtml = '';
      if (level.submitted_by && usernameById[level.submitted_by]) {
        submittedHtml = `<div class="level-submitted">Submitted by ${escapeHtml(usernameById[level.submitted_by])}</div>`;
      }

      const embedUrl = toYouTubeEmbed(level.video_url);
      const iframeHtml = embedUrl
        ? `<div class="level-iframe-wrap"><iframe src="${escapeHtml(embedUrl)}" loading="lazy" allowfullscreen allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe></div>`
        : `<div class="level-iframe-wrap"></div>`;

      const isVoV = isVoVLevel(level);

      return `
        <div class="level-row${isVoV ? ' is-vov' : ''}" onclick="openLevelModal(${level.id})">
          ${iframeHtml}
          <div class="level-info">
            <div class="level-title">${titleHtml}</div>
            <div class="level-sub">${subHtml}</div>
          </div>
          <div class="level-points">${pointsDisplay}<span> pts</span></div>
          ${submittedHtml}
        </div>
      `;
    }).join('');
  }

  function copyLevelId(id) {
    if (!id) return;
    navigator.clipboard.writeText(id)
      .then(() => toast(`Copied level ID: ${id}`))
      .catch(() => toast('Failed to copy'));
  }

  /* ============================================================
     EVENT - OPEN VERIFICATIONS
     Gated like Submit page: only signed-in users can see / participate.
     State is driven ONLY by verification_video in event_levels:
       ''          = Not verified yet / open
       'verified'  = Verified / added to list
       other text  = Verification under review (YouTube link)
     Event ends 2027-02-01 - no new submissions after that.
     Auto-refreshes every 10s while on the Event page so a level
     that someone else just submitted for flips to Under review
     for everyone else. The submit itself is also atomic
     (only succeeds if still open), so even two submits inside
     the same 10s window can't override each other.
     ============================================================ */
  // Event ends at ONE fixed instant for everyone: Feb 1, 2027 at 12:00 AM GMT
  // (UTC+0). GMT is the universal anchor - every other time zone is just
  // that same moment shown on a different clock. Using a UTC timestamp
  // means it does NOT shift per visitor.
  // Event starts at ONE fixed instant for everyone: Dec 1, 2026 at 12:00 AM GMT
  // (UTC+0). Same idea as the end date - GMT is the universal anchor.
  // Event starts at ONE fixed instant for everyone: Dec 1, 2026 at 12:00 AM GMT
  // (UTC+0). Same idea as the end date - GMT is the universal anchor.
  const REAL_EVENT_START_DATE = new Date('2026-12-01T00:00:00Z');
  const EVENT_START_DATE = new Date(REAL_EVENT_START_DATE);
  const REAL_EVENT_END_DATE = new Date('2027-02-01T00:00:00Z');
  const EVENT_END_DATE = new Date(REAL_EVENT_END_DATE);
  const EVENT_REFRESH_MS = 10000;
  let currentEventLevelId = null;
  let eventRefreshInterval = null;

  function isEventEnded() {
    return new Date() >= EVENT_END_DATE;
  }

  function isEventStarted() {
    return new Date() >= EVENT_START_DATE;
  }

  let eventCountdownInterval = null;
  let eventStartCountdownInterval = null;

  // Three states: 'not-started' (plain countdown) -> 'live' (vibrant event)
  // -> 'ended' (ended screen). Exactly one is visible at a time.
  // BUG FIX: this runs every second from the countdowns. It used to
  // close the timezones modals on EVERY tick, so opening the modal
  // in the pre-start state flashed it for <1s and then it vanished.
  // Now modals are only closed when the state actually CHANGES
  // (e.g. pre-start -> live, or live -> ended). Same-state ticks
  // just re-apply the show/hide styles and leave open modals alone.
  let lastEventState = null;

  function updateEventState() {
    const page = document.getElementById('page-event');
    const notStartedEl = document.getElementById('event-not-started');
    const main = document.getElementById('event-main');
    const endedEl = document.getElementById('event-ended');
    if (!main || !endedEl || !notStartedEl) return isEventEnded() ? 'ended' : (!isEventStarted() ? 'not-started' : 'live');
    const state = isEventEnded() ? 'ended' : (!isEventStarted() ? 'not-started' : 'live');
    const stateChanged = (state !== lastEventState);
    lastEventState = state;
    if (state === 'ended') {
      notStartedEl.style.display = 'none';
      main.style.display = 'none';
      endedEl.style.display = 'block';
      page?.classList.remove('pre-start');
    } else if (state === 'not-started') {
      notStartedEl.style.display = 'block';
      main.style.display = 'none';
      endedEl.style.display = 'none';
      page?.classList.add('pre-start');
    } else {
      notStartedEl.style.display = 'none';
      main.style.display = 'block';
      endedEl.style.display = 'none';
      page?.classList.remove('pre-start');
    }
    // Only on a real transition: stop auto-refresh and close any
    // open event modals (including the timezones modals). On every
    // other 1-second tick, do NOT touch modals.
    if (stateChanged && state !== 'live') {
      stopEventAutoRefresh();
      ['event-level-modal', 'event-verify-modal', 'event-verify-cancel-modal', 'event-timezones-modal', 'event-start-timezones-modal', 'event-profile-modal'].forEach(id => {
        document.getElementById(id)?.classList.remove('show');
      });
      currentEventLevelId = null;
    }
    return state;
  }

  // Kept for existing callers - true only when fully ended.
  function updateEventEndedState() {
    return updateEventState() === 'ended';
  }

  function updateEventStartCountdown() {
    if (updateEventState() !== 'not-started') return;
    const daysEl = document.getElementById('event-start-countdown-days');
    const hoursEl = document.getElementById('event-start-countdown-hours');
    const minutesEl = document.getElementById('event-start-countdown-minutes');
    const secondsEl = document.getElementById('event-start-countdown-seconds');
    if (!daysEl || !hoursEl || !minutesEl || !secondsEl) return;
    const diff = EVENT_START_DATE - new Date();
    if (diff <= 0) {
      updateEventState();
      updateEventCountdown();
      return;
    }
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    daysEl.textContent = String(days);
    hoursEl.textContent = String(hours).padStart(2, '0');
    minutesEl.textContent = String(minutes).padStart(2, '0');
    secondsEl.textContent = String(seconds).padStart(2, '0');
  }

  function startEventStartCountdown() {
    if (eventStartCountdownInterval) return;
    updateEventStartCountdown();
    eventStartCountdownInterval = setInterval(updateEventStartCountdown, 1000);
  }

  function updateEventCountdown() {
    const _state = updateEventState();
    if (_state !== 'live') return;
    const daysEl = document.getElementById('event-countdown-days');
    const hoursEl = document.getElementById('event-countdown-hours');
    const minutesEl = document.getElementById('event-countdown-minutes');
    const secondsEl = document.getElementById('event-countdown-seconds');
    if (!daysEl || !hoursEl || !minutesEl || !secondsEl) return;
    const diff = EVENT_END_DATE - new Date();
    if (diff <= 0) {
      updateEventState();
      return;
    }
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    daysEl.textContent = String(days);
    hoursEl.textContent = String(hours).padStart(2, '0');
    minutesEl.textContent = String(minutes).padStart(2, '0');
    secondsEl.textContent = String(seconds).padStart(2, '0');
  }

  function startEventCountdown() {
    if (eventCountdownInterval) return;
    updateEventCountdown();
    eventCountdownInterval = setInterval(updateEventCountdown, 1000);
  }

  const EVENT_TIMEZONES = [
    { abbr: 'AoE',   offset: 'UTC-12',    offsetMinutes: -720, examples: 'Baker Island' },
    { abbr: 'SST',   offset: 'UTC-11',    offsetMinutes: -660, examples: 'American Samoa, Niue' },
    { abbr: 'HST',   offset: 'UTC-10',    offsetMinutes: -600, examples: 'Hawaii' },
    { abbr: 'MART',  offset: 'UTC-9:30',  offsetMinutes: -570, examples: 'Marquesas Islands' },
    { abbr: 'AKST',  offset: 'UTC-9',     offsetMinutes: -540, examples: 'Alaska' },
    { abbr: 'PST',   offset: 'UTC-8',     offsetMinutes: -480, examples: 'Pacific Time \u2014 Los Angeles, Vancouver' },
    { abbr: 'MST',   offset: 'UTC-7',     offsetMinutes: -420, examples: 'Mountain Time \u2014 Denver, Phoenix' },
    { abbr: 'CST',   offset: 'UTC-6',     offsetMinutes: -360, examples: 'Central Time \u2014 Chicago, Mexico City' },
    { abbr: 'EST',   offset: 'UTC-5',     offsetMinutes: -300, examples: 'Eastern Time \u2014 New York, Toronto' },
    { abbr: 'AST',   offset: 'UTC-4',     offsetMinutes: -240, examples: 'Atlantic Time \u2014 Halifax, Puerto Rico' },
    { abbr: 'NST',   offset: 'UTC-3:30',  offsetMinutes: -210, examples: 'Newfoundland \u2014 St. John\u2019s' },
    { abbr: 'BRT',   offset: 'UTC-3',     offsetMinutes: -180, examples: 'Bras\u00edlia, Buenos Aires' },
    { abbr: 'GST',   offset: 'UTC-2',     offsetMinutes: -120, examples: 'South Georgia, Fernando de Noronha' },
    { abbr: 'AZOT',  offset: 'UTC-1',     offsetMinutes: -60,  examples: 'Azores' },
    { abbr: 'GMT',   offset: 'UTC+0',     offsetMinutes: 0,    examples: 'London, Lisbon, Accra' },
    { abbr: 'CET',   offset: 'UTC+1',     offsetMinutes: 60,   examples: 'Berlin, Paris, Madrid' },
    { abbr: 'EET',   offset: 'UTC+2',     offsetMinutes: 120,  examples: 'Athens, Cairo, Johannesburg' },
    { abbr: 'MSK',   offset: 'UTC+3',     offsetMinutes: 180,  examples: 'Moscow, Istanbul, Riyadh' },
    { abbr: 'IRST',  offset: 'UTC+3:30',  offsetMinutes: 210,  examples: 'Tehran' },
    { abbr: 'GST',   offset: 'UTC+4',     offsetMinutes: 240,  examples: 'Dubai, Baku (Gulf)' },
    { abbr: 'AFT',   offset: 'UTC+4:30',  offsetMinutes: 270,  examples: 'Kabul' },
    { abbr: 'PKT',   offset: 'UTC+5',     offsetMinutes: 300,  examples: 'Karachi, Tashkent' },
    { abbr: 'IST',   offset: 'UTC+5:30',  offsetMinutes: 330,  examples: 'India \u2014 Mumbai, Delhi, Kolkata' },
    { abbr: 'NPT',   offset: 'UTC+5:45',  offsetMinutes: 345,  examples: 'Nepal \u2014 Kathmandu' },
    { abbr: 'BST',   offset: 'UTC+6',     offsetMinutes: 360,  examples: 'Dhaka, Almaty (Bangladesh)' },
    { abbr: 'MMT',   offset: 'UTC+6:30',  offsetMinutes: 390,  examples: 'Yangon' },
    { abbr: 'ICT',   offset: 'UTC+7',     offsetMinutes: 420,  examples: 'Bangkok, Jakarta, Hanoi' },
    { abbr: 'CST',   offset: 'UTC+8',     offsetMinutes: 480,  examples: 'China, Singapore, Perth' },
    { abbr: 'ACWST', offset: 'UTC+8:45',  offsetMinutes: 525,  examples: 'Eucla' },
    { abbr: 'JST',   offset: 'UTC+9',     offsetMinutes: 540,  examples: 'Tokyo, Seoul' },
    { abbr: 'ACST',  offset: 'UTC+9:30',  offsetMinutes: 570,  examples: 'Darwin' },
    { abbr: 'AEST',  offset: 'UTC+10',    offsetMinutes: 600,  examples: 'Brisbane, Guam' },
    { abbr: 'ACDT',  offset: 'UTC+10:30', offsetMinutes: 630,  examples: 'Adelaide' },
    { abbr: 'AEDT',  offset: 'UTC+11',    offsetMinutes: 660,  examples: 'Sydney, Melbourne, Noumea' },
    { abbr: 'FJT',   offset: 'UTC+12',    offsetMinutes: 720,  examples: 'Fiji, Kamchatka, Norfolk Island' },
    { abbr: 'NZDT',  offset: 'UTC+13',    offsetMinutes: 780,  examples: 'Auckland, Apia' },
    { abbr: 'CHADT', offset: 'UTC+13:45', offsetMinutes: 825,  examples: 'Chatham Islands' },
    { abbr: 'LINT',  offset: 'UTC+14',    offsetMinutes: 840,  examples: 'Kiritimati (Christmas Island)' },
  ];

  function formatEventTimeInOffset(date, offsetMinutes) {
    const d = new Date(date.getTime() + offsetMinutes * 60000);
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  }

  function formatEventEndInOffset(offsetMinutes) {
    return formatEventTimeInOffset(REAL_EVENT_END_DATE, offsetMinutes);
  }

  // Vibrant end modal: always shows the END instant (Feb 1, 2027).
  function renderEventTimezones() {
    const targetDate = REAL_EVENT_END_DATE;
    const list = document.getElementById('event-timezones-list');
    const you = document.getElementById('event-timezones-you');
    if (list) {
      list.innerHTML = EVENT_TIMEZONES.map(z => {
        const time = formatEventTimeInOffset(targetDate, z.offsetMinutes);
        return `<div class="event-timezones-row"><span class="event-timezones-zone"><strong>${escapeHtml(z.abbr)} (${escapeHtml(z.offset)})</strong> \u2014 ${escapeHtml(z.examples)}</span><span class="event-timezones-time">${escapeHtml(time)}</span></div>`;
      }).join('');
    }
    if (you) {
      const offsetMinutes = -targetDate.getTimezoneOffset();
      const sign = offsetMinutes < 0 ? '-' : '+';
      const absOffset = Math.abs(offsetMinutes);
      const offsetHours = Math.floor(absOffset / 60);
      const offsetMins = absOffset % 60;
      const gmtLabel = 'GMT' + sign + offsetHours + (offsetMins ? ':' + String(offsetMins).padStart(2, '0') : '');
      const local = new Intl.DateTimeFormat('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(targetDate);
      you.innerHTML = `<strong>Your time zone (${escapeHtml(gmtLabel)}):</strong> ${escapeHtml(local)}`;
    }
  }

  function openEventTimezonesModal() {
    renderEventTimezones();
    document.getElementById('event-timezones-modal').classList.add('show');
  }

  function closeEventTimezonesModal() {
    document.getElementById('event-timezones-modal').classList.remove('show');
  }

  document.getElementById('event-timezones-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'event-timezones-modal') closeEventTimezonesModal();
  });

  // Plain start modal: always shows the START instant (Dec 1, 2026).
  // Separate copy so the pre-start countdown never opens the vibrant modal.
  function renderEventStartTimezones() {
    const targetDate = REAL_EVENT_START_DATE;
    const list = document.getElementById('event-start-timezones-list');
    const you = document.getElementById('event-start-timezones-you');
    if (list) {
      list.innerHTML = EVENT_TIMEZONES.map(z => {
        const time = formatEventTimeInOffset(targetDate, z.offsetMinutes);
        return `<div class="event-start-timezones-row"><span class="event-start-timezones-zone"><strong>${escapeHtml(z.abbr)} (${escapeHtml(z.offset)})</strong> \u2014 ${escapeHtml(z.examples)}</span><span class="event-start-timezones-time">${escapeHtml(time)}</span></div>`;
      }).join('');
    }
    if (you) {
      const offsetMinutes = -targetDate.getTimezoneOffset();
      const sign = offsetMinutes < 0 ? '-' : '+';
      const absOffset = Math.abs(offsetMinutes);
      const offsetHours = Math.floor(absOffset / 60);
      const offsetMins = absOffset % 60;
      const gmtLabel = 'GMT' + sign + offsetHours + (offsetMins ? ':' + String(offsetMins).padStart(2, '0') : '');
      const local = new Intl.DateTimeFormat('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(targetDate);
      you.innerHTML = `<strong>Your time zone (${escapeHtml(gmtLabel)}):</strong> ${escapeHtml(local)}`;
    }
  }

  function openEventStartTimezonesModal() {
    renderEventStartTimezones();
    document.getElementById('event-start-timezones-modal').classList.add('show');
  }

  function closeEventStartTimezonesModal() {
    document.getElementById('event-start-timezones-modal').classList.remove('show');
  }

  document.getElementById('event-start-timezones-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'event-start-timezones-modal') closeEventStartTimezonesModal();
  });

  // Start both countdowns right away so they work even when opening the
  // file locally and the auth / Supabase init is slow or blocked. init()
  // also calls these, but the guards inside make second calls harmless.
  startEventStartCountdown();
  startEventCountdown();

  function updateEventGate() {
    const locked = document.getElementById('event-locked');
    const content = document.getElementById('event-content-wrap');
    if (!locked || !content) return;
    if (currentUserLoggedIn) {
      locked.style.display = 'none';
      content.style.display = 'block';
    } else {
      locked.style.display = 'block';
      content.style.display = 'none';
    }
  }

  let currentEventTab = 'levels';

  function showEventTab(name) {
    currentEventTab = name;
    document.querySelectorAll('#page-event .event-tab').forEach(b => {
      b.classList.toggle('active', b.dataset.eventTab === name);
    });
    document.querySelectorAll('#page-event .event-tab-panel').forEach(p => {
      p.classList.remove('active');
    });
    document.getElementById('event-tab-' + name)?.classList.add('active');
    if (name === 'leaderboard') {
      renderEventLeaderboard();
    } else {
      renderEventLevels();
    }
  }

  function startEventAutoRefresh() {
    stopEventAutoRefresh();
    eventRefreshInterval = setInterval(() => {
      if (document.getElementById('page-event')?.classList.contains('active') && currentUserLoggedIn) {
        if (currentEventTab === 'leaderboard') {
          renderEventLeaderboard(true);
        } else {
          renderEventLevels(true);
        }
      }
    }, EVENT_REFRESH_MS);
  }

  function stopEventAutoRefresh() {
    if (eventRefreshInterval) {
      clearInterval(eventRefreshInterval);
      eventRefreshInterval = null;
    }
  }

  function getEventStatus(level) {
    const v = (level.verification_video || '').trim();
    if (v === '') return 'open';
    if (v === 'verified') return 'verified';
    return 'pending';
  }

  // Batch label for event rows. Accepts "1", "2", "3" or "Batch 1" etc.
  // Returns "" when blank so no label shows.
  function getEventBatchLabel(level) {
    const raw = (level.batch || '').trim();
    if (!raw) return '';
    const num = raw.match(/\d+/);
    if (num) return 'Batch ' + num[0];
    return raw;
  }

  // Special keywords in levels.special — space/comma/semicolon separated.
  // Only "vov" is defined right now; others can be added later.
  function hasSpecialKeyword(level, keyword) {
    const tokens = (level.special || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
    return tokens.includes(keyword.toLowerCase());
  }
  function isVoVLevel(level) {
    return hasSpecialKeyword(level, 'vov');
  }

  function getEventStatusText(status) {
    if (status === 'verified') return 'Verified';
    if (status === 'pending') return 'Verification under review';
    return 'Not verified yet';
  }

  async function renderEventLevels(silent = false) {
    if (updateEventState() !== 'live') return;
    updateEventGate();
    if (!currentUserLoggedIn) return;
    const container = document.getElementById('event-content');
    if (!container) return;
    if (!silent) container.innerHTML = '<div class="loading">Loading event levels…</div>';

    const { data: levels, error } = await supabaseClient
      .from('event_levels')
      .select('*')
      .order('name', { ascending: true });

    if (error) {
      if (!silent) {
        container.innerHTML = `<div class="empty-state"><strong>Couldn't load event levels</strong>${escapeHtml(error.message)}</div>`;
      }
      return;
    }

    window.__eventLevels = levels || [];

    if (!levels || levels.length === 0) {
      container.innerHTML = '<div class="empty-state"><strong>No event levels yet</strong>Event levels will appear here once they are added.</div>';
      return;
    }

    container.innerHTML = levels.map(level => {
      const name = escapeHtml(level.name || '');
      const id = level.level_id ? escapeHtml(level.level_id) : '';
      const creators = escapeHtml(level.creators || '');
      const status = getEventStatus(level);
      const statusText = getEventStatusText(status);

      let titleHtml = `${name}`;
      if (id) {
        titleHtml += ` (<span class="level-id" onclick="event.stopPropagation(); copyLevelId('${id}')" title="Click to copy">${id}</span>)`;
      }

      let subHtml = creators || 'Unknown';

      const batchLabel = getEventBatchLabel(level);
      const batchHtml = batchLabel ? `<div class="event-batch">${escapeHtml(batchLabel)}</div>` : '';

      return `
        <div class="event-row ${status}${batchLabel ? ' has-batch' : ''}" onclick="openEventLevelModal(${level.id})">
          <div class="level-info">
            <div class="level-title">${titleHtml}</div>
            <div class="level-sub">${subHtml}</div>
          </div>
          <div class="event-status ${status === 'open' ? '' : status}">${escapeHtml(statusText)}</div>
          ${batchHtml}
        </div>
      `;
    }).join('');

    if (currentEventLevelId !== null && document.getElementById('event-level-modal')?.classList.contains('show')) {
      const fresh = levels.find(l => l.id === currentEventLevelId);
      if (fresh) updateEventModalContent(fresh);
    }
  }

  function updateEventModalContent(level) {
    const name = escapeHtml(level.name || '');
    const id = level.level_id ? escapeHtml(level.level_id) : '';

    let titleHtml = `${name}`;
    if (id) {
      titleHtml += ` (<span class="level-modal-id" onclick="copyLevelId('${id}')" title="Click to copy">${id}</span>)`;
    }
    document.getElementById('event-modal-title').innerHTML = titleHtml;
    document.getElementById('event-modal-creators').textContent = level.creators || 'Unknown';
    document.getElementById('event-modal-publisher').textContent = level.publisher || 'Unknown';

    const status = getEventStatus(level);
    const statusEl = document.getElementById('event-modal-status');
    statusEl.textContent = getEventStatusText(status);
    statusEl.className = 'event-modal-status ' + status;

    const actionEl = document.getElementById('event-modal-action');
    const noteEl = document.getElementById('event-modal-note');
    noteEl.style.display = 'none';
    noteEl.textContent = '';

    if (status === 'open') {
      if (isEventEnded()) {
        actionEl.innerHTML = '';
        noteEl.style.display = 'block';
        noteEl.textContent = 'This event has ended. Verifications can no longer be submitted.';
      } else {
        actionEl.innerHTML = `<button class="btn primary" onclick="openEventVerifyModal()">Submit verification video</button>`;
      }
    } else {
      actionEl.innerHTML = `<button class="btn primary" onclick="handleViewEventVerification()">View verification video</button>`;
      if (status === 'verified') {
        noteEl.style.display = 'block';
        noteEl.textContent = 'This level has been verified and added to the list.';
      }
    }
  }

  function openEventLevelModal(eventLevelId) {
    const levels = window.__eventLevels || [];
    const level = levels.find(l => l.id === eventLevelId);
    if (!level) return;

    currentEventLevelId = eventLevelId;
    updateEventModalContent(level);
    document.getElementById('event-level-modal').classList.add('show');
  }

  function closeEventLevelModal() {
    document.getElementById('event-level-modal').classList.remove('show');
    currentEventLevelId = null;
  }

  document.getElementById('event-level-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'event-level-modal') closeEventLevelModal();
  });

  function openEventVerifyModal() {
    const levels = window.__eventLevels || [];
    const level = levels.find(l => l.id === currentEventLevelId);
    if (!level) return;

    if (isEventEnded()) {
      return toast('This event has ended. Verifications can no longer be submitted.');
    }
    if (getEventStatus(level) !== 'open') {
      return toast('This level is no longer open for verifications.');
    }
    if (!currentUserLoggedIn) {
      return toast('You must be signed in to submit a verification.');
    }

    const input = document.getElementById('event-verify-video');
    input.value = '';
    document.getElementById('event-verify-modal').classList.add('show');
    setTimeout(() => input.focus(), 50);
  }

  function closeEventVerifyModal() {
    document.getElementById('event-verify-modal').classList.remove('show');
    document.getElementById('event-verify-video').value = '';
  }

  document.getElementById('event-verify-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'event-verify-modal') closeEventVerifyModal();
  });

  function openEventVerifyCancelModal() {
    document.getElementById('event-verify-cancel-modal').classList.add('show');
  }

  function closeEventVerifyCancelModal() {
    document.getElementById('event-verify-cancel-modal').classList.remove('show');
  }

  function confirmEventVerifyCancel() {
    closeEventVerifyCancelModal();
    closeEventVerifyModal();
  }

  document.getElementById('event-verify-cancel-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'event-verify-cancel-modal') closeEventVerifyCancelModal();
  });

  async function submitEventVerification() {
    const videoUrl = document.getElementById('event-verify-video').value.trim();
    if (!videoUrl) {
      return toast('Please enter a verification video link.');
    }
    if (!toYouTubeEmbed(videoUrl)) {
      return toast('Please enter a valid YouTube link.');
    }

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) {
      return toast('You must be signed in to submit a verification.');
    }
    if (isEventEnded()) {
      return toast('This event has ended. Verifications can no longer be submitted.');
    }

    const levelId = currentEventLevelId;
    if (!levelId) return;

    setLoading('event-verify-submit-btn', true, 'Submitting…', 'Submit');

    const { data: updated, error } = await supabaseClient
      .from('event_levels')
      .update({ verification_video: videoUrl, submitted_by: user.id })
      .eq('id', levelId)
      .eq('verification_video', '')
      .select('id');

    setLoading('event-verify-submit-btn', false, '', 'Submit');

    if (error) {
      return toast('Submission failed: ' + error.message);
    }

    if (!updated || updated.length === 0) {
      closeEventVerifyModal();
      toast('This level already has a verification under review.');
      await renderEventLevels();
      openEventLevelModal(levelId);
      return;
    }

    closeEventVerifyModal();
    toast('Verification submitted! It will be reviewed soon.');
    await renderEventLevels();
    openEventLevelModal(levelId);
  }

  async function handleViewEventVerification() {
    const levels = window.__eventLevels || [];
    const level = levels.find(l => l.id === currentEventLevelId);
    if (!level) return;

    const status = getEventStatus(level);

    if (status === 'pending') {
      requestExternalRedirect(level.verification_video);
      return;
    }

    if (status === 'verified') {
      const { data: mainLevel } = await supabaseClient
        .from('levels')
        .select('video_url')
        .eq('level_id', level.level_id)
        .maybeSingle();

      if (mainLevel && mainLevel.video_url) {
        requestExternalRedirect(mainLevel.video_url);
      } else {
        toast('This level has been added to the list.');
      }
      return;
    }
  }

  /* ============================================================
     LEADERBOARD
     ============================================================ */
  /* ============================================================
     EVENT LEADERBOARD — Event Verifications (ev)
     ev = rows in event_levels where submitted_by = player AND
     verification_video is exactly "verified".
     Same as: total rows with that submitted_by minus rows with
     that submitted_by that are NOT verified.
     Ranked (ev > 0) on top, 0 ev unranked at the bottom.
     ============================================================ */
  async function renderEventLeaderboard(silent = false) {
    if (updateEventState() !== 'live') return;
    updateEventGate();
    if (!currentUserLoggedIn) return;
    const container = document.getElementById('event-leaderboard-content');
    if (!container) return;
    if (!silent) container.innerHTML = '<div class="loading">Loading leaderboard…</div>';

    const [profilesRes, eventLevelsRes] = await Promise.all([
      supabaseClient.from('profiles').select('id, username, gd_username, discord_username'),
      supabaseClient.from('event_levels').select('id, name, level_id, creators, batch, verification_video, submitted_by')
    ]);

    if (profilesRes.error) {
      if (!silent) container.innerHTML = `<div class="empty-state"><strong>Couldn't load leaderboard</strong>${escapeHtml(profilesRes.error.message)}</div>`;
      return;
    }
    if (eventLevelsRes.error) {
      if (!silent) container.innerHTML = `<div class="empty-state"><strong>Couldn't load event levels</strong>${escapeHtml(eventLevelsRes.error.message)}</div>`;
      return;
    }

    const eventLevels = eventLevelsRes.data || [];
    const profiles = profilesRes.data || [];

    // Per player: verifications = rows where submitted_by = them AND verified
    const ranked = profiles.map(p => {
      const totalForPlayer = eventLevels.filter(l => l.submitted_by === p.id);
      const notVerifiedForPlayer = totalForPlayer.filter(l => (l.verification_video || '').trim() !== 'verified');
      const ev = totalForPlayer.length - notVerifiedForPlayer.length;
      const verifications = totalForPlayer
        .filter(l => (l.verification_video || '').trim() === 'verified')
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      return { ...p, ev, verifications };
    });

    ranked.sort((a, b) => {
      if (b.ev !== a.ev) return b.ev - a.ev;
      return (a.username || '').localeCompare(b.username || '');
    });

    if (ranked.length === 0) {
      container.innerHTML = '<div class="empty-state"><strong>No players yet</strong>Once people sign up, they will appear here.</div>';
      return;
    }

    window.__eventRankedPlayers = ranked;

    const scored = ranked.filter(p => p.ev > 0);
    const unscored = ranked.filter(p => p.ev === 0);

    let html = '';

    if (scored.length > 0) {
      html += scored.map((p, i) => {
        const rank = i + 1;
        let rankClass = '';
        if (rank === 1) rankClass = 'top1';
        else if (rank === 2) rankClass = 'top2';
        else if (rank === 3) rankClass = 'top3';
        return `
          <div class="event-leaderboard-row" onclick="openEventProfileModal('${p.id}')">
            <div class="event-rank ${rankClass}">${rank}</div>
            <div>
              <div class="event-row-name">${escapeHtml(p.username)}</div>
              <div class="event-row-sub">${escapeHtml(p.gd_username)} | ${escapeHtml(p.discord_username)}</div>
            </div>
            <div class="event-row-stat">${p.ev} ev</div>
          </div>
        `;
      }).join('');
    }

    if (unscored.length > 0) {
      html += `<div class="event-leaderboard-section-title">No Event Verifications Yet</div>`;
      html += unscored.map(p => {
        return `
          <div class="event-leaderboard-row" onclick="openEventProfileModal('${p.id}')">
            <div class="event-rank">—</div>
            <div>
              <div class="event-row-name">${escapeHtml(p.username)}</div>
              <div class="event-row-sub">${escapeHtml(p.gd_username)} | ${escapeHtml(p.discord_username)}</div>
            </div>
            <div class="event-row-stat">0 ev</div>
          </div>
        `;
      }).join('');
    }

    container.innerHTML = html;
  }

  function openEventProfileModal(userId) {
    const ranked = window.__eventRankedPlayers || [];
    const player = ranked.find(p => p.id === userId);
    if (!player) return;

    document.getElementById('event-profile-modal-name').textContent = player.username || '—';
    document.getElementById('event-profile-modal-sub').textContent = `${player.gd_username || '—'} | ${player.discord_username || '—'}`;

    const scored = ranked.filter(p => p.ev > 0);
    const rankIndex = scored.findIndex(p => p.id === userId);
    document.getElementById('event-profile-rank-box').textContent = rankIndex >= 0 ? `Ranked #${rankIndex + 1}` : 'Unranked';
    document.getElementById('event-profile-ev-box').textContent = `${player.ev} ev`;

    const listEl = document.getElementById('event-profile-verifications-list');
    if (!player.verifications || player.verifications.length === 0) {
      listEl.innerHTML = '<div class="event-profile-verifications-empty">No verifications yet.</div>';
    } else {
      listEl.innerHTML = player.verifications.map(v => {
        const batchLabel = getEventBatchLabel(v);
        const subParts = [];
        if (batchLabel) subParts.push(escapeHtml(batchLabel));
        if (v.creators) subParts.push(escapeHtml(v.creators));
        const subHtml = subParts.length > 0 ? `<div class="event-profile-verification-sub">${subParts.join(' • ')}</div>` : '';
        return `
          <div class="event-profile-verification-item">
            <div class="event-profile-verification-name">${escapeHtml(v.name || 'Unknown level')}</div>
            ${subHtml}
          </div>
        `;
      }).join('');
    }

    document.getElementById('event-profile-modal').classList.add('show');
  }

  function closeEventProfileModal() {
    document.getElementById('event-profile-modal').classList.remove('show');
  }

  document.getElementById('event-profile-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'event-profile-modal') closeEventProfileModal();
  });

  async function renderLeaderboard() {
    const container = document.getElementById('leaderboard-content');
    if (!container) return;
    container.innerHTML = '<div class="loading">Loading leaderboard…</div>';

    const { data: profiles, error: profilesError } = await supabaseClient
      .from('profiles')
      .select('id, username, gd_username, discord_username');

    if (profilesError) {
      container.innerHTML = `<div class="empty-state"><strong>Couldn't load leaderboard</strong>${escapeHtml(profilesError.message)}</div>`;
      return;
    }

    const { data: levels, error: levelsError } = await supabaseClient
      .from('levels')
      .select('id, position');

    if (levelsError) {
      container.innerHTML = `<div class="empty-state"><strong>Couldn't load levels</strong>${escapeHtml(levelsError.message)}</div>`;
      return;
    }

    const levelPoints = {};
    (levels || []).forEach(l => { levelPoints[l.id] = calculatePoints(l.position); });

    const { data: records, error: recordsError } = await supabaseClient
      .from('records')
      .select('user_id, level_id')
      .eq('status', 'accepted')
      .eq('percent', 100);

    if (recordsError) {
      container.innerHTML = `<div class="empty-state"><strong>Couldn't load records</strong>${escapeHtml(recordsError.message)}</div>`;
      return;
    }

    const totals = {};
    (records || []).forEach(r => {
      const pts = levelPoints[r.level_id] || 0;
      totals[r.user_id] = (totals[r.user_id] || 0) + pts;
    });

    const ranked = (profiles || []).map(p => ({
      ...p,
      totalPoints: totals[p.id] || 0
    }));

    ranked.sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      return (a.username || '').localeCompare(b.username || '');
    });

    if (ranked.length === 0) {
      container.innerHTML = `<div class="empty-state"><strong>No players yet</strong>Once people sign up and complete levels, they'll appear here.</div>`;
      return;
    }

    window.__rankedPlayers = ranked;

    const scored = ranked.filter(p => p.totalPoints > 0);
    const unscored = ranked.filter(p => p.totalPoints === 0);

    let html = '';

    if (scored.length > 0) {
      html += scored.map((p, i) => {
        const rank = i + 1;
        let rankClass = '';
        if (rank === 1) rankClass = 'top1';
        else if (rank === 2) rankClass = 'top2';
        else if (rank === 3) rankClass = 'top3';

        const pointsDisplay = formatPoints(p.totalPoints);

        return `
          <div class="list-row" onclick="openProfileModal('${p.id}')">
            <div class="rank ${rankClass}">${rank}</div>
            <div>
              <div class="row-name">${escapeHtml(p.username)}</div>
              <div class="row-sub">${escapeHtml(p.gd_username)} | ${escapeHtml(p.discord_username)}</div>
            </div>
            <div class="row-stat">${pointsDisplay} pts</div>
          </div>
        `;
      }).join('');
    }

    if (unscored.length > 0) {
      html += `<div class="leaderboard-section-title">No Points Yet</div>`;
      html += unscored.map(p => {
        return `
          <div class="list-row" onclick="openProfileModal('${p.id}')">
            <div class="rank">—</div>
            <div>
              <div class="row-name">${escapeHtml(p.username)}</div>
              <div class="row-sub">${escapeHtml(p.gd_username)} | ${escapeHtml(p.discord_username)}</div>
            </div>
            <div class="row-stat">${formatPoints(0)} pts</div>
          </div>
        `;
      }).join('');
    }

    container.innerHTML = html;
  }

  /* ============================================================
     SHARED HELPER — load a user's stats data
     ============================================================ */
  async function loadUserStatsData(userId) {
    const [completionsRes, recordsRes, pendingRes, levelsRes] = await Promise.all([
      supabaseClient.from('records')
        .select('id, level_name, percent, video_url')
        .eq('user_id', userId)
        .eq('status', 'accepted')
        .eq('percent', 100)
        .order('level_name'),
      supabaseClient.from('records')
        .select('id, level_name, percent, video_url')
        .eq('user_id', userId)
        .eq('status', 'accepted')
        .order('level_name'),
      supabaseClient.from('records')
        .select('id, level_name, percent, video_url')
        .eq('user_id', userId)
        .eq('status', 'pending')
        .order('level_name'),
      supabaseClient.from('levels')
        .select('id, name, position')
        .eq('submitted_by', userId)
        .order('position')
    ]);

    return {
      completions: completionsRes.data || [],
      records: recordsRes.data || [],
      pending: pendingRes.data || [],
      levels: levelsRes.data || []
    };
  }

  /* ============================================================
     PROFILE POPUP
     ============================================================ */
  let currentProfileUserId = null;
  let currentProfileData = {
    completions: [],
    records: [],
    pending: [],
    levels: []
  };
  let currentExpandedPanel = null;

  async function openProfileModal(userId) {
    const ranked = window.__rankedPlayers || [];
    const player = ranked.find(p => p.id === userId);
    if (!player) return;

    currentProfileUserId = userId;
    currentExpandedPanel = null;

    document.getElementById('profile-stat-panel').classList.remove('show');
    document.querySelectorAll('.profile-stat-card').forEach(c => c.classList.remove('expanded'));

    document.getElementById('profile-modal-name').textContent = player.username || '—';
    document.getElementById('profile-modal-sub').textContent  = `${player.gd_username || '—'} | ${player.discord_username || '—'}`;
    document.getElementById('profile-stat-completions').textContent = '…';
    document.getElementById('profile-stat-records').textContent     = '…';
    document.getElementById('profile-stat-pending').textContent     = '…';
    document.getElementById('profile-stat-levels').textContent      = '…';
    document.getElementById('profile-rank-box').textContent   = 'Ranked #—';
    document.getElementById('profile-points-box').textContent = '— pts';
    document.getElementById('profile-modal').classList.add('show');

    currentProfileData = await loadUserStatsData(userId);

    const rankIndex = ranked.findIndex(p => p.id === userId);
    const rankNum   = rankIndex >= 0 ? rankIndex + 1 : '—';
    const pointsDisplay = formatPoints(player.totalPoints);

    document.getElementById('profile-stat-completions').textContent = currentProfileData.completions.length;
    document.getElementById('profile-stat-records').textContent     = currentProfileData.records.length;
    document.getElementById('profile-stat-pending').textContent     = currentProfileData.pending.length;
    document.getElementById('profile-stat-levels').textContent      = currentProfileData.levels.length;
    document.getElementById('profile-rank-box').textContent   = `Ranked #${rankNum}`;
    document.getElementById('profile-points-box').textContent = `${pointsDisplay} pts`;
  }

  async function openProfileModalById(userId) {
    const ranked = window.__rankedPlayers || [];
    if (ranked.find(p => p.id === userId)) {
      return openProfileModal(userId);
    }

    const { data: profile } = await supabaseClient
      .from('profiles')
      .select('id, username, gd_username, discord_username')
      .eq('id', userId)
      .maybeSingle();

    if (!profile) {
      return toast('Could not find that user.');
    }

    currentProfileUserId = userId;
    currentExpandedPanel = null;

    document.getElementById('profile-stat-panel').classList.remove('show');
    document.querySelectorAll('.profile-stat-card').forEach(c => c.classList.remove('expanded'));

    document.getElementById('profile-modal-name').textContent = profile.username || '—';
    document.getElementById('profile-modal-sub').textContent  = `${profile.gd_username || '—'} | ${profile.discord_username || '—'}`;
    document.getElementById('profile-stat-completions').textContent = '…';
    document.getElementById('profile-stat-records').textContent     = '…';
    document.getElementById('profile-stat-pending').textContent     = '…';
    document.getElementById('profile-stat-levels').textContent      = '…';
    document.getElementById('profile-rank-box').textContent   = 'Ranked #—';
    document.getElementById('profile-points-box').textContent = '— pts';
    document.getElementById('profile-modal').classList.add('show');

    currentProfileData = await loadUserStatsData(userId);

    const [allProfilesRes, allLevelsRes, allRecordsRes] = await Promise.all([
      supabaseClient.from('profiles').select('id, username'),
      supabaseClient.from('levels').select('id, position'),
      supabaseClient.from('records')
        .select('user_id, level_id')
        .eq('status', 'accepted')
        .eq('percent', 100)
    ]);

    const levelPoints = {};
    (allLevelsRes.data || []).forEach(l => { levelPoints[l.id] = calculatePoints(l.position); });

    const totals = {};
    (allRecordsRes.data || []).forEach(r => {
      const pts = levelPoints[r.level_id] || 0;
      totals[r.user_id] = (totals[r.user_id] || 0) + pts;
    });

    const fullRanked = (allProfilesRes.data || []).map(p => ({
      ...p,
      totalPoints: totals[p.id] || 0
    }));
    fullRanked.sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      return (a.username || '').localeCompare(b.username || '');
    });

    const myIndex = fullRanked.findIndex(p => p.id === userId);
    const rankNum = myIndex >= 0 ? myIndex + 1 : '—';
    const points = totals[userId] || 0;

    document.getElementById('profile-stat-completions').textContent = currentProfileData.completions.length;
    document.getElementById('profile-stat-records').textContent     = currentProfileData.records.length;
    document.getElementById('profile-stat-pending').textContent     = currentProfileData.pending.length;
    document.getElementById('profile-stat-levels').textContent      = currentProfileData.levels.length;
    document.getElementById('profile-rank-box').textContent   = `Ranked #${rankNum}`;
    document.getElementById('profile-points-box').textContent = `${formatPoints(points)} pts`;
  }

  function toggleStatPanel(type) {
    const panel = document.getElementById('profile-stat-panel');
    const panelTitle = document.getElementById('profile-stat-panel-title');
    const panelList  = document.getElementById('profile-stat-list');

    if (currentExpandedPanel === type) {
      panel.classList.remove('show');
      document.querySelectorAll('.profile-stat-card').forEach(c => c.classList.remove('expanded'));
      currentExpandedPanel = null;
      return;
    }

    currentExpandedPanel = type;
    panel.classList.add('show');

    document.querySelectorAll('.profile-stat-card').forEach(c => c.classList.remove('expanded'));
    document.getElementById('stat-card-' + type).classList.add('expanded');

    if (type === 'completions') {
      panelTitle.textContent = 'Completed Levels';
      renderRecordList(panelList, currentProfileData.completions, true);
    } else if (type === 'records') {
      panelTitle.textContent = 'Accepted Records';
      renderRecordList(panelList, currentProfileData.records, true);
    } else if (type === 'pending') {
      panelTitle.textContent = 'Pending Records';
      renderRecordList(panelList, currentProfileData.pending, true);
    } else if (type === 'levels') {
      panelTitle.textContent = 'Submitted Levels';
      renderSubmittedLevelList(panelList, currentProfileData.levels, true);
    }
  }

  function renderRecordList(container, items, clickable) {
    if (!items || items.length === 0) {
      container.innerHTML = '<div class="profile-stat-empty">No items to display.</div>';
      return;
    }
    container.innerHTML = items.map(r => {
      const name = escapeHtml(r.level_name || 'Unknown level');
      const percent = Number(r.percent || 0);
      const url = r.video_url ? escapeHtml(r.video_url) : '';
      const cls = (clickable && url) ? 'profile-stat-item clickable' : 'profile-stat-item';
      const clickAttr = (clickable && url) ? ` onclick="requestExternalRedirect('${url}')"` : '';
      return `<div class="${cls}"${clickAttr}>${name}<span class="profile-stat-item-percent">${percent}%</span></div>`;
    }).join('');
  }

  function renderSubmittedLevelList(container, items, clickable) {
    if (!items || items.length === 0) {
      container.innerHTML = '<div class="profile-stat-empty">No items to display.</div>';
      return;
    }
    container.innerHTML = items.map(l => {
      const pos = l.position != null ? `#${l.position} - ` : '';
      const name = escapeHtml(l.name || 'Unknown level');
      const cls = clickable ? 'profile-stat-item clickable' : 'profile-stat-item';
      const clickAttr = clickable ? ` onclick="openLevelModalFromProfile(${l.id})"` : '';
      return `<div class="${cls}"${clickAttr}>${pos}${name}</div>`;
    }).join('');
  }

  function openLevelModalFromProfile(levelId) {
    closeProfileModal();
    openLevelModal(levelId);
  }

  function closeProfileModal() {
    document.getElementById('profile-modal').classList.remove('show');
    currentExpandedPanel = null;
  }

  document.getElementById('profile-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'profile-modal') closeProfileModal();
  });

  /* ============================================================
     ACCOUNT PAGE STATS SECTION
     ============================================================ */
  let currentAccountData = {
    completions: [],
    records: [],
    pending: [],
    levels: []
  };
  let currentExpandedAccountPanel = null;

  async function renderAccountStats() {
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return;
    if (!document.getElementById('account-stat-completions')) return;

    currentExpandedAccountPanel = null;
    const panel = document.getElementById('account-stat-panel');
    if (panel) panel.classList.remove('show');
    document.querySelectorAll('#page-account .profile-stat-card').forEach(c => c.classList.remove('expanded'));

    document.getElementById('account-stat-completions').textContent = '…';
    document.getElementById('account-stat-records').textContent     = '…';
    document.getElementById('account-stat-pending').textContent     = '…';
    document.getElementById('account-stat-levels').textContent      = '…';
    document.getElementById('account-rank-box').textContent   = 'Ranked #—';
    document.getElementById('account-points-box').textContent = '— pts';

    currentAccountData = await loadUserStatsData(user.id);

    const [profilesRes, levelsRes, recordsRes] = await Promise.all([
      supabaseClient.from('profiles').select('id, username'),
      supabaseClient.from('levels').select('id, position'),
      supabaseClient.from('records')
        .select('user_id, level_id')
        .eq('status', 'accepted')
        .eq('percent', 100)
    ]);

    const levelPoints = {};
    (levelsRes.data || []).forEach(l => { levelPoints[l.id] = calculatePoints(l.position); });

    const totals = {};
    (recordsRes.data || []).forEach(r => {
      const pts = levelPoints[r.level_id] || 0;
      totals[r.user_id] = (totals[r.user_id] || 0) + pts;
    });

    const ranked = (profilesRes.data || []).map(p => ({
      ...p,
      totalPoints: totals[p.id] || 0
    }));
    ranked.sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      return (a.username || '').localeCompare(b.username || '');
    });

    const myIndex = ranked.findIndex(p => p.id === user.id);
    const myRank  = myIndex >= 0 ? myIndex + 1 : '—';
    const myPoints = totals[user.id] || 0;

    document.getElementById('account-stat-completions').textContent = currentAccountData.completions.length;
    document.getElementById('account-stat-records').textContent     = currentAccountData.records.length;
    document.getElementById('account-stat-pending').textContent     = currentAccountData.pending.length;
    document.getElementById('account-stat-levels').textContent      = currentAccountData.levels.length;
    document.getElementById('account-rank-box').textContent   = `Ranked #${myRank}`;
    document.getElementById('account-points-box').textContent = `${formatPoints(myPoints)} pts`;
  }

  function toggleAccountStatPanel(type) {
    const panel = document.getElementById('account-stat-panel');
    const panelTitle = document.getElementById('account-stat-panel-title');
    const panelList  = document.getElementById('account-stat-list');

    if (currentExpandedAccountPanel === type) {
      panel.classList.remove('show');
      document.querySelectorAll('#page-account .profile-stat-card').forEach(c => c.classList.remove('expanded'));
      currentExpandedAccountPanel = null;
      return;
    }

    currentExpandedAccountPanel = type;
    panel.classList.add('show');

    document.querySelectorAll('#page-account .profile-stat-card').forEach(c => c.classList.remove('expanded'));
    document.getElementById('account-stat-card-' + type).classList.add('expanded');

    if (type === 'completions') {
      panelTitle.textContent = 'Completed Levels';
      renderRecordList(panelList, currentAccountData.completions, true);
    } else if (type === 'records') {
      panelTitle.textContent = 'Accepted Records';
      renderRecordList(panelList, currentAccountData.records, true);
    } else if (type === 'pending') {
      panelTitle.textContent = 'Pending Records';
      renderRecordList(panelList, currentAccountData.pending, true);
    } else if (type === 'levels') {
      panelTitle.textContent = 'Submitted Levels';
      renderSubmittedLevelList(panelList, currentAccountData.levels, true);
    }
  }

  /* ============================================================
     LEVEL DETAILS POPUP
     ============================================================ */
  let currentLevelId = null;
  let currentLevelData = {
    victors: [],
    records: [],
    pending: []
  };
  let currentExpandedLevelPanel = null;

  async function openLevelModal(levelId) {
    const levels = window.__levels || [];
    const level = levels.find(l => l.id === levelId);
    if (!level) return;

    const usernameById = window.__usernameById || {};

    currentLevelId = levelId;
    currentExpandedLevelPanel = null;

    document.getElementById('level-stat-panel').classList.remove('show');
    document.querySelectorAll('.level-stat-card').forEach(c => c.classList.remove('expanded'));

    const videoContainer = document.getElementById('level-modal-video');
    const embedUrl = toYouTubeEmbed(level.video_url);
    if (embedUrl) {
      videoContainer.innerHTML = `<iframe src="${escapeHtml(embedUrl)}" loading="lazy" allowfullscreen allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe>`;
    } else {
      videoContainer.innerHTML = '';
    }

    // VoV pill — show only when levels.special contains "vov"
    const specialBadge = document.getElementById('level-modal-special-badge');
    if (specialBadge) {
      specialBadge.style.display = isVoVLevel(level) ? 'inline-block' : 'none';
    }

    const rank = level.position;
    const name = escapeHtml(level.name || '');
    const id   = level.level_id ? escapeHtml(level.level_id) : '';
    let titleHtml = `${rank}. ${name}`;
    if (id) {
      titleHtml += ` (<span class="level-modal-id" onclick="copyLevelId('${id}')" title="Click to copy">${id}</span>)`;
    }
    document.getElementById('level-modal-title').innerHTML = titleHtml;

    document.getElementById('level-modal-creators').textContent =
      level.level_creators || 'Unknown';

    let verifierText = '';
    if (level.level_verifier && usernameById[level.level_verifier]) {
      verifierText = usernameById[level.level_verifier];
    } else if (level.level_verifier) {
      verifierText = 'Unknown verifier';
    } else {
      verifierText = 'Verifier is not registered on the Wavelist';
    }
    document.getElementById('level-modal-verifier').textContent = verifierText;

    const submittedName = (level.submitted_by && usernameById[level.submitted_by])
      ? usernameById[level.submitted_by]
      : null;
    document.getElementById('level-modal-submitted-by').textContent =
      submittedName || 'Not recorded';

    document.getElementById('level-stat-victors').textContent  = '…';
    document.getElementById('level-stat-records').textContent  = '…';
    document.getElementById('level-stat-pending').textContent  = '…';
    document.getElementById('level-modal').classList.add('show');

    const [victorsRes, acceptedRes, pendingRes] = await Promise.all([
      supabaseClient.from('records')
        .select('id, user_id, percent, video_url')
        .eq('level_id', levelId)
        .eq('status', 'accepted')
        .eq('percent', 100),
      supabaseClient.from('records')
        .select('id, user_id, percent, video_url')
        .eq('level_id', levelId)
        .eq('status', 'accepted'),
      supabaseClient.from('records')
        .select('id, user_id, percent, video_url')
        .eq('level_id', levelId)
        .eq('status', 'pending')
    ]);

    currentLevelData.victors = victorsRes.data || [];
    currentLevelData.records = acceptedRes.data || [];
    currentLevelData.pending = pendingRes.data || [];

    document.getElementById('level-stat-victors').textContent = currentLevelData.victors.length;
    document.getElementById('level-stat-records').textContent = currentLevelData.records.length;
    document.getElementById('level-stat-pending').textContent = currentLevelData.pending.length;
  }

  function toggleLevelStatPanel(type) {
    const panel = document.getElementById('level-stat-panel');
    const panelTitle = document.getElementById('level-stat-panel-title');
    const panelList  = document.getElementById('level-stat-list');

    if (currentExpandedLevelPanel === type) {
      panel.classList.remove('show');
      document.querySelectorAll('.level-stat-card').forEach(c => c.classList.remove('expanded'));
      currentExpandedLevelPanel = null;
      return;
    }

    currentExpandedLevelPanel = type;
    panel.classList.add('show');

    document.querySelectorAll('.level-stat-card').forEach(c => c.classList.remove('expanded'));
    document.getElementById('level-stat-card-' + type).classList.add('expanded');

    if (type === 'victors') {
      panelTitle.textContent = 'Victors';
      renderLevelRecordList(panelList, currentLevelData.victors, false);
    } else if (type === 'records') {
      panelTitle.textContent = 'Accepted Records';
      renderLevelRecordList(panelList, currentLevelData.records, true);
    } else if (type === 'pending') {
      panelTitle.textContent = 'Pending Records';
      renderLevelRecordList(panelList, currentLevelData.pending, false);
    }
  }

  function renderLevelRecordList(container, items, clickable) {
    const usernameById = window.__usernameById || {};
    if (!items || items.length === 0) {
      container.innerHTML = '<div class="level-stat-empty">No items to display.</div>';
      return;
    }

    const sorted = [...items].sort((a, b) => {
      return Number(b.percent || 0) - Number(a.percent || 0);
    });

    container.innerHTML = sorted.map(r => {
      const playerName = usernameById[r.user_id] || 'Unknown player';
      const percent = Number(r.percent || 0);
      const url = r.video_url ? escapeHtml(r.video_url) : '';
      const clickAttr = (clickable && url) ? ` onclick="requestExternalRedirect('${url}')"` : '';
      return `
        <div class="level-stat-item"${clickAttr}>
          <div class="level-stat-item-name">${escapeHtml(playerName)}</div>
          <div class="level-stat-item-sub">${clickable ? 'Click to watch' : 'Pending review'}</div>
          <div class="level-stat-item-percent">${percent}%</div>
        </div>
      `;
    }).join('');
  }

  function closeLevelModal() {
    document.getElementById('level-modal').classList.remove('show');
    currentExpandedLevelPanel = null;
  }

  document.getElementById('level-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'level-modal') closeLevelModal();
  });

  /* ============================================================
     RECORD SUBMIT FORM
     ============================================================ */
  function updateRecordSubmit() {
    const level   = document.getElementById('record-level').value;
    const percent = document.getElementById('record-percent').value.trim();
    const video   = document.getElementById('record-video').value.trim();
    const btn = document.getElementById('record-submit-btn');

    const percentNum = Number(percent);
    const validPercent = percent !== '' && !isNaN(percentNum) && percentNum >= 1 && percentNum <= 100;

    btn.disabled = !(level && validPercent && video);
  }

  async function submitRecord() {
    const levelId  = document.getElementById('record-level').value;
    const percent  = Number(document.getElementById('record-percent').value.trim());
    const videoUrl = document.getElementById('record-video').value.trim();

    if (!levelId || !videoUrl || isNaN(percent) || percent < 1 || percent > 100) {
      return toast('Please fill in all fields with valid values.');
    }

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) {
      return toast('You must be signed in to submit a record.');
    }

    setLoading('record-submit-btn', true, 'Submitting…', 'Submit Record');

    const { data: levelData, error: levelError } = await supabaseClient
      .from('levels')
      .select('name')
      .eq('id', levelId)
      .single();

    if (levelError || !levelData) {
      setLoading('record-submit-btn', false, '', 'Submit Record');
      return toast('Could not find the selected level.');
    }

    const { error: insertError } = await supabaseClient
      .from('records')
      .insert({
        user_id: user.id,
        level_id: Number(levelId),
        level_name: levelData.name,
        percent: percent,
        video_url: videoUrl
      });

    setLoading('record-submit-btn', false, '', 'Submit Record');

    if (insertError) {
      return toast('Submission failed: ' + insertError.message);
    }

    document.getElementById('record-level').value = '';
    document.getElementById('record-percent').value = '';
    document.getElementById('record-video').value = '';
    updateRecordSubmit();

    toast('Record submitted! An editor will review it soon.');
  }

  function openClearModal() {
    document.getElementById('clear-modal').classList.add('show');
  }

  function closeClearModal() {
    document.getElementById('clear-modal').classList.remove('show');
  }

  function confirmClear() {
    document.getElementById('record-level').value = '';
    document.getElementById('record-percent').value = '';
    document.getElementById('record-video').value = '';
    updateRecordSubmit();
    closeClearModal();
    toast('Form cleared.');
  }

  document.getElementById('clear-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'clear-modal') closeClearModal();
  });

  /* ============================================================
     LEVEL SUBMIT FORM
     ============================================================ */
  function updateLevelSubmit() {
    const name       = document.getElementById('level-name').value.trim();
    const levelId    = document.getElementById('level-id').value.trim();
    const creators   = document.getElementById('level-creators').value.trim();
    const verifier   = document.getElementById('level-verifier').value;
    const publisher  = document.getElementById('level-publisher').value.trim();
    const video      = document.getElementById('level-video').value.trim();

    const allFilled = name && levelId && creators && verifier && publisher && video;
    document.getElementById('level-submit-btn').disabled = !allFilled;
  }

  async function submitLevel() {
    const name       = document.getElementById('level-name').value.trim();
    const levelId    = document.getElementById('level-id').value.trim();
    const creators   = document.getElementById('level-creators').value.trim();
    const verifierVal = document.getElementById('level-verifier').value;
    const publisher  = document.getElementById('level-publisher').value.trim();
    const videoUrl   = document.getElementById('level-video').value.trim();

    if (!name || !levelId || !creators || !verifierVal || !publisher || !videoUrl) {
      return toast('Please fill in all fields.');
    }

    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) {
      return toast('You must be signed in to submit a level.');
    }

    setLoading('level-submit-btn', true, 'Submitting…', 'Submit Level');

    let verifierUUID = null;
    let verifierUsername = null;

    if (verifierVal !== 'NOT_ON_WAVELIST') {
      verifierUUID = verifierVal;
      const { data: verifierProfile } = await supabaseClient
        .from('profiles')
        .select('username')
        .eq('id', verifierUUID)
        .maybeSingle();
      if (verifierProfile) {
        verifierUsername = verifierProfile.username;
      }
    }

    const { error: insertError } = await supabaseClient
      .from('level_submissions')
      .insert({
        user_id: user.id,
        name: name,
        level_id: levelId,
        creators: creators,
        verifier: verifierUUID,
        verifier_username: verifierUsername,
        publisher: publisher,
        video_url: videoUrl
      });

    setLoading('level-submit-btn', false, '', 'Submit Level');

    if (insertError) {
      return toast('Submission failed: ' + insertError.message);
    }

    const fields = ['level-name', 'level-id', 'level-creators', 'level-publisher', 'level-video'];
    fields.forEach(id => document.getElementById(id).value = '');
    document.getElementById('level-verifier').value = '';
    updateLevelSubmit();

    toast('Level submitted! An editor will review it soon.');
  }

  function openClearLevelModal() {
    document.getElementById('clear-level-modal').classList.add('show');
  }

  function closeClearLevelModal() {
    document.getElementById('clear-level-modal').classList.remove('show');
  }

  function confirmClearLevel() {
    const fields = [
      'level-name',
      'level-id',
      'level-creators',
      'level-publisher',
      'level-video'
    ];
    fields.forEach(id => document.getElementById(id).value = '');
    document.getElementById('level-verifier').value = '';
    updateLevelSubmit();
    closeClearLevelModal();
    toast('Form cleared.');
  }

  document.getElementById('clear-level-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'clear-level-modal') closeClearLevelModal();
  });

  /* ============================================================
     LOAD DATA INTO DROPDOWNS
     ============================================================ */
  async function loadRecordLevels() {
    const select = document.getElementById('record-level');
    if (!select) return;

    const { data: levels, error } = await supabaseClient
      .from('levels')
      .select('id, name, position')
      .order('position', { ascending: true });

    if (error || !levels || levels.length === 0) {
      select.innerHTML = '<option value="">No levels available</option>';
      return;
    }

    select.innerHTML = '<option value="">Select a level…</option>' +
      levels.map(l => `<option value="${l.id}">#${l.position} - ${escapeHtml(l.name)}</option>`).join('');
  }

  async function loadVerifierOptions() {
    const select = document.getElementById('level-verifier');
    if (!select) return;

    const { data: profiles, error } = await supabaseClient
      .from('profiles')
      .select('id, username')
      .order('username', { ascending: true });

    if (error) {
      select.innerHTML = '<option value="">Error loading users</option>';
      return;
    }

    const options = ['<option value="">Select a verifier…</option>'];
    options.push('<option value="NOT_ON_WAVELIST">Not on Wavelist</option>');
    (profiles || []).forEach(p => {
      options.push(`<option value="${p.id}">${escapeHtml(p.username)}</option>`);
    });

    select.innerHTML = options.join('');
  }

  /* ============================================================
     DISCORD INPUT PREFIX HANDLING
     ============================================================ */
  function attachDiscordPrefixGuard(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    input.addEventListener('input', () => {
      const val = input.value;
      if (val.startsWith('@')) {
        input.value = val.slice(1);
      }
    });
  }
  attachDiscordPrefixGuard('su-discord');
  attachDiscordPrefixGuard('new-discord');

  /* ============================================================
     PERCENT INPUT SANITIZATION (1-100)
     ============================================================ */
  function attachPercentGuard() {
    const input = document.getElementById('record-percent');
    if (!input) return;

    input.addEventListener('input', () => {
      let val = input.value;
      val = val.replace(/[^0-9]/g, '');
      if (val === '') {
        input.value = '';
        updateRecordSubmit();
        return;
      }
      let num = parseInt(val, 10);
      if (num < 1) num = 1;
      if (num > 100) num = 100;
      input.value = num.toString();
      updateRecordSubmit();
    });

    input.addEventListener('blur', () => {
      if (input.value === '') return;
      let num = parseInt(input.value, 10);
      if (isNaN(num)) { input.value = ''; return; }
      if (num < 1) num = 1;
      if (num > 100) num = 100;
      input.value = num.toString();
      updateRecordSubmit();
    });
  }
  attachPercentGuard();

  /* ============================================================
     INITIALIZE
     ============================================================ */
  (async function init() {
    await refreshAuthState();
    startEventStartCountdown();
    startEventCountdown();
    updateEventState();
    // Only load data for the page that is actually open.
    if (CURRENT_PAGE === 'list') {
      await Promise.all([renderMainlist(), renderChangelog()]);
    } else if (CURRENT_PAGE === 'leaderboard') {
      await renderLeaderboard();
    } else if (CURRENT_PAGE === 'submit') {
      await Promise.all([loadRecordLevels(), loadVerifierOptions()]);
      updateSubmitGate();
    } else if (CURRENT_PAGE === 'account') {
      // refreshAuthState() already called renderAccountStats() when logged in.
    } else if (CURRENT_PAGE === 'event') {
      if (currentUserLoggedIn) {
        if (currentEventTab === 'leaderboard') await renderEventLeaderboard();
        else await renderEventLevels();
      }
      if (isEventEnded() || !isEventStarted()) stopEventAutoRefresh();
      else if (currentUserLoggedIn) startEventAutoRefresh();
    }
    supabaseClient.auth.onAuthStateChange(() => {
      refreshAuthState();
    });
  })();
