/**
 * history.js — ระบบ Undo / Redo (Ctrl+Z / Ctrl+Y) สำหรับทุกการเปลี่ยนแปลงบนกระดาน
 */
window.App = window.App || {};

App.history = (function () {
  const MAX_STEPS = 50;
  let undoStack = [];
  let redoStack = [];
  let isApplying = false;

  function clone(val) {
    return val == null ? val : JSON.parse(JSON.stringify(val));
  }

  function updateButtons() {
    const undoBtn = document.getElementById('undo-btn');
    const redoBtn = document.getElementById('redo-btn');
    const locked = App.state.isLocked;

    if (undoBtn) {
      const disabled = locked || undoStack.length === 0;
      undoBtn.disabled = disabled;
      undoBtn.classList.toggle('opacity-40', disabled);
      undoBtn.classList.toggle('cursor-not-allowed', disabled);
    }
    if (redoBtn) {
      const disabled = locked || redoStack.length === 0;
      redoBtn.disabled = disabled;
      redoBtn.classList.toggle('opacity-40', disabled);
      redoBtn.classList.toggle('cursor-not-allowed', disabled);
    }
  }

  function clear() {
    undoStack = [];
    redoStack = [];
    updateButtons();
  }

  /**
   * บันทึกการเปลี่ยนแปลง 1 ขั้นตอน
   * entry = { type: 'add' | 'update' | 'delete', before, after, label }
   */
  function push(entry) {
    if (isApplying) return;
    undoStack.push({
      type: entry.type,
      before: clone(entry.before),
      after: clone(entry.after),
      label: entry.label || 'แก้ไขกระดาน',
    });
    if (undoStack.length > MAX_STEPS) {
      undoStack.shift();
    }
    redoStack = [];
    updateButtons();
  }

  async function applyItem(item, actionCode, humanLabel) {
    const stamped = {
      ...clone(item),
      updatedBy: App.state.nickname,
      updatedAt: Date.now(),
      lastAction: humanLabel,
    };
    App.canvas.applyLocalSnapshot(stamped);
    await App.backend.saveItem(stamped, actionCode);
  }

  async function undo() {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว');
      return false;
    }
    if (!undoStack.length) {
      App.ui.showToast('ไม่มีรายการให้เลิกทำ');
      return false;
    }

    const entry = undoStack.pop();
    redoStack.push(entry);
    isApplying = true;

    try {
      if (entry.type === 'add') {
        const id = entry.after.id;
        App.canvas.applyRemoteDelete(id);
        await App.backend.deleteItem(id, 'UNDO_ADD');
      } else if (entry.type === 'update') {
        await applyItem(entry.before, 'UNDO_UPDATE', `เลิกทำ: ${entry.label}`);
      } else if (entry.type === 'delete') {
        const list = Array.isArray(entry.before) ? entry.before : [entry.before];
        for (const item of list) {
          await applyItem(item, 'UNDO_DELETE', `กู้คืน: ${entry.label}`);
        }
      }
      App.ui.showToast(`↩️ เลิกทำ: ${entry.label}`);
    } finally {
      isApplying = false;
      updateButtons();
    }
    return true;
  }

  async function redo() {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว');
      return false;
    }
    if (!redoStack.length) {
      App.ui.showToast('ไม่มีรายการให้ทำซ้ำ');
      return false;
    }

    const entry = redoStack.pop();
    undoStack.push(entry);
    isApplying = true;

    try {
      if (entry.type === 'add') {
        await applyItem(entry.after, 'REDO_ADD', `ทำซ้ำ: ${entry.label}`);
      } else if (entry.type === 'update') {
        await applyItem(entry.after, 'REDO_UPDATE', `ทำซ้ำ: ${entry.label}`);
      } else if (entry.type === 'delete') {
        const list = Array.isArray(entry.before) ? entry.before : [entry.before];
        for (const item of list) {
          App.canvas.applyRemoteDelete(item.id);
          await App.backend.deleteItem(item.id, 'REDO_DELETE');
        }
      }
      App.ui.showToast(`↪️ ทำซ้ำ: ${entry.label}`);
    } finally {
      isApplying = false;
      updateButtons();
    }
    return true;
  }

  return {
    push,
    undo,
    redo,
    clear,
    updateButtons,
    canUndo: () => undoStack.length > 0 && !App.state.isLocked,
    canRedo: () => redoStack.length > 0 && !App.state.isLocked,
  };
})();
