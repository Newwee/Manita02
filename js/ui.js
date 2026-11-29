/**
 * ui.js — จัดการหน้าต่าง Modal, ปุ่มเครื่องมือ, สี, ธีม, แจ้งเตือน Toast และแก้ข้อความในแอป
 */
window.App = window.App || {};

App.ui = (function () {
  let toastTimer = null;
  let textModalCallback = null;

  function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.opacity = '0';
    }, 2200);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'flex';
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  }

  function openTextModal({ title, placeholder, initialValue = '', confirmText = 'บันทึก', onConfirm }) {
    textModalCallback = onConfirm;
    document.getElementById('text-modal-title').textContent = title;
    const input = document.getElementById('text-modal-input');
    input.placeholder = placeholder || '';
    input.value = initialValue;
    document.getElementById('text-modal-confirm').textContent = confirmText;
    openModal('text-modal');
    setTimeout(() => {
      input.focus();
      input.select();
    }, 40);
  }

  function submitTextModal(e) {
    e.preventDefault();
    const input = document.getElementById('text-modal-input');
    const val = input.value.trim();
    if (!val) return;
    const cb = textModalCallback;
    textModalCallback = null;
    closeModal('text-modal');
    if (cb) cb(val);
  }

  function openNicknameModal() {
    openTextModal({
      title: '🏷️ ตั้งชื่อเล่นของคุณ',
      placeholder: 'พิมพ์ชื่อเล่นที่ต้องการ...',
      initialValue: App.state.nickname,
      confirmText: 'บันทึกชื่อ',
      onConfirm: (next) => {
        App.state.nickname = next;
        localStorage.setItem('chaos_nickname', next);
        document.getElementById('nickname-btn').textContent = next;
        App.backend.updateNicknamePresence();
        showToast(`เปลี่ยนชื่อเป็น "${next}" แล้ว`);
      },
    });
  }

  function renderColorPicker() {
    const container = document.getElementById('color-picker');
    if (!container) return;
    container.innerHTML = '';

    App.CONFIG.COLORS.forEach((c) => {
      const isActive = c.id === App.state.activeColorId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = `สี${c.label}`;
      btn.className = `h-5 w-5 rounded-full ${c.dotClass} transition ${
        isActive ? 'ring-2 ring-offset-2 ring-zinc-500 dark:ring-zinc-300 dark:ring-offset-zinc-900 scale-110' : 'hover:scale-110'
      }`;
      btn.addEventListener('click', () => {
        App.state.activeColorId = c.id;
        App.state.noteColor = c.note;
        App.state.strokeColor = c.stroke;
        renderColorPicker();
        showToast(`เปลี่ยนเป็นสี${c.label}แล้ว`);
      });
      container.appendChild(btn);
    });
  }

  function bumpAdaptiveTool(toolName) {
    App.state.toolUsage[toolName] = (App.state.toolUsage[toolName] || 1) + 1;
    document.querySelectorAll('.tool-btn').forEach((btn) => {
      const t = btn.dataset.tool;
      if (App.state.toolUsage[t] >= 3) {
        btn.classList.add('scale-105', 'px-4');
      }
    });
  }

  function setTool(toolName) {
    App.state.tool = toolName;
    bumpAdaptiveTool(toolName);
    App.canvas.refreshToolInteractivity();

    document.querySelectorAll('.tool-btn').forEach((btn) => {
      if (btn.dataset.tool === 'chaos') return;
      const active = btn.dataset.tool === toolName;
      btn.className = active
        ? 'tool-btn flex items-center gap-1.5 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 px-3.5 py-2 text-xs font-bold transition-all shrink-0'
        : 'tool-btn flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition-all shrink-0';
    });

    const msg =
      toolName === 'draw'
        ? 'โหมดวาดรูป: ลากนิ้ววาดได้เลย'
        : toolName === 'note'
          ? 'โหมดวางโน้ต: แตะพื้นที่ว่างเพื่อแปะ'
          : 'โหมดจับ/เลื่อนกระดาน';
    showToast(msg);
  }

  function updateDeleteBtn(visible) {
    const btn = document.getElementById('delete-selected-btn');
    if (!btn) return;
    btn.classList.toggle('hidden', !visible);
    btn.classList.toggle('flex', visible);
  }

  function applyLockState() {
    const banner = document.getElementById('locked-banner');
    const quickInput = document.getElementById('quick-input');
    const quickBtn = document.getElementById('quick-submit-btn');

    if (banner) {
      banner.classList.toggle('hidden', !App.state.isLocked);
    }
    if (quickInput) {
      quickInput.disabled = App.state.isLocked;
      quickInput.placeholder = App.state.isLocked
        ? '🔒 ห้องนี้หมดเวลา 24 ชม. แล้ว (อ่านอย่างเดียว)'
        : 'พิมพ์ข้อความแล้วกด Enter เพื่อแปะลงบอร์ดทันที...';
    }
    if (quickBtn) {
      quickBtn.disabled = App.state.isLocked;
      quickBtn.classList.toggle('opacity-50', App.state.isLocked);
    }
    App.canvas.refreshToolInteractivity();
  }

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const shell = document.getElementById('app-shell');
    if (shell) {
      shell.classList.toggle('canvas-grid-light', !isDark);
      shell.classList.toggle('canvas-grid-dark', isDark);
    }
  }

  function toggleTheme() {
    App.state.theme = App.state.theme === 'light' ? 'dark' : 'light';
    localStorage.setItem('chaos_theme', App.state.theme);
    applyTheme(App.state.theme);
    showToast(App.state.theme === 'dark' ? 'เปลี่ยนเป็น Dark Mode 🌙' : 'เปลี่ยนเป็น Light Mode ☀️');
  }

  async function switchRoom(slug, title) {
    const cleanSlug = slug.trim();
    if (!cleanSlug) return;
    document.getElementById('room-name-label').textContent = title;
    try {
      const nextUrl = cleanSlug === App.CONFIG.PUBLIC_ROOM_SLUG
        ? window.location.pathname
        : `${window.location.pathname}?room=${encodeURIComponent(cleanSlug)}`;
      window.history.replaceState({}, '', nextUrl);
    } catch (e) {}
    closeModal('room-modal');
    await App.backend.joinRoom(cleanSlug, title);
    showToast(`เข้าสู่ ${App.state.roomTitle} แล้ว!`);
  }

  function createPrivateLinkRoom() {
    const randomSlug = Math.random().toString(36).substring(2, 8).toUpperCase();
    switchRoom(randomSlug, `🔒 ห้องเพื่อน #${randomSlug}`);
  }

  function joinRoomByCode(e) {
    e.preventDefault();
    const input = document.getElementById('room-code-input');
    const code = input.value.trim();
    if (!code) return;
    input.value = '';
    switchRoom(code, `🔒 ห้องเพื่อน #${code}`);
  }

  function copyShareLink() {
    const base = window.location.origin !== 'null'
      ? `${window.location.origin}${window.location.pathname}`
      : window.location.href.split('?')[0];
    const shareUrl = App.state.roomSlug === App.CONFIG.PUBLIC_ROOM_SLUG
      ? base
      : `${base}?room=${encodeURIComponent(App.state.roomSlug)}`;

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareUrl).catch(() => {});
    }
    App.inspector.logEvent('SHARE_LINK', { url: shareUrl });
    showToast('คัดลอกลิงก์เข้าห้องทันทีแล้ว! ส่งให้เพื่อนได้เลย');
  }

  async function activateVip() {
    await App.backend.upgradeVip();
    closeModal('vip-modal');
    showToast('👑 อัปเกรดเป็นห้องถาวร VIP เรียบร้อย!');
  }

  async function clearCurrentBoard() {
    if (App.state.isLocked) {
      showToast('🔒 ห้องหมดเวลาแล้ว');
      return;
    }
    await App.backend.clearRoom();
    App.canvas.loadItems([]);
    closeModal('room-modal');
    showToast('🧹 ล้างกระดานห้องนี้เรียบร้อย');
  }

  function handleQuickPost(e) {
    e.preventDefault();
    if (App.state.isLocked) {
      showToast('🔒 ห้องหมดเวลาแล้ว');
      return;
    }
    const input = document.getElementById('quick-input');
    const val = input.value.trim();
    if (!val) return;
    App.canvas.addStickyNote(val);
    input.value = '';
    showToast('แปะข้อความลงบอร์ดแล้ว!');
  }

  async function handleSupabaseConnectForm(e) {
    e.preventDefault();
    const url = document.getElementById('sb-url-input').value.trim();
    const key = document.getElementById('sb-key-input').value.trim();
    if (!url || !key) return;
    await App.backend.connectManualSupabase(url, key);
    showToast(App.state.backendMode === 'supabase' ? '🟢 เชื่อมต่อ Supabase สำเร็จ!' : 'เชื่อมต่อไม่สำเร็จ');
  }

  function init() {
    document.getElementById('room-name-label').textContent = App.state.roomTitle;
    document.getElementById('nickname-btn').textContent = App.state.nickname;
    applyTheme(App.state.theme);
    renderColorPicker();
  }

  return {
    init,
    showToast,
    openModal,
    closeModal,
    openTextModal,
    submitTextModal,
    openNicknameModal,
    bumpAdaptiveTool,
    setTool,
    updateDeleteBtn,
    applyLockState,
    toggleTheme,
    switchRoom,
    createPrivateLinkRoom,
    joinRoomByCode,
    copyShareLink,
    activateVip,
    clearCurrentBoard,
    handleQuickPost,
    handleSupabaseConnectForm,
  };
})();
