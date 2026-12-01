/**
 * presence.js — แสดงเคอร์เซอร์เพื่อนที่ออนไลน์จริง และตัวนับถอยหลังเวลาห้องจริง
 */
window.App = window.App || {};

App.presence = (function () {
  let countdownTimer = null;

  function updateOnlineCount() {
    const btn = document.getElementById('toggle-bots-btn');
    const countSpan = document.getElementById('online-count');
    const count = Math.max(1, Object.keys(App.state.onlineUsers).length);

    if (countSpan) {
      countSpan.textContent = App.state.showCursors ? `ออนไลน์ (${count})` : `ซ่อนเคอร์เซอร์ (${count})`;
    }
    if (btn) {
      btn.classList.toggle('opacity-60', !App.state.showCursors);
    }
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
      el.className = 'bot-cursor flex items-start gap-1 transition-transform duration-75 ease-out';
      el.style.transform = `translate3d(${screenPos.x}px, ${screenPos.y}px, 0)`;

      const nameSafe = (user.nickname || 'ผู้มาเยือน')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

      el.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="${user.color || '#3b82f6'}" stroke="#ffffff" stroke-width="2">
          <path d="M5.5 3.21V20.8c0 .45.54.67.85.35l4.86-4.86a.5.5 0 0 1 .35-.15h6.87a.5.5 0 0 0 .35-.85L6.35 2.85a.5.5 0 0 0-.85.35Z"/>
        </svg>
        <span class="px-2 py-0.5 rounded-full text-[11px] font-bold text-white shadow-sm whitespace-nowrap mt-3 -ml-1" style="background:${user.color || '#3b82f6'}">${nameSafe}</span>
      `;
      container.appendChild(el);
    });
  }

  function toggleCursors() {
    App.state.showCursors = !App.state.showCursors;
    updateOnlineCount();
    renderCursors();
    App.ui.showToast(App.state.showCursors ? '👀 เปิดแสดงเคอร์เซอร์เพื่อนออนไลน์แล้ว' : '🙈 ซ่อนเคอร์เซอร์ชั่วคราว');
  }

  function updateCountdownDisplay() {
    const badge = document.getElementById('timer-badge');
    const text = document.getElementById('countdown-text');
    if (!text) return;

    if (!App.state.expiresAt) {
      text.textContent = '∞ ตลอดไป';
      if (badge) {
        badge.className = 'hidden sm:flex items-center gap-1 text-xs font-mono font-semibold px-2 py-0.5 rounded-lg bg-emerald-100/80 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0';
      }
      return;
    }

    const diffMs = Math.max(0, new Date(App.state.expiresAt).getTime() - Date.now());
    const sec = Math.floor(diffMs / 1000);

    if (sec <= 0) {
      text.textContent = 'หมดเวลาแล้ว';
      if (badge) {
        badge.className = 'hidden sm:flex items-center gap-1 text-xs font-mono font-semibold px-2 py-0.5 rounded-lg bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 shrink-0';
      }
      App.backend.computeLockState();
      return;
    }

    const days = Math.floor(sec / 86400);
    const h = String(Math.floor((sec % 86400) / 3600)).padStart(2, '0');
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    text.textContent = days > 0 ? `${days} วัน ${h}:${m}` : `${h}:${m}:${s}`;
    if (badge) {
      badge.className = 'hidden sm:flex items-center gap-1 text-xs font-mono font-semibold px-2 py-0.5 rounded-lg bg-amber-100/80 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 shrink-0';
    }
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
