'use strict';

(function () {
  const MAC_MANIFEST_URL = 'https://github.com/arbonomous/unison-site/releases/download/beta-1/update.json';
  const WIN_MANIFEST_URL = 'https://github.com/arbonomous/unison-site/releases/download/beta-1/update-windows.json';
  const RELEASE_API_URL = 'https://api.github.com/repos/arbonomous/unison-site/releases/tags/beta-1';
  const DEFAULT_MAC_URL = 'https://github.com/arbonomous/unison-site/releases/download/beta-1/Unison.dmg';
  const DEFAULT_WIN_URL = 'https://github.com/arbonomous/unison-site/releases/download/beta-1/Unison-Windows-Setup.exe';

  const FALLBACK_MAC = {
    version: '1.1.0',
    build: 66,
    url: DEFAULT_MAC_URL,
    notes: 'Universal build: runs on Apple silicon and Intel Macs'
  };

  function isTrustedReleaseURL(rawUrl) {
    try {
      const u = new URL(rawUrl);
      if (u.protocol !== 'https:' || u.hostname.toLowerCase() !== 'github.com') return false;
      return u.pathname.toLowerCase().startsWith('/arbonomous/unison-site/releases/download/');
    } catch {
      return false;
    }
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    const mb = bytes / (1024 * 1024);
    return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
  }

  async function fetchJsonWithTimeout(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function applyMacReleaseUI(info, sizeLabel) {
    const navVer = document.getElementById('nav-version');
    const heroMacBtn = document.getElementById('hero-mac-btn');
    const navDownloadBtn = document.getElementById('nav-download-btn');
    const heroMacMeta = document.getElementById('hero-mac-meta');
    const releaseMetaText = document.getElementById('release-meta-text');

    const safeUrl = isTrustedReleaseURL(info.url) ? info.url : DEFAULT_MAC_URL;
    const version = String(info.version || FALLBACK_MAC.version);
    const build = Number.isInteger(info.build) ? info.build : FALLBACK_MAC.build;
    const notes = String(info.notes || FALLBACK_MAC.notes);

    if (navVer) navVer.textContent = `v${version} · Build ${build}`;
    if (heroMacBtn) heroMacBtn.href = safeUrl;
    if (navDownloadBtn) navDownloadBtn.href = safeUrl;
    if (heroMacMeta) {
      heroMacMeta.textContent = sizeLabel
        ? `v${version} (build ${build}) · ${sizeLabel} · Universal`
        : `v${version} (build ${build}) · Apple silicon & Intel`;
    }
    if (releaseMetaText) {
      releaseMetaText.textContent = '';
      const prefix = document.createTextNode('macOS ');
      const vStrong = document.createElement('strong');
      vStrong.textContent = version;
      const mid = document.createTextNode(' (build ');
      const bStrong = document.createElement('strong');
      bStrong.textContent = String(build);
      const tail = document.createTextNode(`) — ${notes}`);
      releaseMetaText.append(prefix, vStrong, mid, bStrong, tail);
    }
  }

  function applyWinReleaseUI(info, sizeLabel, assetFound) {
    const heroWinBtn = document.getElementById('hero-win-btn');
    const heroWinMeta = document.getElementById('hero-win-meta');
    if (info && isTrustedReleaseURL(info.url) && heroWinBtn) {
      heroWinBtn.href = info.url;
    }
    if (heroWinMeta) {
      if (info && info.build) {
        const label = info.version ? `v${info.version}` : `beta.${info.build}`;
        heroWinMeta.textContent = sizeLabel
          ? `${label} · ${sizeLabel} · Telegram & WhatsApp`
          : `${label} · Windows x64 · Telegram & WhatsApp`;
      } else if (assetFound && sizeLabel) {
        heroWinMeta.textContent = `Windows x64 Beta · ${sizeLabel} · Telegram & WhatsApp`;
      }
    }
  }

  async function hydrateReleases() {
    let macInfo = FALLBACK_MAC;
    let macSize = '';
    let winInfo = null;
    let winSize = '';
    let winAssetFound = false;

    try {
      const live = await fetchJsonWithTimeout(`${MAC_MANIFEST_URL}?v=${Date.now()}`, 5000);
      if (live && live.version && Number.isInteger(live.build)) {
        macInfo = live;
      }
    } catch {
      // GitHub release redirects may disallow CORS in browsers; keep clean fallback.
    }

    try {
      const liveWin = await fetchJsonWithTimeout(`${WIN_MANIFEST_URL}?v=${Date.now()}`, 4500);
      if (liveWin && Number.isInteger(liveWin.build)) {
        winInfo = liveWin;
      }
    } catch {
      // Optional Windows manifest fetch fallback.
    }

    try {
      const release = await fetchJsonWithTimeout(RELEASE_API_URL, 4500);
      if (release && Array.isArray(release.assets)) {
        const dmg = release.assets.find((a) => a && a.name === 'Unison.dmg');
        if (dmg && dmg.size) macSize = formatBytes(dmg.size);
        const exe = release.assets.find((a) => a && a.name === 'Unison-Windows-Setup.exe');
        if (exe) {
          winAssetFound = true;
          if (exe.size) winSize = formatBytes(exe.size);
        }
      }
    } catch {
      // Ignore API rate limits or offline states silently.
    }

    applyMacReleaseUI(macInfo, macSize);
    applyWinReleaseUI(winInfo, winSize, winAssetFound);
  }

  function setupCopyButton() {
    const btn = document.getElementById('copy-install-btn');
    const cmd = document.getElementById('install-cmd');
    const label = document.getElementById('copy-btn-label');
    const iconDefault = document.getElementById('copy-icon-default');
    const iconDone = document.getElementById('copy-icon-done');
    if (!btn || !cmd) return;

    let resetTimer = null;
    btn.addEventListener('click', async () => {
      const text = cmd.textContent.trim();
      let copied = false;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          copied = true;
        } catch {
          copied = false;
        }
      }
      if (!copied) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          copied = document.execCommand('copy');
        } catch {
          copied = false;
        }
        ta.remove();
      }

      if (copied) {
        btn.classList.add('copied');
        if (label) label.textContent = 'Copied';
        if (iconDefault) iconDefault.classList.add('hidden');
        if (iconDone) iconDone.classList.remove('hidden');
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          btn.classList.remove('copied');
          if (label) label.textContent = 'Copy';
          if (iconDefault) iconDefault.classList.remove('hidden');
          if (iconDone) iconDone.classList.add('hidden');
        }, 2000);
      }
    });
  }

  function setupPreview() {
    const winEl = document.getElementById('macos-window');
    const railListEl = document.getElementById('rail-list');
    const threadMessagesEl = document.getElementById('thread-messages');
    const threadAvatarEl = document.getElementById('thread-avatar');
    const threadTitleEl = document.getElementById('thread-title');
    const threadProviderTagEl = document.getElementById('thread-provider-tag');
    const threadFocusPillEl = document.getElementById('thread-focus-pill');
    const threadSubEl = document.getElementById('thread-sub');
    const composerForm = document.getElementById('thread-composer');
    const composerInput = document.getElementById('composer-input');
    const toastEl = document.getElementById('window-toast');

    const toggleRailBtn = document.getElementById('toggle-rail-btn');
    const railSidebarIcon = document.getElementById('rail-sidebar-icon');
    const railModeLabel = document.getElementById('rail-mode-label');
    const toggleFocusBtn = document.getElementById('toggle-focus-btn');
    const focusModeLabel = document.getElementById('focus-mode-label');
    const pinBtn = document.getElementById('thread-pin-btn');
    const muteBtn = document.getElementById('thread-mute-btn');
    const snoozeBtn = document.getElementById('thread-snooze-btn');

    const qjOverlay = document.getElementById('quickjump-overlay');
    const qjInput = document.getElementById('quickjump-input');
    const qjResults = document.getElementById('quickjump-results');
    const qjClose = document.getElementById('quickjump-close');

    const composeOverlay = document.getElementById('compose-overlay');
    const composeBody = document.getElementById('compose-body');
    const composeClose = document.getElementById('compose-close');
    const composeTabs = Array.from(document.querySelectorAll('[data-compose-provider]'));

    if (!winEl || !railListEl || !threadMessagesEl) return;

    const PROVIDER_META = {
      imessage: { name: 'Apple Messages', tag: 'iMessage', short: 'M', badge: 'MSG', sub: 'Local chat.db · Encrypted on-device' },
      telegram: { name: 'Telegram', tag: 'Telegram', short: 'T', badge: 'TG', sub: 'Isolated WKWebView · web.telegram.org' },
      whatsapp: { name: 'WhatsApp', tag: 'WhatsApp', short: 'W', badge: 'WA', sub: 'Isolated WKWebView · web.whatsapp.com' }
    };

    const CONTACTS = [
      { name: 'Maya Chen', handle: '+1 (415) 555-0142', subtitle: 'iMessage · Mobile' },
      { name: 'Sam Patel', handle: '+1 (415) 555-0198', subtitle: 'SMS · Mobile' },
      { name: 'Jordan Lee', handle: 'jordan@example.com', subtitle: 'iMessage · Apple ID' }
    ];

    const state = {
      railMode: 'expanded',
      filter: 'all',
      focusMode: false,
      activeId: 'imessage:maya',
      composeProvider: 'imessage',
      qjIndex: 0,
      chats: [
        {
          id: 'imessage:maya',
          provider: 'imessage',
          title: 'Maya Chen',
          initials: 'MC',
          color: '#2563EB',
          time: '10:42 AM',
          unread: 2,
          pinned: true,
          muted: false,
          snoozed: false,
          messages: [
            { fromMe: false, sender: 'Maya Chen', text: 'Did you test v1.1.0 Build 66 on Sequoia yet?', time: '10:38 AM', reaction: '❤️' },
            { fromMe: true, text: 'Yep — 4-column dark shell, GitHub cards & Cmd+I inspector feel instant.', time: '10:40 AM' },
            { fromMe: false, sender: 'Maya Chen', text: 'Nice! Send me the install.sh one-liner when it goes live.', time: '10:42 AM' }
          ]
        },
        {
          id: 'telegram:unison-beta',
          provider: 'telegram',
          title: 'Unison Beta',
          initials: 'UB',
          color: '#0284C7',
          time: '10:15 AM',
          unread: 3,
          pinned: false,
          muted: false,
          snoozed: false,
          messages: [
            { fromMe: false, sender: 'Elena', text: 'Universal arm64 + x86_64 DMG uploaded to beta-1.', time: '10:11 AM' },
            { fromMe: false, sender: 'Marcus', text: 'Confirmed WebRTC voice call stays active when rail is docked.', time: '10:15 AM' }
          ]
        },
        {
          id: 'whatsapp:alex',
          provider: 'whatsapp',
          title: 'Alex Rivera',
          initials: 'AR',
          color: '#059669',
          time: '9:54 AM',
          unread: 1,
          pinned: false,
          muted: false,
          snoozed: false,
          messages: [
            { fromMe: false, sender: 'Alex Rivera', text: 'Landing around 6pm — ping me on WhatsApp or iMessage.', time: '9:54 AM' }
          ]
        },
        {
          id: 'imessage:sam',
          provider: 'imessage',
          title: 'Sam Patel',
          initials: 'SP',
          color: '#4F46E5',
          time: 'Yesterday',
          unread: 0,
          pinned: false,
          muted: false,
          snoozed: false,
          messages: [
            { fromMe: true, text: 'Are we still on for coffee tomorrow at 9?', time: 'Yesterday' },
            { fromMe: false, sender: 'Sam Patel', text: 'Yes! See you near the Embarcadero.', time: 'Yesterday', reaction: '👍' }
          ]
        },
        {
          id: 'telegram:design',
          provider: 'telegram',
          title: 'Design Critique',
          initials: 'DC',
          color: '#475569',
          time: 'Tue',
          unread: 4,
          pinned: false,
          muted: true,
          snoozed: false,
          messages: [
            { fromMe: false, sender: 'Kai', text: 'Check the 52px titlebar hairline alignment in dark mode.', time: 'Tue' }
          ]
        }
      ]
    };

    let toastTimer = null;
    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2400);
    }

    function orderedChats() {
      const visible = state.chats.filter((c) => !c.snoozed);
      const pinned = visible.filter((c) => c.pinned);
      const rest = visible.filter((c) => !c.pinned);
      return [...pinned, ...rest];
    }

    function filteredChats() {
      const all = orderedChats();
      if (state.filter === 'all') return all;
      if (state.filter === 'unread') return all.filter((c) => c.unread > 0 && !c.muted);
      return all.filter((c) => c.provider === state.filter);
    }

    function activeChat() {
      return state.chats.find((c) => c.id === state.activeId) || orderedChats()[0] || state.chats[0];
    }

    function renderRail() {
      const items = filteredChats();
      railListEl.textContent = '';

      if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'rail-empty';
        empty.textContent = 'No matching conversations';
        railListEl.appendChild(empty);
        return;
      }

      const isExpanded = state.railMode === 'expanded';

      for (const chat of items) {
        const isActive = chat.id === state.activeId;
        const meta = PROVIDER_META[chat.provider];
        const lastMsg = chat.messages[chat.messages.length - 1];
        const previewText = lastMsg ? (lastMsg.fromMe ? `You: ${lastMsg.text}` : lastMsg.text) : meta.name;
        const showUnread = !state.focusMode && chat.unread > 0;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        btn.className = isExpanded
          ? `rail-row-expanded${isActive ? ' active' : ''}`
          : `rail-row-compact${isActive ? ' active' : ''}`;

        const avatarWrap = document.createElement('div');
        avatarWrap.className = 'avatar-wrap';

        const avatar = document.createElement('div');
        avatar.className = 'avatar-circle';
        avatar.style.backgroundColor = chat.color;
        avatar.textContent = chat.initials;

        const provBadge = document.createElement('span');
        provBadge.className = `provider-badge badge-${chat.provider}`;
        provBadge.textContent = meta.short;
        avatarWrap.append(avatar, provBadge);

        if (isExpanded) {
          const content = document.createElement('div');
          content.className = 'row-content';

          const top = document.createElement('div');
          top.className = 'row-top';
          const title = document.createElement('span');
          title.className = 'row-title';
          title.textContent = chat.title;
          const time = document.createElement('span');
          time.className = `row-time${showUnread ? ' has-unread' : ''}`;
          time.textContent = chat.time;
          top.append(title, time);

          const bottom = document.createElement('div');
          bottom.className = 'row-bottom';
          const preview = document.createElement('span');
          preview.className = 'row-preview';
          preview.textContent = previewText;

          const indicators = document.createElement('span');
          indicators.className = 'row-indicators';
          if (chat.muted) {
            const muteTag = document.createElement('span');
            muteTag.className = 'mute-tag';
            muteTag.textContent = 'Muted';
            indicators.appendChild(muteTag);
          }
          if (showUnread) {
            const pill = document.createElement('span');
            pill.className = `unread-pill${chat.muted ? ' is-muted' : ''}`;
            pill.textContent = String(chat.unread);
            indicators.appendChild(pill);
          } else if (chat.pinned) {
            const pinDot = document.createElement('span');
            pinDot.className = 'pin-dot';
            pinDot.title = 'Pinned';
            indicators.appendChild(pinDot);
          }

          bottom.append(preview, indicators);
          content.append(top, bottom);
          btn.append(avatarWrap, content);
        } else {
          const name = document.createElement('span');
          name.className = 'compact-name';
          name.textContent = chat.title;
          btn.append(avatarWrap, name);

          if (showUnread) {
            const pill = document.createElement('span');
            pill.className = `compact-unread${chat.muted ? ' is-muted' : ''}`;
            pill.textContent = String(chat.unread);
            btn.appendChild(pill);
          }
          if (chat.pinned) {
            const star = document.createElement('span');
            star.className = 'compact-pin';
            star.textContent = '★';
            btn.appendChild(star);
          }
        }

        btn.addEventListener('click', () => selectChat(chat.id));
        railListEl.appendChild(btn);
      }
    }

    function renderThread() {
      const chat = activeChat();
      if (!chat) return;
      const meta = PROVIDER_META[chat.provider];

      if (threadAvatarEl) {
        threadAvatarEl.textContent = chat.initials;
        threadAvatarEl.style.backgroundColor = chat.color;
      }
      if (threadTitleEl) threadTitleEl.textContent = chat.title;
      if (threadProviderTagEl) {
        threadProviderTagEl.textContent = meta.tag;
        threadProviderTagEl.className = `thread-provider-tag tag-${chat.provider}`;
      }
      if (threadFocusPillEl) {
        threadFocusPillEl.classList.toggle('hidden', !state.focusMode);
      }
      if (threadSubEl) threadSubEl.textContent = meta.sub;
      if (composerInput) {
        composerInput.placeholder = chat.provider === 'imessage'
          ? 'iMessage / SMS… (try sending a demo message)'
          : `Message ${chat.title} on ${meta.name}…`;
      }
      if (pinBtn) pinBtn.classList.toggle('is-active', chat.pinned);
      if (muteBtn) muteBtn.classList.toggle('is-active', chat.muted);

      threadMessagesEl.textContent = '';
      for (const msg of chat.messages) {
        const row = document.createElement('div');
        row.className = `msg-row ${msg.fromMe ? 'outgoing' : 'incoming'} provider-${chat.provider}`;

        if (!msg.fromMe && msg.sender) {
          const sender = document.createElement('span');
          sender.className = 'msg-sender';
          sender.textContent = msg.sender;
          row.appendChild(sender);
        }

        const bubble = document.createElement('div');
        bubble.className = 'msg-bubble';
        bubble.textContent = msg.text;
        row.appendChild(bubble);

        const metaRow = document.createElement('div');
        metaRow.className = 'msg-meta';
        const timeSpan = document.createElement('span');
        timeSpan.textContent = msg.time;
        metaRow.appendChild(timeSpan);
        if (msg.reaction) {
          const react = document.createElement('span');
          react.className = 'tapback';
          react.textContent = msg.reaction;
          metaRow.appendChild(react);
        }
        row.appendChild(metaRow);
        threadMessagesEl.appendChild(row);
      }
      threadMessagesEl.scrollTop = threadMessagesEl.scrollHeight;
    }

    function selectChat(id) {
      const target = state.chats.find((c) => c.id === id);
      if (!target) return;
      target.snoozed = false;
      target.unread = 0;
      state.activeId = target.id;
      renderRail();
      renderThread();
    }

    function setFilter(filter) {
      state.filter = filter;
      document.querySelectorAll('[data-filter]').forEach((el) => {
        const match = el.getAttribute('data-filter') === filter;
        el.classList.toggle('active', match);
        if (el.getAttribute('role') === 'tab') {
          el.setAttribute('aria-selected', match ? 'true' : 'false');
        }
      });
      renderRail();
    }

    function toggleRailMode() {
      state.railMode = state.railMode === 'expanded' ? 'compact' : 'expanded';
      winEl.setAttribute('data-rail-mode', state.railMode);
      const isExpanded = state.railMode === 'expanded';
      if (toggleRailBtn) toggleRailBtn.setAttribute('aria-pressed', isExpanded ? 'true' : 'false');
      if (railModeLabel) railModeLabel.textContent = isExpanded ? 'Expanded (260px)' : 'Compact (88px)';
      renderRail();
    }

    function toggleFocusMode() {
      state.focusMode = !state.focusMode;
      winEl.setAttribute('data-focus', state.focusMode ? 'true' : 'false');
      if (toggleFocusBtn) toggleFocusBtn.setAttribute('aria-pressed', state.focusMode ? 'true' : 'false');
      if (focusModeLabel) focusModeLabel.textContent = state.focusMode ? 'On (☾)' : 'Off';
      renderRail();
      renderThread();
      showToast(state.focusMode ? 'Focus Mode ON — notifications & badges silenced' : 'Focus Mode OFF');
    }

    function renderQuickJump() {
      if (!qjResults) return;
      const query = (qjInput ? qjInput.value : '').trim().toLowerCase();
      qjResults.textContent = '';

      const chatMatches = orderedChats().filter((c) => {
        if (!query) return true;
        const meta = PROVIDER_META[c.provider];
        return c.title.toLowerCase().includes(query) ||
          meta.name.toLowerCase().includes(query) ||
          c.messages.some((m) => m.text.toLowerCase().includes(query));
      });

      const entries = [];
      chatMatches.forEach((c) => entries.push({ type: 'chat', chat: c }));

      if (query.length >= 2) {
        state.chats
          .filter((c) => c.provider === 'imessage')
          .forEach((c) => {
            c.messages.forEach((m) => {
              if (m.text.toLowerCase().includes(query)) {
                entries.push({ type: 'hit', chat: c, text: m.text });
              }
            });
          });
      }

      if (entries.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'rail-empty';
        empty.textContent = 'No matching chats or Apple Messages history';
        qjResults.appendChild(empty);
        return;
      }

      if (state.qjIndex >= entries.length) state.qjIndex = 0;

      let lastSection = '';
      entries.forEach((entry, idx) => {
        const sec = entry.type === 'chat' ? 'CONVERSATIONS' : 'APPLE MESSAGES HISTORY';
        if (sec !== lastSection) {
          lastSection = sec;
          const h = document.createElement('div');
          h.className = 'qj-section-label';
          h.textContent = sec;
          qjResults.appendChild(h);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `qj-row${idx === state.qjIndex ? ' selected' : ''}${entry.type === 'hit' ? ' qj-hit' : ''}`;

        if (entry.type === 'chat') {
          const meta = PROVIDER_META[entry.chat.provider];
          const badge = document.createElement('span');
          badge.className = `qj-badge badge-${entry.chat.provider}`;
          badge.textContent = meta.badge;
          const title = document.createElement('span');
          title.textContent = entry.chat.title;
          btn.append(badge, title);
        } else {
          const t = document.createElement('span');
          t.className = 'qj-hit-title';
          t.textContent = entry.chat.title;
          const snip = document.createElement('span');
          snip.className = 'qj-hit-snippet';
          snip.textContent = entry.text;
          btn.append(t, snip);
        }

        btn.addEventListener('click', () => {
          closeQuickJump();
          selectChat(entry.chat.id);
        });
        qjResults.appendChild(btn);
      });

      qjResults._entries = entries;
    }

    function openQuickJump() {
      closeCompose();
      if (!qjOverlay) return;
      state.qjIndex = 0;
      if (qjInput) qjInput.value = '';
      qjOverlay.classList.remove('hidden');
      renderQuickJump();
      if (qjInput) qjInput.focus();
    }

    function closeQuickJump() {
      if (qjOverlay) qjOverlay.classList.add('hidden');
    }

    function renderCompose() {
      if (!composeBody) return;
      composeTabs.forEach((tab) => {
        const active = tab.getAttribute('data-compose-provider') === state.composeProvider;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      composeBody.textContent = '';

      if (state.composeProvider === 'imessage') {
        const toLbl = document.createElement('label');
        toLbl.className = 'compose-label';
        toLbl.textContent = 'TO (CONTACTS AUTOCOMPLETE)';

        const toInput = document.createElement('input');
        toInput.className = 'compose-input';
        toInput.placeholder = 'Search contact name, phone number, or Apple ID…';

        const contactsList = document.createElement('div');
        contactsList.className = 'compose-contacts';

        const msgInput = document.createElement('input');
        msgInput.className = 'compose-input';
        msgInput.placeholder = 'Write a text message…';

        const actions = document.createElement('div');
        actions.className = 'compose-actions-row';
        const send = document.createElement('button');
        send.type = 'button';
        send.className = 'compose-submit';
        send.textContent = 'Send Demo iMessage';
        actions.appendChild(send);

        function updateContacts() {
          const q = toInput.value.trim().toLowerCase();
          contactsList.textContent = '';
          CONTACTS.filter((c) => !q || c.name.toLowerCase().includes(q) || c.handle.toLowerCase().includes(q)).forEach((c) => {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'compose-contact-row';
            const n = document.createElement('span');
            n.textContent = c.name;
            const sub = document.createElement('span');
            sub.className = 'compose-contact-sub';
            sub.textContent = c.subtitle;
            row.append(n, sub);
            row.addEventListener('click', () => {
              toInput.value = `${c.name} (${c.handle})`;
              msgInput.focus();
            });
            contactsList.appendChild(row);
          });
        }

        toInput.addEventListener('input', updateContacts);
        send.addEventListener('click', () => {
          const target = toInput.value.trim() || 'Maya Chen';
          const text = msgInput.value.trim() || 'Hey! Trying out Unison Compose.';
          closeCompose();
          const match = state.chats.find((c) => c.provider === 'imessage' && target.toLowerCase().includes(c.title.toLowerCase())) || state.chats[0];
          match.messages.push({ fromMe: true, text, time: 'Just now' });
          selectChat(match.id);
          showToast(`Sent via Apple Messages to ${match.title}`);
        });

        updateContacts();
        composeBody.append(toLbl, toInput, contactsList, msgInput, actions);
      } else if (state.composeProvider === 'telegram') {
        const hint = document.createElement('p');
        hint.className = 'compose-hint';
        hint.textContent = 'Start a Telegram DM directly by @username, or open Telegram’s contact / group picker.';
        const input = document.createElement('input');
        input.className = 'compose-input';
        input.placeholder = '@username';
        const actions = document.createElement('div');
        actions.className = 'compose-actions-row';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'compose-submit tg';
        btn.textContent = 'Open DM';
        btn.addEventListener('click', () => {
          closeCompose();
          selectChat('telegram:unison-beta');
          showToast(`Opened Telegram ${input.value.trim() || '@unison'}`);
        });
        actions.appendChild(btn);
        composeBody.append(hint, input, actions);
      } else {
        const hint = document.createElement('p');
        hint.className = 'compose-hint';
        hint.textContent = 'Start a WhatsApp chat directly by phone number (with country code), or open WhatsApp’s picker.';
        const input = document.createElement('input');
        input.className = 'compose-input';
        input.placeholder = '+1 555 123 4567';
        const actions = document.createElement('div');
        actions.className = 'compose-actions-row';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'compose-submit wa';
        btn.textContent = 'Open Chat';
        btn.addEventListener('click', () => {
          closeCompose();
          selectChat('whatsapp:alex');
          showToast(`Opened WhatsApp chat (${input.value.trim() || 'Alex Rivera'})`);
        });
        actions.appendChild(btn);
        composeBody.append(hint, input, actions);
      }
    }

    function openCompose() {
      closeQuickJump();
      if (!composeOverlay) return;
      const cur = activeChat();
      state.composeProvider = cur ? cur.provider : 'imessage';
      composeOverlay.classList.remove('hidden');
      renderCompose();
    }

    function closeCompose() {
      if (composeOverlay) composeOverlay.classList.add('hidden');
    }

    // Event wiring
    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => setFilter(btn.getAttribute('data-filter')));
    });

    if (toggleRailBtn) toggleRailBtn.addEventListener('click', toggleRailMode);
    if (railSidebarIcon) railSidebarIcon.addEventListener('click', toggleRailMode);
    if (toggleFocusBtn) toggleFocusBtn.addEventListener('click', toggleFocusMode);

    document.getElementById('open-quickjump-btn')?.addEventListener('click', openQuickJump);
    document.getElementById('rail-search-icon')?.addEventListener('click', openQuickJump);
    document.getElementById('compact-search-btn')?.addEventListener('click', openQuickJump);

    document.getElementById('open-compose-btn')?.addEventListener('click', openCompose);
    document.getElementById('rail-compose-icon')?.addEventListener('click', openCompose);
    document.getElementById('compact-compose-btn')?.addEventListener('click', openCompose);

    if (qjClose) qjClose.addEventListener('click', closeQuickJump);
    if (qjOverlay) {
      qjOverlay.addEventListener('click', (e) => {
        if (e.target === qjOverlay) closeQuickJump();
      });
    }
    if (qjInput) {
      qjInput.addEventListener('input', () => {
        state.qjIndex = 0;
        renderQuickJump();
      });
      qjInput.addEventListener('keydown', (e) => {
        const entries = (qjResults && qjResults._entries) || [];
        if (e.key === 'Escape') {
          e.preventDefault();
          closeQuickJump();
        } else if (e.key === 'ArrowDown' && entries.length) {
          e.preventDefault();
          state.qjIndex = (state.qjIndex + 1) % entries.length;
          renderQuickJump();
        } else if (e.key === 'ArrowUp' && entries.length) {
          e.preventDefault();
          state.qjIndex = (state.qjIndex - 1 + entries.length) % entries.length;
          renderQuickJump();
        } else if (e.key === 'Enter' && entries[state.qjIndex]) {
          e.preventDefault();
          const chosen = entries[state.qjIndex].chat;
          closeQuickJump();
          selectChat(chosen.id);
        }
      });
    }

    if (composeClose) composeClose.addEventListener('click', closeCompose);
    if (composeOverlay) {
      composeOverlay.addEventListener('click', (e) => {
        if (e.target === composeOverlay) closeCompose();
      });
    }
    composeTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        state.composeProvider = tab.getAttribute('data-compose-provider');
        renderCompose();
      });
    });

    if (pinBtn) {
      pinBtn.addEventListener('click', () => {
        const c = activeChat();
        if (!c) return;
        c.pinned = !c.pinned;
        renderRail();
        renderThread();
        showToast(c.pinned ? `Pinned ${c.title} to top` : `Unpinned ${c.title}`);
      });
    }

    if (muteBtn) {
      muteBtn.addEventListener('click', () => {
        const c = activeChat();
        if (!c) return;
        c.muted = !c.muted;
        renderRail();
        renderThread();
        showToast(c.muted ? `Muted ${c.title} in Unison` : `Unmuted ${c.title}`);
      });
    }

    if (snoozeBtn) {
      snoozeBtn.addEventListener('click', () => {
        const c = activeChat();
        if (!c) return;
        c.snoozed = true;
        const next = orderedChats()[0];
        if (next) state.activeId = next.id;
        renderRail();
        renderThread();
        showToast(`Snoozed ${c.title} for 1 hour (click Reset/reload or filter to restore)`);
        setTimeout(() => {
          c.snoozed = false;
          renderRail();
        }, 4500);
      });
    }

    if (composerForm && composerInput) {
      composerForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = composerInput.value.trim();
        if (!text) return;
        const c = activeChat();
        if (!c) return;
        c.messages.push({ fromMe: true, text, time: 'Just now' });
        c.time = 'Now';
        composerInput.value = '';
        renderRail();
        renderThread();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (typeof e.key !== 'string') return;
      const inPreview = winEl.contains(document.activeElement) ||
        document.querySelector('.preview-controls')?.contains(document.activeElement);
      const isTextInput = document.activeElement &&
        (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA');

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && (!isTextInput || inPreview)) {
        e.preventDefault();
        if (qjOverlay && !qjOverlay.classList.contains('hidden')) closeQuickJump();
        else openQuickJump();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'd' && inPreview) {
        e.preventDefault();
        toggleFocusMode();
      } else if (e.key === 'Escape') {
        closeQuickJump();
        closeCompose();
      }
    });

    renderRail();
    renderThread();
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateReleases();
    setupCopyButton();
    setupPreview();
  });
})();
