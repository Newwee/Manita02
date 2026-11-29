/**
 * app.js — จุดเริ่มต้นของแอปและผูก Event ทั้งหมดเข้าด้วยกัน
 */
document.addEventListener('DOMContentLoaded', async () => {
  // 1. เริ่มต้น UI + Canvas + Presence และเชื่อม Backend จริง
  App.ui.init();
  App.canvas.init();
  App.presence.init();

  await App.backend.init();
  await App.backend.joinRoom(App.state.roomSlug, App.state.roomTitle);

  // 2. ผูกปุ่มแถบด้านบน (Top Floating Bar)
  document.getElementById('room-btn').addEventListener('click', () => App.ui.openModal('room-modal'));
  document.getElementById('nickname-btn').addEventListener('click', App.ui.openNicknameModal);
  document.getElementById('sys-toggle-btn').addEventListener('click', App.inspector.toggleDrawer);
  document.getElementById('bot-toggle-btn').addEventListener('click', App.presence.toggleCursors);
  document.getElementById('theme-btn').addEventListener('click', App.ui.toggleTheme);
  document.getElementById('share-btn').addEventListener('click', App.ui.copyShareLink);
  document.getElementById('export-btn').addEventListener('click', App.canvas.exportBoard);

  // 3. แถบพิมพ์ข้อความด่วน (Quick Type Bar)
  document.getElementById('quick-type-form').addEventListener('submit', App.ui.handleQuickPost);

  // 4. แถบเครื่องมือด้านล่าง (Bottom Dock)
  document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
    const tool = btn.dataset.tool;
    if (tool === 'sticker') {
      btn.addEventListener('click', App.canvas.dropRandomSticker);
    } else if (tool === 'chaos') {
      btn.addEventListener('click', App.canvas.triggerChaosBomb);
    } else {
      btn.addEventListener('click', () => App.ui.setTool(tool));
    }
  });

  document.getElementById('delete-selected-btn').addEventListener('click', App.canvas.deleteSelected);
  document.getElementById('vip-btn').addEventListener('click', () => App.ui.openModal('vip-modal'));

  // 5. แผงสถานะหลังบ้าน (System Drawer)
  document.getElementById('sys-close-btn').addEventListener('click', App.inspector.toggleDrawer);
  document.getElementById('clear-logs-btn').addEventListener('click', App.inspector.clearLogs);
  document.getElementById('sb-connect-form').addEventListener('submit', App.ui.handleSupabaseConnectForm);
  document.querySelectorAll('.sys-tab[data-tab]').forEach((tab) => {
    tab.addEventListener('click', () => App.inspector.switchTab(tab.dataset.tab));
  });

  // 6. Modals
  document.getElementById('room-modal-close').addEventListener('click', () => App.ui.closeModal('room-modal'));
  document.getElementById('join-public-btn').addEventListener('click', () => {
    App.ui.switchRoom(App.CONFIG.PUBLIC_ROOM_SLUG, App.CONFIG.PUBLIC_ROOM_TITLE);
  });
  document.getElementById('create-private-btn').addEventListener('click', App.ui.createPrivateLinkRoom);
  document.getElementById('room-code-form').addEventListener('submit', App.ui.joinRoomByCode);
  document.getElementById('clear-board-btn').addEventListener('click', App.ui.clearCurrentBoard);

  document.getElementById('vip-modal-close').addEventListener('click', () => App.ui.closeModal('vip-modal'));
  document.getElementById('vip-activate-btn').addEventListener('click', App.ui.activateVip);

  document.getElementById('text-modal-close').addEventListener('click', () => App.ui.closeModal('text-modal'));
  document.getElementById('text-modal-cancel').addEventListener('click', () => App.ui.closeModal('text-modal'));
  document.getElementById('text-modal-form').addEventListener('submit', App.ui.submitTextModal);

  // ปิด Modal เมื่อคลิกพื้นหลังดำ
  ['room-modal', 'vip-modal', 'text-modal'].forEach((id) => {
    document.getElementById(id).addEventListener('click', (e) => {
      if (e.target.id === id) App.ui.closeModal(id);
    });
  });

  // 7. คีย์ลัด
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA';

    if (e.key === 'Escape') {
      ['room-modal', 'vip-modal', 'text-modal'].forEach((id) => App.ui.closeModal(id));
      return;
    }

    if (!isTyping && (e.key === 'Delete' || e.key === 'Backspace')) {
      App.canvas.deleteSelected();
    }
  });
});
