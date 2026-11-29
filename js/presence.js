/**
 * presence.js — แสดงเคอร์เซอร์เพื่อนที่ออนไลน์จริง (Realtime Broadcast/Presence) และนับถอยหลังเวลาห้องจริง
 */
window.App = window.App || {};

App.presence = (function () {
  let countdownTimer = null;

  function updateOnlineCount() {
    const btn = document.getElementById('bot-toggle-btn');
    if (!btn) return;
    const count = Math.max(1, Object.keys(App.state.onlineUsers).length);
    btn.textContent = App.state.showCursors ? `👥 ออนไลน์ (${count})` : `👤 ซ่อนเคอร์เซอร์ (${count})`;
  }

  function renderCursors() {
    const container = document.getElementById('cursors-layer');
    if (!container) return;
    container.innerHTML = '';
    if (!App.state.showCursors) return;

    const now = Date.now();
    Object.entries(App.state.onlineUsers).forEach(([sid, user]) => {
      if (sid === App.state.sessionId) return;
      if (user.x == null || user.y == null) return;
      if (now - (user.lastSeen || 0) > 15000) return;

      const screenPos = App.canvas.worldToScreen(user.x, user.y);
      if (!screenPos) return;

      const el = document.createElement('div');
      el.className = 'absolute transition-transform duration-75 ease-out flex items-start gap-1';
      el.style.transform = `translate(${screenPos.x}px, ${screenPos.y}px)`;

      const nameSafe = (user.nickname || 'ผู้มาเยือน')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

      el.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="${user.color || '#3b82f6'}">
          <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>
        </svg>
        <span class="rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow whitespace-nowrap" style="background:${user.color || '#3b82f6'}">${nameSafe}</span>
      `;
      container.appendChild(el);
    });
  }

  function toggleCursors() {
    App.state.showCursors = !App.state.showCursors;
    updateOnlineCount();
    renderCursors();
  }

  function updateCountdownDisplay() {
    const badge = document.getElementById('countdown-badge');
    if (!badge) return;

    if (App.state.isVip || !App.state.expiresAt) {
      badge.textContent = '👑 ถาวร (VIP)';
      badge.className = 'flex items-center gap-1 rounded-lg bg-amber-500/15 px-2 py-1 text-xs font-bold text-amber-600 dark:text-amber-400 font-mono-code';
      return;
    }

    const diffMs = Math.max(0, new Date(App.state.expiresAt).getTime() - Date.now());
    const sec = Math.floor(diffMs / 1000);

    if (sec <= 0) {
      badge.textContent = '🔒 หมดเวลาแล้ว';
      badge.className = 'flex items-center gap-1 rounded-lg bg-zinc-500/15 px-2 py-1 text-xs font-bold text-zinc-600 dark:text-zinc-400 font-mono-code';
      App.backend.computeLockState();
      return;
    }

    const h = String(Math.floor(sec / 3600)).padStart(2, '0');
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    badge.textContent = `⏳ ${h}:${m}:${s}`;
    badge.className = 'flex items-center gap-1 rounded-lg bg-rose-500/10 px-2 py-1 text-xs font-bold text-rose-600 dark:text-rose-400 font-mono-code';
  }

  function init() {
    updateOnlineCount();
    updateCountdownDisplay();
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = setInterval(updateCountdownDisplay, 1000);
  }

  return {
    init,
    toggleCursors,
    renderCursors,
    updateOnlineCount,
    updateCountdownDisplay,
  };
})();
