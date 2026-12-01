/**
 * inspector.js — ระบบตรวจสอบสถานะหลังบ้าน และประวัติ "ใครทำอะไร" ในห้อง
 */
window.App = window.App || {};

App.inspector = (function () {
  const ACTION_META = {
    ADD_NOTE:           { icon: '📝', label: 'แปะโน้ต' },
    ADD_STICKER:        { icon: '😊', label: 'แปะสติกเกอร์' },
    ADD_CHAOS:          { icon: '💣', label: 'ปล่อยไอเทมป่วน' },
    REMOTE_ADD:         { icon: '📝', label: 'เพิ่มวัตถุใหม่' },
    UPDATE_NOTE:        { icon: '✏️', label: 'แก้ไขข้อความโน้ต' },
    TOGGLE_PIN:         { icon: '📌', label: 'ปักหมุด/ปลดหมุดโน้ต' },
    REMOTE_UPDATE:      { icon: '✏️', label: 'อัปเดตวัตถุ' },
    REMOTE_SYNC:        { icon: '🔄', label: 'อัปเดตกระดาน' },
    COMMIT_STROKE:      { icon: '🎨', label: 'วาดเส้น' },
    COMMIT_MOVE:        { icon: '✋', label: 'ย้าย/ปรับขนาดวัตถุ' },
    COMMIT_MOVE_STROKE: { icon: '✋', label: 'ย้าย/ปรับขนาดเส้น' },
    CHANGE_COLOR:       { icon: '🎨', label: 'เปลี่ยนสี' },
    PASTE_ITEM:         { icon: '📋', label: 'วางวัตถุ' },
    DUPLICATE_ITEM:     { icon: '📑', label: 'ทำซ้ำวัตถุ' },
    CUT_ITEM:           { icon: '✂️', label: 'ตัดวัตถุ' },
    ERASE_BRUSH:        { icon: '🧽', label: 'ลบตามวงยางลบ' },
    ERASE_ITEM:         { icon: '🧽', label: 'ลบทั้งชิ้น' },
    UPDATE_LAYERS:      { icon: '🗂️', label: 'อัปเดต Layer วาดรูป' },
    DELETE_ITEM:        { icon: '🗑️', label: 'ลบวัตถุ' },
    REMOTE_DELETE:      { icon: '🗑️', label: 'ลบวัตถุ' },
    UNDO_ADD:           { icon: '↩️', label: 'เลิกทำการเพิ่ม' },
    UNDO_UPDATE:        { icon: '↩️', label: 'เลิกทำการแก้ไข' },
    UNDO_DELETE:        { icon: '↩️', label: 'กู้คืนรายการที่ลบ' },
    REDO_ADD:           { icon: '↪️', label: 'ทำซ้ำการเพิ่ม' },
    REDO_UPDATE:        { icon: '↪️', label: 'ทำซ้ำการแก้ไข' },
    REDO_DELETE:        { icon: '↪️', label: 'ทำซ้ำการลบ' },
    CLEAR_ROOM:         { icon: '🧹', label: 'ล้างกระดานทั้งหมด' },
    DELETE_ROOM:        { icon: '🗑️', label: 'ลบห้อง' },
    EXPORT_PNG:         { icon: '📸', label: 'บันทึกภาพกระดาน' },
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function formatTime(ts) {
    if (!ts) return '';
    return new Date(ts).toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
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
        expires_at: s.expiresAt,
        has_password: s.hasPassword,
        is_owner: s.isRoomOwner,
        is_locked: s.isLocked,
        backend_mode: s.backendMode,
      }, null, 2);
    }

    if (itemsPre) {
      itemsPre.textContent = JSON.stringify(s.items.slice(-8), null, 2);
    }
  }

  function recordActivity(actionType, detailObj, actorOverride) {
    const meta = ACTION_META[actionType];
    if (!meta) return;

    const actor = actorOverride || detailObj?.updatedBy || detailObj?.author || App.state.nickname;
    const snippet = detailObj?.text
      ? `"${String(detailObj.text).slice(0, 32)}${String(detailObj.text).length > 32 ? '…' : ''}"`
      : detailObj?.type === 'sticker' && detailObj?.emoji
        ? `สติกเกอร์ ${detailObj.emoji}`
        : detailObj?.type === 'chaos'
          ? (detailObj.chaosType === 'egg' ? '🥚 ปาไข่' : '🎨 สาดสี')
          : detailObj?.type === 'stroke'
            ? 'เส้นวาด'
            : '';

    const deleteOrUndoActions = new Set([
      'UNDO_ADD',
      'REDO_DELETE',
      'DELETE_ITEM',
      'ERASE_ITEM',
      'CUT_ITEM',
      'REMOTE_DELETE',
    ]);
    const label = deleteOrUndoActions.has(actionType)
      ? meta.label
      : detailObj?.lastAction || meta.label;

    App.state.activityFeed.unshift({
      icon: meta.icon,
      actor,
      label,
      snippet,
      time: formatTime(Date.now()),
    });
    if (App.state.activityFeed.length > 60) {
      App.state.activityFeed.length = 60;
    }

    const modal = document.getElementById('activity-modal');
    if (modal && modal.style.display === 'flex') {
      renderActivityModal();
    }
  }

  function renderActivityModal() {
    const list = document.getElementById('activity-list');
    if (!list) return;

    const feed = App.state.activityFeed;
    if (!feed.length) {
      list.innerHTML = '<div class="py-8 text-center text-xs text-zinc-400">ยังไม่มีกิจกรรมในห้องนี้ ลองแปะโน้ตหรือวาดรูปดูสิ!</div>';
      return;
    }

    list.innerHTML = feed
      .map(
        (entry) => `
      <div class="flex items-start justify-between gap-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/70 px-3 py-2.5 text-xs">
        <div class="flex items-start gap-2.5 min-w-0">
          <span class="text-base leading-none mt-0.5">${entry.icon}</span>
          <div class="min-w-0">
            <div class="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              ${escapeHtml(entry.actor)} <span class="font-normal text-zinc-500 dark:text-zinc-400">${escapeHtml(entry.label)}</span>
            </div>
            ${entry.snippet ? `<div class="text-[11px] text-indigo-600 dark:text-indigo-400 truncate mt-0.5">${escapeHtml(entry.snippet)}</div>` : ''}
          </div>
        </div>
        <span class="shrink-0 text-[10px] font-mono-code text-zinc-400">${escapeHtml(entry.time)}</span>
      </div>`
      )
      .join('');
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

    recordActivity(actionType, detailObj, s.nickname);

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
    recordActivity,
    renderActivityModal,
    refreshDbView,
    updateConnectionBadge,
    toggleDrawer,
    switchTab,
    clearLogs,
  };
})();
