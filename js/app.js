/**
 * app.js — จุดเริ่มต้นของแอป ผูก Event, Lucide Icons และคีย์ลัดทั้งหมด
 */
document.addEventListener('DOMContentLoaded', async () => {
  // 1. เริ่มต้นไอคอน, UI, Canvas, Presence และเชื่อม Backend จริง
  if (window.lucide?.createIcons) {
    window.lucide.createIcons();
  }

  App.ui.init();
  App.canvas.init();
  App.presence.init();

  await App.backend.init();
  await App.backend.joinRoom(App.state.roomSlug, App.state.roomTitle);

  // 2. ผูกปุ่มแถบด้านบน (Top Floating Header)
  document.getElementById('room-btn').addEventListener('click', App.ui.openRoomSwitcherModal);
  document.getElementById('back-public-btn').addEventListener('click', () => {
    App.ui.switchRoom(App.CONFIG.PUBLIC_ROOM_SLUG, App.CONFIG.PUBLIC_ROOM_TITLE);
  });
  document.getElementById('nickname-btn').addEventListener('click', App.ui.openNicknameModal);
  document.getElementById('toggle-bots-btn').addEventListener('click', App.presence.toggleCursors);
  document.getElementById('activity-btn').addEventListener('click', App.ui.openActivityModal);
  document.getElementById('sys-toggle-btn').addEventListener('click', App.inspector.toggleDrawer);
  document.getElementById('theme-btn').addEventListener('click', App.ui.toggleTheme);
  document.getElementById('share-btn').addEventListener('click', App.ui.copyShareLink);
  document.getElementById('export-btn').addEventListener('click', App.canvas.exportBoard);
  document.getElementById('zoom-reset-btn').addEventListener('click', App.canvas.resetViewport);

  // 3. แถบพิมพ์ข้อความด่วน (Quick Type Bar)
  document.getElementById('quick-type-form').addEventListener('submit', App.ui.handleQuickPost);

  // 4. แถบเครื่องมือด้านล่าง (Bottom Adaptive Dock)
  document.querySelectorAll('.dock-btn[data-tool]').forEach((btn) => {
    const tool = btn.dataset.tool;
    btn.addEventListener('click', () => App.ui.setTool(tool));
  });

  document.getElementById('undo-btn').addEventListener('click', App.history.undo);
  document.getElementById('redo-btn').addEventListener('click', App.history.redo);
  document.getElementById('delete-selected-btn').addEventListener('click', App.ui.handleQuickTrash);

  // 5. แผงสถานะหลังบ้าน (System Drawer)
  document.getElementById('sys-close-btn').addEventListener('click', App.inspector.toggleDrawer);
  document.getElementById('clear-logs-btn').addEventListener('click', App.inspector.clearLogs);
  document.querySelectorAll('.sys-tab[data-tab]').forEach((tab) => {
    tab.addEventListener('click', () => App.inspector.switchTab(tab.dataset.tab));
  });

  // 6. Modals
  document.getElementById('note-editor-close').addEventListener('click', App.ui.closeNoteEditor);
  document.getElementById('note-editor-cancel-btn').addEventListener('click', App.ui.closeNoteEditor);
  document.getElementById('note-editor-save-btn').addEventListener('click', App.ui.saveNoteEditor);
  document.getElementById('note-editor-delete-btn').addEventListener('click', App.ui.deleteEditingNote);
  document.getElementById('note-editor-pin-btn').addEventListener('click', App.ui.toggleEditingNotePin);
  document.getElementById('note-editor-textarea').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      App.ui.saveNoteEditor();
    }
  });

  document.getElementById('room-modal-close').addEventListener('click', () => App.ui.closeModal('room-switcher-modal'));
  document.getElementById('join-public-btn').addEventListener('click', () => {
    App.ui.switchRoom(App.CONFIG.PUBLIC_ROOM_SLUG, App.CONFIG.PUBLIC_ROOM_TITLE);
  });
  document.getElementById('random-room-name-btn').addEventListener('click', App.ui.randomizeRoomName);
  document.getElementById('custom-duration-num').addEventListener('input', App.ui.renderRoomDurationOptions);
  document.getElementById('room-password-toggle').addEventListener('change', (e) => {
    const pwdInput = document.getElementById('new-room-password');
    if (!pwdInput) return;
    pwdInput.classList.toggle('hidden', !e.target.checked);
    if (e.target.checked) pwdInput.focus();
  });
  document.getElementById('create-private-btn').addEventListener('click', App.ui.createPrivateLinkRoom);
  document.getElementById('room-code-form').addEventListener('submit', App.ui.joinRoomByCode);
  document.getElementById('delete-current-room-btn').addEventListener('click', App.ui.deleteCurrentRoom);
  document.getElementById('clear-board-btn').addEventListener('click', App.ui.requestClearBoard);

  document.getElementById('confirm-clear-cancel').addEventListener('click', () => App.ui.closeModal('confirm-clear-modal'));
  document.getElementById('confirm-clear-ok').addEventListener('click', App.ui.clearCurrentBoard);

  document.getElementById('nickname-form').addEventListener('submit', App.ui.saveGuestNickname);
  document.getElementById('nickname-cancel-btn').addEventListener('click', () => App.ui.closeModal('nickname-modal'));

  document.getElementById('room-password-form').addEventListener('submit', App.ui.handlePasswordSubmit);
  document.getElementById('room-password-back-btn').addEventListener('click', () => {
    App.ui.closeModal('room-password-modal');
    App.ui.switchRoom(App.CONFIG.PUBLIC_ROOM_SLUG, App.CONFIG.PUBLIC_ROOM_TITLE);
  });

  document.getElementById('export-modal-close').addEventListener('click', App.ui.closeExportModal);
  document.getElementById('export-download-btn').addEventListener('click', App.ui.triggerExportDownload);
  document.getElementById('export-share-btn').addEventListener('click', App.ui.triggerExportShare);

  document.getElementById('activity-modal-close').addEventListener('click', () => App.ui.closeModal('activity-modal'));

  // Layers Popover controls
  document.getElementById('add-layer-btn').addEventListener('click', App.canvas.addDrawLayer);
  document.getElementById('layers-close-btn').addEventListener('click', App.ui.closeLayersPanel);
  const layersPopover = document.getElementById('layers-popover');
  layersPopover.addEventListener('pointerdown', (e) => e.stopPropagation());
  layersPopover.addEventListener('click', (e) => e.stopPropagation());

  // ปิด Modal เมื่อคลิกพื้นหลังดำ (ยกเว้น room-password-modal ที่ต้องกรอกรหัสหรือกดกลับห้องกลาง)
  ['note-editor-modal', 'room-switcher-modal', 'nickname-modal', 'export-modal', 'activity-modal', 'confirm-clear-modal'].forEach((id) => {
    document.getElementById(id).addEventListener('click', (e) => {
      if (e.target.id === id) {
        if (id === 'note-editor-modal') App.ui.closeNoteEditor();
        else if (id === 'export-modal') App.ui.closeExportModal();
        else App.ui.closeModal(id);
      }
    });
  });

  // ดึงโฟกัสมาที่กระดานทันทีเมื่อคลิกหรือคลิกขวาบนกระดาน
  const canvasContainer = document.getElementById('canvas-container');
  canvasContainer.addEventListener('pointerdown', () => {
    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      document.activeElement.blur();
    }
    canvasContainer.focus({ preventScroll: true });
  }, { capture: true });

  // ปิด Context Menu และ Color Wheel เมื่อคลิกนอกเมนูหรือเปลี่ยนขนาดจอ
  document.addEventListener('click', (e) => {
    const menu = document.getElementById('context-menu');
    if (menu && !menu.contains(e.target)) {
      App.contextMenu.hide();
    }
    const wheel = document.getElementById('color-wheel-popover');
    if (wheel && !wheel.contains(e.target)) {
      App.colorWheel.close();
    }
    const layersPop = document.getElementById('layers-popover');
    if (layersPop && !layersPop.contains(e.target)) {
      App.ui.closeLayersPanel();
    }
  });
  window.addEventListener('resize', () => {
    App.contextMenu.hide();
    App.colorWheel.close();
    App.ui.closeLayersPanel();
  });
  window.addEventListener('blur', () => {
    App.contextMenu.hide();
    App.colorWheel.close();
    App.ui.closeLayersPanel();
  });
  document.getElementById('context-menu').addEventListener('contextmenu', (e) => e.preventDefault());

  // 7. คีย์ลัดทั้งหมด (ใช้ e.code รองรับทั้งคีย์บอร์ดไทยและอังกฤษ)
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable;
    const ctrl = e.ctrlKey || e.metaKey;

    if (e.key === 'Escape') {
      App.contextMenu.hide();
      App.colorWheel.close();
      App.ui.closeLayersPanel();
      App.ui.closeNoteEditor();
      App.ui.closeExportModal();
      ['room-switcher-modal', 'nickname-modal', 'activity-modal', 'confirm-clear-modal'].forEach((id) => App.ui.closeModal(id));
      if (!isTyping) App.ui.setTool('select');
      return;
    }

    if (isTyping) return;

    if (ctrl && !e.altKey) {
      if (e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) App.history.redo();
        else App.history.undo();
        return;
      }
      if (e.code === 'KeyY') {
        e.preventDefault();
        App.history.redo();
        return;
      }
      if (e.code === 'KeyC') {
        if (window.getSelection()?.toString()) return;
        e.preventDefault();
        App.canvas.copyItem();
        return;
      }
      if (e.code === 'KeyX') {
        if (window.getSelection()?.toString()) return;
        e.preventDefault();
        App.canvas.cutItem();
        return;
      }
      if (e.code === 'KeyV') {
        e.preventDefault();
        App.canvas.pasteItem();
        return;
      }
      if (e.code === 'KeyD') {
        e.preventDefault();
        App.canvas.duplicateItem();
        return;
      }
    }

    if (!ctrl && !e.altKey) {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (App.state.selectedItemId) {
          e.preventDefault();
          App.canvas.deleteSelected();
        }
      } else if (e.code === 'KeyV' || e.code === 'Digit1') {
        App.ui.setTool('select');
      } else if (e.code === 'KeyP' || e.code === 'Digit2') {
        App.ui.setTool('draw');
      } else if (e.code === 'KeyE' || e.code === 'Digit3') {
        App.ui.setTool('eraser');
      } else if (e.code === 'KeyN' || e.code === 'Digit4') {
        App.ui.setTool('note');
      } else if (e.code === 'KeyS' || e.code === 'Digit5') {
        App.ui.setTool('sticker');
      } else if (e.code === 'KeyC' || e.code === 'Digit6') {
        App.ui.setTool('chaos');
      }
    }
  });
});
