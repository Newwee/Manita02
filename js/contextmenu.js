/**
 * contextmenu.js — เมนูคลิกขวา (ดูว่าใครทำอะไร, เปลี่ยนสี, คัดลอก/วาง, เครื่องมือ, ประวัติห้อง)
 */
window.App = window.App || {};

App.contextMenu = (function () {
  function getEl() {
    return document.getElementById('context-menu');
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function formatTime(ts) {
    if (!ts) return '-';
    return new Date(ts).toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function hide() {
    const el = getEl();
    if (!el) return;
    el.classList.add('hidden');
    el.innerHTML = '';
  }

  function positionMenu(el, clientX, clientY) {
    el.classList.remove('hidden');
    const pad = 10;
    const rect = el.getBoundingClientRect();
    let left = clientX;
    let top = clientY;

    if (left + rect.width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - rect.width - pad);
    }
    if (top + rect.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - rect.height - pad);
    }
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }

  function makeBtn({ icon, label, shortcut = '', danger = false, disabled = false, onClick }) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.disabled = disabled;
    btn.className = `w-full flex items-center justify-between gap-4 rounded-xl px-2.5 py-1.5 text-left text-xs transition ${
      disabled
        ? 'opacity-40 cursor-not-allowed'
        : danger
          ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 font-semibold'
          : 'text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
    }`;
    btn.innerHTML = `
      <span class="flex items-center gap-2 font-medium">
        <span>${icon}</span>
        <span>${escapeHtml(label)}</span>
      </span>
      ${shortcut ? `<span class="text-[10px] font-mono-code text-zinc-400">${escapeHtml(shortcut)}</span>` : ''}
    `;
    if (!disabled && onClick) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        hide();
        onClick();
      });
    }
    return btn;
  }

  function makeDivider() {
    const div = document.createElement('div');
    div.className = 'my-1 h-[1px] bg-zinc-200/80 dark:bg-zinc-800';
    return div;
  }

  function renderItemMenu(el, item) {
    const locked = App.state.isLocked;
    const typeLabel = item.type === 'note' ? '📝 โพสต์อิท' : '✏️ เส้นวาด';
    const creator = escapeHtml(item.author || 'ผู้มาเยือน');
    const editor = escapeHtml(item.updatedBy || item.author || 'ผู้มาเยือน');
    const lastAction = escapeHtml(item.lastAction || (item.type === 'note' ? 'แปะโน้ต' : 'วาดเส้น'));

    // ส่วนหัวแสดงข้อมูล "ใครทำอะไร"
    const infoCard = document.createElement('div');
    infoCard.className = 'rounded-xl bg-zinc-100/80 dark:bg-zinc-800/70 p-2.5 mb-1.5 space-y-1 text-[11px]';
    infoCard.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="font-bold text-indigo-600 dark:text-indigo-400">${typeLabel}</span>
        <span class="font-mono-code text-[10px] text-zinc-400">(${Math.round(item.x || 0)}, ${Math.round(item.y || 0)})</span>
      </div>
      <div class="text-zinc-700 dark:text-zinc-300">
        <span class="text-zinc-400">สร้างโดย:</span> <strong>${creator}</strong>
        <span class="text-zinc-400 font-mono-code text-[10px]">${formatTime(item.createdAt)}</span>
      </div>
      <div class="text-zinc-700 dark:text-zinc-300">
        <span class="text-zinc-400">ล่าสุด:</span> <strong>${editor}</strong> · ${lastAction}
        <span class="text-zinc-400 font-mono-code text-[10px]">${formatTime(item.updatedAt)}</span>
      </div>
    `;
    el.appendChild(infoCard);

    // แถบเปลี่ยนสีด่วน
    const colorRow = document.createElement('div');
    colorRow.className = 'flex items-center justify-between px-2.5 py-1.5';
    colorRow.innerHTML = `<span class="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">🎨 เปลี่ยนสี</span>`;
    const dotsWrap = document.createElement('div');
    dotsWrap.className = 'flex items-center gap-1.5';
    App.CONFIG.COLORS.forEach((c) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.title = `สี${c.label}`;
      dot.disabled = locked;
      const isCurrent = item.type === 'note' ? item.bgColor === c.note : item.strokeColor === c.stroke;
      dot.className = `h-4 w-4 rounded-full ${c.dotClass} transition ${
        isCurrent ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-zinc-900 scale-110' : 'hover:scale-110'
      }`;
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        hide();
        App.canvas.changeItemColor(item.id, c);
      });
      dotsWrap.appendChild(dot);
    });
    colorRow.appendChild(dotsWrap);
    el.appendChild(colorRow);
    el.appendChild(makeDivider());

    if (item.type === 'note') {
      el.appendChild(
        makeBtn({
          icon: '✏️',
          label: 'แก้ไขข้อความ',
          shortcut: 'DblClick',
          disabled: locked,
          onClick: () => App.canvas.openEditNoteModal(item.id),
        })
      );
    }

    el.appendChild(
      makeBtn({
        icon: '📋',
        label: 'คัดลอก',
        shortcut: 'Ctrl+C',
        onClick: () => App.canvas.copyItem(item.id),
      })
    );
    el.appendChild(
      makeBtn({
        icon: '✂️',
        label: 'ตัด',
        shortcut: 'Ctrl+X',
        disabled: locked,
        onClick: () => App.canvas.cutItem(item.id),
      })
    );
    el.appendChild(
      makeBtn({
        icon: '📑',
        label: 'ทำซ้ำ',
        shortcut: 'Ctrl+D',
        disabled: locked,
        onClick: () => App.canvas.duplicateItem(item.id),
      })
    );

    el.appendChild(makeDivider());
    el.appendChild(
      makeBtn({
        icon: '⬆️',
        label: 'นำมาไว้ด้านหน้า',
        onClick: () => App.canvas.bringToFront(item.id),
      })
    );
    el.appendChild(
      makeBtn({
        icon: '⬇️',
        label: 'ส่งไปด้านหลัง',
        onClick: () => App.canvas.sendToBack(item.id),
      })
    );

    el.appendChild(makeDivider());
    el.appendChild(
      makeBtn({
        icon: '🗑️',
        label: 'ลบรายการนี้',
        shortcut: 'Del',
        danger: true,
        disabled: locked,
        onClick: () => App.canvas.deleteById(item.id),
      })
    );
  }

  function renderCanvasMenu(el, worldPos) {
    const locked = App.state.isLocked;
    const onlineCount = Math.max(1, Object.keys(App.state.onlineUsers).length);

    // ส่วนหัวสถานะกระดาน
    const header = document.createElement('div');
    header.className = 'rounded-xl bg-zinc-100/80 dark:bg-zinc-800/70 px-2.5 py-2 mb-1.5 text-[11px] space-y-0.5';
    header.innerHTML = `
      <div class="flex items-center justify-between font-bold text-zinc-800 dark:text-zinc-100">
        <span class="truncate max-w-[155px]">${escapeHtml(App.state.roomTitle)}</span>
        <span class="font-mono-code text-[10px] text-indigo-500">${App.canvas.getZoomPercent()}%</span>
      </div>
      <div class="text-zinc-500 dark:text-zinc-400">
        วัตถุ ${App.state.items.length} ชิ้น · ออนไลน์ ${onlineCount} คน
      </div>
    `;
    el.appendChild(header);

    // แถบสลับเครื่องมือด่วน
    const toolRow = document.createElement('div');
    toolRow.className = 'grid grid-cols-3 gap-1 px-1 py-1';
    [
      { id: 'select', icon: '👆', label: 'จับ' },
      { id: 'draw', icon: '✏️', label: 'วาด' },
      { id: 'note', icon: '📝', label: 'โน้ต' },
    ].forEach((t) => {
      const active = App.state.tool === t.id;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `rounded-lg py-1.5 text-[11px] font-semibold transition ${
        active
          ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
          : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700'
      }`;
      b.textContent = `${t.icon} ${t.label}`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        hide();
        App.ui.setTool(t.id);
      });
      toolRow.appendChild(b);
    });
    el.appendChild(toolRow);
    el.appendChild(makeDivider());

    el.appendChild(
      makeBtn({
        icon: '📝',
        label: 'แปะโน้ตตรงนี้',
        disabled: locked,
        onClick: () => {
          App.ui.openTextModal({
            title: '📝 แปะโน้ตตรงนี้',
            placeholder: 'พิมพ์ข้อความที่อยากแปะ...',
            initialValue: '',
            confirmText: 'แปะโน้ต',
            onConfirm: (txt) => {
              const x = worldPos ? Math.round(worldPos.x - 85) : undefined;
              const y = worldPos ? Math.round(worldPos.y - 75) : undefined;
              App.canvas.addStickyNote(txt, x, y);
            },
          });
        },
      })
    );

    el.appendChild(
      makeBtn({
        icon: '📋',
        label: 'วางที่นี่',
        shortcut: 'Ctrl+V',
        disabled: locked || !App.state.clipboard,
        onClick: () => App.canvas.pasteItem(worldPos),
      })
    );

    el.appendChild(makeDivider());
    el.appendChild(
      makeBtn({
        icon: '↩️',
        label: 'เลิกทำ',
        shortcut: 'Ctrl+Z',
        disabled: !App.history.canUndo(),
        onClick: () => App.history.undo(),
      })
    );
    el.appendChild(
      makeBtn({
        icon: '↪️',
        label: 'ทำซ้ำ',
        shortcut: 'Ctrl+Y',
        disabled: !App.history.canRedo(),
        onClick: () => App.history.redo(),
      })
    );

    el.appendChild(makeDivider());
    el.appendChild(
      makeBtn({
        icon: '🤣',
        label: 'สุ่มมีมตรงนี้',
        disabled: locked,
        onClick: () => App.canvas.dropRandomSticker(worldPos),
      })
    );
    el.appendChild(
      makeBtn({
        icon: '💣',
        label: 'ป่วนตรงนี้!',
        disabled: locked,
        onClick: () => App.canvas.triggerChaosBomb(worldPos),
      })
    );

    el.appendChild(makeDivider());
    el.appendChild(
      makeBtn({
        icon: '🔍',
        label: 'รีเซ็ตมุมมอง (100%)',
        onClick: () => App.canvas.resetViewport(),
      })
    );
    el.appendChild(
      makeBtn({
        icon: '📜',
        label: 'ดูว่าใครทำอะไรล่าสุด',
        onClick: () => App.ui.openActivityModal(),
      })
    );
  }

  function open({ clientX, clientY, worldPos, itemId }) {
    const el = getEl();
    if (!el) return;
    el.innerHTML = '';

    const item = itemId ? App.canvas.getItemById(itemId) : null;
    if (item) {
      renderItemMenu(el, item);
    } else {
      renderCanvasMenu(el, worldPos);
    }

    positionMenu(el, clientX, clientY);
  }

  return {
    open,
    hide,
  };
})();
