/**
 * inspector.js — ระบบตรวจสอบสถานะหลังบ้าน (Live Event Stream, Database State, การเชื่อมต่อ Supabase)
 */
window.App = window.App || {};

App.inspector = (function () {
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function updateConnectionBadge() {
    const badge = document.getElementById('conn-status-badge');
    const modeStat = document.getElementById('stat-mode');
    const isSb = App.state.backendMode === 'supabase';

    if (badge) {
      badge.textContent = isSb ? '🟢 Supabase Live Connected' : '🟡 Local Multi-Tab Mode';
      badge.className = isSb
        ? 'rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400'
        : 'rounded-lg bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-400';
    }
    if (modeStat) {
      modeStat.textContent = isSb ? 'Supabase' : 'Local';
    }
  }

  function refreshDbView() {
    const s = App.state;
    const roomPre = document.getElementById('db-room-json');
    const itemsPre = document.getElementById('db-items-json');
    const statItems = document.getElementById('stat-items');
    const statEvents = document.getElementById('stat-events');

    if (statItems) statItems.textContent = s.items.length;
    if (statEvents) statEvents.textContent = s.events.length;

    if (roomPre) {
      roomPre.textContent = JSON.stringify({
        slug: s.roomSlug,
        title: s.roomTitle,
        is_vip: s.isVip,
        max_users: s.maxUsers,
        expires_at: s.expiresAt,
        is_locked: s.isLocked,
        backend_mode: s.backendMode,
      }, null, 2);
    }

    if (itemsPre) {
      itemsPre.textContent = JSON.stringify(s.items.slice(-8), null, 2);
    }
  }

  function logEvent(actionType, detailObj) {
    const s = App.state;
    const eventRecord = {
      id: s.events.length + 1,
      room_slug: s.roomSlug,
      action: actionType,
      actor: s.nickname,
      timestamp_ms: Date.now(),
      payload: detailObj,
    };
    s.events.unshift(eventRecord);

    const logList = document.getElementById('event-log-list');
    if (logList) {
      const div = document.createElement('div');
      div.className = 'rounded-lg border border-zinc-800 bg-zinc-900/90 p-2 text-zinc-300';
      div.innerHTML = `
        <div class="flex justify-between text-[10px] text-zinc-400">
          <span class="font-bold text-indigo-400">[${escapeHtml(actionType)}]</span>
          <span>${new Date().toLocaleTimeString()}</span>
        </div>
        <div class="truncate text-zinc-200 mt-0.5">${escapeHtml(JSON.stringify(detailObj))}</div>
      `;
      logList.prepend(div);
      if (logList.children.length > 30) logList.lastChild.remove();
    }

    refreshDbView();
  }

  function toggleDrawer() {
    document.getElementById('system-drawer').classList.toggle('translate-x-full');
  }

  function switchTab(tabName) {
    document.querySelectorAll('.sys-panel').forEach((p) => p.classList.add('hidden'));
    const target = document.getElementById(`panel-${tabName}`);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.sys-tab').forEach((t) => {
      t.className = 'sys-tab rounded-t-lg px-3 py-2 font-semibold text-zinc-400 hover:text-white';
    });
    const activeTab = document.getElementById(`tab-${tabName}`);
    if (activeTab) {
      activeTab.className = 'sys-tab rounded-t-lg bg-zinc-800 px-3 py-2 font-bold text-white';
    }
  }

  function clearLogs() {
    const logList = document.getElementById('event-log-list');
    if (logList) logList.innerHTML = '';
  }

  return {
    logEvent,
    refreshDbView,
    updateConnectionBadge,
    toggleDrawer,
    switchTab,
    clearLogs,
  };
})();
