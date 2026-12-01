/**
 * ui.js — จัดการหน้าต่าง Modal, แถบเครื่องมือ, Subpanel (วาด/ยางลบ/สติกเกอร์/โน้ต/ป่วน), ธีม และ Toast
 */
window.App = window.App || {};

App.ui = (function () {
  let editingNoteId = null;
  let editingNoteColor = '#fef08a';

  function showToast(iconOrMsg, maybeMsg) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const hasIcon = maybeMsg !== undefined;
    const icon = hasIcon ? iconOrMsg : '💬';
    const message = hasIcon ? maybeMsg : iconOrMsg;

    const toast = document.createElement('div');
    toast.className =
      'animate-pop flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-zinc-900/95 dark:bg-white/95 text-white dark:text-zinc-900 text-xs sm:text-sm font-semibold shadow-xl border border-zinc-700/50 dark:border-zinc-200 pointer-events-auto';
    toast.innerHTML = `<span class="text-base leading-none">${icon}</span><span></span>`;
    toast.querySelector('span:last-child').textContent = message;

    container.appendChild(toast);
    while (container.children.length > 3) {
      container.firstElementChild.remove();
    }

    setTimeout(() => {
      toast.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-8px)';
      setTimeout(() => toast.remove(), 260);
    }, 2400);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden');
    el.classList.add('flex');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('hidden');
    el.classList.remove('flex');
  }

  function updateRoomHeader() {
    const s = App.state;
    const titleEl = document.getElementById('room-title-display');
    const iconEl = document.getElementById('room-type-icon');
    const dotEl = document.getElementById('room-status-dot');
    const slugEl = document.getElementById('room-slug-pill');

    if (titleEl) titleEl.textContent = s.roomTitle;
    if (iconEl) iconEl.textContent = s.isPublicRoom ? '🌐' : '🔗';
    if (dotEl) {
      dotEl.className = s.isPublicRoom
        ? 'w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0'
        : 'w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse shrink-0';
    }
    if (slugEl) slugEl.textContent = `?room=${s.roomSlug}`;
  }

  // ==================== NICKNAME MODAL ====================
  function openNicknameModal() {
    const input = document.getElementById('nickname-input');
    if (input) {
      input.value = App.state.nickname;
      openModal('nickname-modal');
      setTimeout(() => {
        input.focus();
        input.select();
      }, 40);
    }
  }

  function saveGuestNickname(e) {
    if (e) e.preventDefault();
    const input = document.getElementById('nickname-input');
    const val = input?.value.trim();
    if (val) {
      App.state.nickname = val;
      localStorage.setItem('chaos_nickname', val);
      const disp = document.getElementById('guest-name-display');
      if (disp) disp.textContent = val;
      App.backend.updateNicknamePresence();
      showToast('✨', `เปลี่ยนชื่อเล่นเป็น "${val}" แล้ว`);
    }
    closeModal('nickname-modal');
  }

  // ==================== RGB COLOR WHEEL TRIGGER ====================
  function makeRgbWheelBtn({ getHex, onPick, title = 'เลือกสี RGB แบบวงกลม' }) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = title;
    btn.className = 'relative w-7 h-7 rounded-full shrink-0 border-2 border-white dark:border-zinc-700 shadow-sm hover:scale-110 transition-transform flex items-center justify-center';
    btn.style.background = 'conic-gradient(#ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)';

    const innerDot = document.createElement('span');
    innerDot.className = 'w-3 h-3 rounded-full border border-white shadow-sm pointer-events-none';
    innerDot.style.background = getHex();
    btn.appendChild(innerDot);

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      App.colorWheel.open({
        initialHex: getHex(),
        anchorEl: btn,
        onChange: (hex) => {
          innerDot.style.background = hex;
          onPick(hex);
        },
      });
    });
    return btn;
  }

  // ==================== NOTE EDITOR MODAL ====================
  function renderNoteEditorColors() {
    const wrap = document.getElementById('note-editor-colors');
    if (!wrap) return;
    wrap.innerHTML = '';

    App.CONFIG.NOTE_COLORS.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = `สี${c.label}`;
      btn.className = `w-6 h-6 rounded-full border-2 transition-transform ${
        editingNoteColor.toLowerCase() === c.note.toLowerCase()
          ? 'scale-125 border-indigo-500'
          : 'border-zinc-300 dark:border-zinc-600'
      }`;
      btn.style.background = c.note;
      btn.addEventListener('click', () => {
        editingNoteColor = c.note;
        renderNoteEditorColors();
      });
      wrap.appendChild(btn);
    });

    wrap.appendChild(
      makeRgbWheelBtn({
        getHex: () => editingNoteColor,
        onPick: (hex) => {
          editingNoteColor = hex;
        },
      })
    );
  }

  function updateNoteEditorPinBtn(item) {
    const btn = document.getElementById('note-editor-pin-btn');
    if (!btn) return;
    if (!App.state.isVip) {
      btn.textContent = '🔒 อัปเกรด VIP';
    } else {
      btn.textContent = item?.locked ? '📌 ปักหมุดอยู่' : 'ปลดหมุดอยู่';
    }
  }

  function openNoteEditor(itemId) {
    const item = App.canvas.getItemById(itemId);
    if (!item || item.type !== 'note') return;

    editingNoteId = item.id;
    editingNoteColor = item.bgColor || '#fef08a';

    const textarea = document.getElementById('note-editor-textarea');
    if (textarea) textarea.value = item.text || '';

    renderNoteEditorColors();
    updateNoteEditorPinBtn(item);
    openModal('note-editor-modal');
    setTimeout(() => {
      textarea?.focus();
      textarea?.select();
    }, 40);
  }

  function closeNoteEditor() {
    closeModal('note-editor-modal');
    editingNoteId = null;
  }

  function saveNoteEditor() {
    if (!editingNoteId) return;
    const textarea = document.getElementById('note-editor-textarea');
    const newText = textarea?.value.trim() || '...';
    App.canvas.updateNote(editingNoteId, { text: newText, bgColor: editingNoteColor });
    closeNoteEditor();
  }

  function deleteEditingNote() {
    if (!editingNoteId) return;
    const id = editingNoteId;
    closeNoteEditor();
    App.canvas.deleteById(id);
  }

  function toggleEditingNotePin() {
    if (!editingNoteId) return;
    const ok = App.canvas.toggleNotePin(editingNoteId);
    if (ok) {
      updateNoteEditorPinBtn(App.canvas.getItemById(editingNoteId));
    }
  }

  // ==================== DOCK & SUBPANEL ====================
  function bumpAdaptiveTool(toolName) {
    App.state.toolUsage[toolName] = (App.state.toolUsage[toolName] || 1) + 1;
  }

  function updateDockUI() {
    const maxUsage = Math.max(...Object.values(App.state.toolUsage), 1);
    document.querySelectorAll('.dock-btn').forEach((btn) => {
      const t = btn.getAttribute('data-tool');
      const isActive = t === App.state.tool;
      const usageRatio = (App.state.toolUsage[t] || 1) / maxUsage;

      if (isActive) {
        btn.className =
          'dock-btn flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow-md transition-colors duration-150 shrink-0';
        btn.style.transform = 'scale(1.04)';
      } else {
        btn.className =
          'dock-btn flex items-center gap-1 px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-xl text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors duration-150 shrink-0';
        const adaptiveScale = 0.97 + usageRatio * 0.04;
        btn.style.transform = `scale(${adaptiveScale.toFixed(2)})`;
      }
    });
  }

  function setTool(toolName) {
    App.colorWheel?.close();
    App.state.tool = toolName;
    bumpAdaptiveTool(toolName);
    App.canvas.refreshToolInteractivity();
    updateDockUI();
    renderSubpanel();
  }

  function renderSubpanel() {
    const panel = document.getElementById('tool-subpanel');
    const content = document.getElementById('tool-subpanel-content');
    if (!panel || !content) return;

    content.innerHTML = '';
    const tool = App.state.tool;

    const addDivider = () => {
      const d = document.createElement('div');
      d.className = 'h-5 w-[1px] bg-zinc-200 dark:bg-zinc-700 mx-0.5 shrink-0';
      content.appendChild(d);
    };

    if (tool === 'draw') {
      const drawDotBtns = [];
      const syncDrawDots = () => {
        drawDotBtns.forEach(({ c, b }) => {
          const active = App.state.drawColor.toLowerCase() === c.toLowerCase();
          b.className = `w-6 h-6 rounded-full shrink-0 border-2 transition-transform ${
            active ? 'scale-125 border-indigo-500 ring-2 ring-indigo-300' : 'border-zinc-300 dark:border-zinc-600'
          }`;
        });
      };

      content.appendChild(
        makeRgbWheelBtn({
          getHex: () => App.state.drawColor,
          title: 'เลือกสีปากกา RGB แบบวงกลม',
          onPick: (hex) => {
            App.state.drawColor = hex;
            syncDrawDots();
          },
        })
      );

      App.CONFIG.DRAW_COLORS.forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.background = c;
        b.addEventListener('click', () => {
          App.state.drawColor = c;
          renderSubpanel();
        });
        drawDotBtns.push({ c, b });
        content.appendChild(b);
      });
      syncDrawDots();

      addDivider();

      App.CONFIG.DRAW_SIZES.forEach((s) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.title = `ขนาดเส้น ${s}px`;
        b.className = `w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
          App.state.drawSize === s
            ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600'
            : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
        }`;
        b.innerHTML = `<span class="rounded-full bg-current" style="width:${Math.min(s + 3, 16)}px; height:${Math.min(s + 3, 16)}px;"></span>`;
        b.addEventListener('click', () => {
          App.state.drawSize = s;
          renderSubpanel();
        });
        content.appendChild(b);
      });

      addDivider();

      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'px-2.5 py-1 rounded-lg text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0';
      undoBtn.textContent = '↩️ ย้อนกลับ';
      undoBtn.addEventListener('click', () => App.history.undo());
      content.appendChild(undoBtn);
    } else if (tool === 'eraser') {
      [
        { id: 'brush', label: '⭕ ลบตามวง' },
        { id: 'object', label: '🗑️ ลบทั้งชิ้น' },
      ].forEach((m) => {
        const b = document.createElement('button');
        b.type = 'button';
        const active = App.state.eraserMode === m.id;
        b.className = `px-2.5 py-1.5 rounded-xl text-xs font-bold shrink-0 transition ${
          active
            ? 'bg-rose-600 text-white shadow-sm'
            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
        }`;
        b.textContent = m.label;
        b.addEventListener('click', () => {
          App.state.eraserMode = m.id;
          App.canvas.refreshToolInteractivity();
          renderSubpanel();
        });
        content.appendChild(b);
      });

      if (App.state.eraserMode === 'brush') {
        addDivider();
        App.CONFIG.ERASER_SIZES.forEach((sz, idx) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.title = `ขนาดวงยางลบ ${sz}px`;
          const dotSize = 8 + idx * 4;
          b.className = `w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
            App.state.eraserSize === sz
              ? 'bg-rose-100 dark:bg-rose-950 text-rose-600'
              : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
          }`;
          b.innerHTML = `<span class="rounded-full border-2 border-current" style="width:${dotSize}px; height:${dotSize}px;"></span>`;
          b.addEventListener('click', () => {
            App.state.eraserSize = sz;
            renderSubpanel();
          });
          content.appendChild(b);
        });
      }

      addDivider();

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-bold bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400 hover:bg-rose-100 shrink-0';
      clearBtn.textContent = '🧹 ล้างกระดาน';
      clearBtn.addEventListener('click', clearCurrentBoard);
      content.appendChild(clearBtn);
    } else if (tool === 'note') {
      const label = document.createElement('span');
      label.className = 'text-xs font-semibold text-zinc-500 px-1 shrink-0';
      label.textContent = 'สีโน้ต:';
      content.appendChild(label);

      const noteDotBtns = [];
      const syncNoteDots = () => {
        noteDotBtns.forEach(({ c, b }) => {
          const active = App.state.noteColor.toLowerCase() === c.note.toLowerCase();
          b.className = `w-7 h-7 rounded-xl shrink-0 border-2 transition-transform ${
            active ? 'scale-110 border-indigo-500 shadow-sm' : 'border-zinc-300/80 dark:border-zinc-700'
          }`;
        });
      };

      content.appendChild(
        makeRgbWheelBtn({
          getHex: () => App.state.noteColor,
          title: 'เลือกสีโน้ต RGB แบบวงกลม',
          onPick: (hex) => {
            App.state.noteColor = hex;
            syncNoteDots();
          },
        })
      );

      App.CONFIG.NOTE_COLORS.forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.title = `สี${c.label}`;
        b.style.background = c.note;
        b.addEventListener('click', () => {
          App.state.noteColor = c.note;
          renderSubpanel();
        });
        noteDotBtns.push({ c, b });
        content.appendChild(b);
      });
      syncNoteDots();
    } else if (tool === 'sticker') {
      App.CONFIG.MEME_STICKERS.forEach((emoji) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `w-8 h-8 rounded-xl text-lg flex items-center justify-center shrink-0 transition-transform ${
          App.state.selectedSticker === emoji
            ? 'bg-indigo-100 dark:bg-indigo-950 scale-110 ring-2 ring-indigo-500'
            : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
        }`;
        b.textContent = emoji;
        b.title = 'เลือกสติกเกอร์ แล้วจิ้มวางบนกระดาน';
        b.addEventListener('click', () => {
          App.state.selectedSticker = emoji;
          renderSubpanel();
        });
        content.appendChild(b);
      });

      addDivider();

      const randBtn = document.createElement('button');
      randBtn.type = 'button';
      randBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300 hover:bg-indigo-100 shrink-0';
      randBtn.textContent = '🎲 สุ่มแปะเลย';
      randBtn.addEventListener('click', () => App.canvas.dropRandomSticker());
      content.appendChild(randBtn);
    } else if (tool === 'chaos') {
      App.CONFIG.CHAOS_MODES.forEach((it) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all ${
          App.state.selectedChaos === it.id
            ? 'bg-orange-500 text-white shadow-sm'
            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
        }`;
        b.textContent = it.label;
        b.addEventListener('click', () => {
          App.state.selectedChaos = it.id;
          renderSubpanel();
        });
        content.appendChild(b);
      });

      addDivider();

      const fireBtn = document.createElement('button');
      fireBtn.type = 'button';
      fireBtn.className = 'px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 shrink-0';
      fireBtn.textContent = '💥 ปล่อยกลางจอ';
      fireBtn.addEventListener('click', () => App.canvas.triggerChaos(undefined, undefined, App.state.selectedChaos));
      content.appendChild(fireBtn);
    } else if (tool === 'select' && App.state.selectedItemId) {
      const item = App.canvas.getItemById(App.state.selectedItemId);
      if (item) {
        if (item.type === 'note') {
          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300 shrink-0';
          editBtn.textContent = '✏️ แก้ไข';
          editBtn.addEventListener('click', () => openNoteEditor(item.id));
          content.appendChild(editBtn);

          const pinBtn = document.createElement('button');
          pinBtn.type = 'button';
          pinBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300 shrink-0';
          pinBtn.textContent = item.locked ? '🔓 ปลดหมุด' : '📌 ปักหมุด';
          pinBtn.addEventListener('click', () => App.canvas.toggleNotePin(item.id));
          content.appendChild(pinBtn);
        }

        const dupBtn = document.createElement('button');
        dupBtn.type = 'button';
        dupBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 shrink-0';
        dupBtn.textContent = '📋 ทำซ้ำ';
        dupBtn.addEventListener('click', () => App.canvas.duplicateItem(item.id));
        content.appendChild(dupBtn);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-bold bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400 shrink-0';
        delBtn.textContent = '🗑️ ลบ';
        delBtn.addEventListener('click', () => App.canvas.deleteSelected());
        content.appendChild(delBtn);
      }
    }

    if (content.children.length > 0) {
      panel.classList.remove('hidden');
    } else {
      panel.classList.add('hidden');
    }
  }

  function updateDeleteBtn(visible) {
    const btn = document.getElementById('delete-selected-btn');
    if (!btn) return;
    btn.classList.toggle('text-rose-600', visible);
    btn.classList.toggle('bg-rose-50', visible);
    btn.classList.toggle('dark:bg-rose-950/50', visible);
  }

  function applyLockState() {
    const banner = document.getElementById('locked-banner');
    const quickInput = document.getElementById('quick-type-input');
    const quickBtn = document.getElementById('quick-submit-btn');

    if (banner) banner.classList.toggle('hidden', !App.state.isLocked);
    if (quickInput) {
      quickInput.disabled = App.state.isLocked;
      quickInput.placeholder = App.state.isLocked
        ? '🔒 ห้องนี้หมดเวลา 24 ชม. แล้ว (อ่านอย่างเดียว)'
        : 'พิมพ์ข้อความแล้วกด Enter เพื่อแปะขึ้นกระดานทันที...';
    }
    if (quickBtn) {
      quickBtn.disabled = App.state.isLocked;
      quickBtn.classList.toggle('opacity-50', App.state.isLocked);
    }
    App.canvas.refreshToolInteractivity();
    App.history?.updateButtons();
  }

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }

  function toggleTheme() {
    App.state.theme = App.state.theme === 'light' ? 'dark' : 'light';
    localStorage.setItem('chaos_theme', App.state.theme);
    applyTheme(App.state.theme);
    showToast(App.state.theme === 'dark' ? '🌙' : '☀️', App.state.theme === 'dark' ? 'เปิดโหมดมืดแล้ว' : 'เปิดโหมดสว่างแล้ว');
  }

  // ==================== ROOM SWITCHER MODAL ====================
  async function switchRoom(slug, title) {
    const cleanSlug = slug.trim();
    if (!cleanSlug) return;
    try {
      const nextUrl = cleanSlug === App.CONFIG.PUBLIC_ROOM_SLUG
        ? window.location.pathname
        : `${window.location.pathname}?room=${encodeURIComponent(cleanSlug)}`;
      window.history.replaceState({}, '', nextUrl);
    } catch (e) {}
    closeModal('room-switcher-modal');
    await App.backend.joinRoom(cleanSlug, title);
    showToast(
      App.state.isPublicRoom ? '🌐' : '🔗',
      `เข้าสู่ "${App.state.roomTitle}" เรียบร้อย!`
    );
  }

  function randomizeRoomName() {
    const names = App.CONFIG.RANDOM_ROOM_NAMES;
    const pick = names[Math.floor(Math.random() * names.length)];
    const input = document.getElementById('new-room-input');
    if (input) input.value = pick;
  }

  function createPrivateLinkRoom() {
    const input = document.getElementById('new-room-input');
    const val = input?.value.trim();
    const randomSlug = Math.random().toString(36).substring(2, 8).toUpperCase();
    const roomName = val || `ห้องเพื่อน #${randomSlug}`;
    if (input) input.value = '';
    switchRoom(randomSlug, roomName);
  }

  function joinRoomByCode(e) {
    e.preventDefault();
    const input = document.getElementById('room-code-input');
    const code = input?.value.trim();
    if (!code) return;
    input.value = '';
    switchRoom(code, `ห้องเพื่อน #${code}`);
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
    App.audio.playPop();
    App.inspector.logEvent('SHARE_LINK', { url: shareUrl });
    showToast('🔗', 'คัดลอกลิงก์แล้ว! ส่งให้เพื่อนกดเข้าพิมพ์ได้เลย ไม่ต้องใส่รหัส');
  }

  // ==================== VIP SHOP MODAL ====================
  function openShopModal() {
    const btn = document.getElementById('vip-activate-btn');
    if (btn) {
      btn.textContent = App.state.isVip ? '✅ ห้องนี้เป็น VIP ถาวรแล้ว' : 'ปลดล็อกห้อง VIP ถาวรทันที';
    }
    openModal('shop-modal');
  }

  async function activateVip() {
    if (App.state.isVip) {
      closeModal('shop-modal');
      showToast('👑', 'ห้องนี้เป็น VIP ถาวรอยู่แล้ว!');
      return;
    }
    const ok = await App.backend.upgradeVip();
    if (!ok) return;
    App.audio.playSuccess();
    closeModal('shop-modal');
    showToast('👑', 'อัปเกรดห้อง VIP ถาวรสำเร็จ! ตอนนี้ปักหมุดโน้ตห้ามลบได้แล้ว');
  }

  async function clearCurrentBoard() {
    if (App.state.isLocked) {
      showToast('🔒', 'ห้องหมดเวลาแล้ว');
      return;
    }
    const backup = JSON.parse(JSON.stringify(App.state.items || []));
    await App.backend.clearRoom();
    App.canvas.loadItems([]);
    if (backup.length) {
      App.history?.push({ type: 'delete', before: backup, after: null, label: 'ล้างกระดาน' });
    }
    closeModal('room-switcher-modal');
    showToast('🧹', 'ล้างกระดานห้องนี้เรียบร้อยแล้ว');
  }

  function handleQuickTrash() {
    if (App.state.selectedItemId) {
      App.canvas.deleteSelected();
    } else {
      clearCurrentBoard();
    }
  }

  function openActivityModal() {
    App.inspector.renderActivityModal();
    openModal('activity-modal');
  }

  function handleQuickPost(e) {
    e.preventDefault();
    if (App.state.isLocked) {
      showToast('🔒', 'ห้องหมดเวลาแล้ว');
      return;
    }
    const input = document.getElementById('quick-type-input');
    const val = input?.value.trim();
    if (!val) return;
    const item = App.canvas.addStickyNote(val);
    input.value = '';
    input.blur();
    setTool('select');
    if (item) App.canvas.setSelectedItem(item.id);
    showToast('💬', 'แปะข้อความของคุณลงบนกระดานแล้ว!');
  }

  function init() {
    updateRoomHeader();
    const nickDisp = document.getElementById('guest-name-display');
    if (nickDisp) nickDisp.textContent = App.state.nickname;
    applyTheme(App.state.theme);
    updateDockUI();
    renderSubpanel();
  }

  return {
    init,
    showToast,
    openModal,
    closeModal,
    updateRoomHeader,
    openNicknameModal,
    saveGuestNickname,
    openNoteEditor,
    closeNoteEditor,
    saveNoteEditor,
    deleteEditingNote,
    toggleEditingNotePin,
    bumpAdaptiveTool,
    updateDockUI,
    setTool,
    renderSubpanel,
    updateDeleteBtn,
    applyLockState,
    toggleTheme,
    switchRoom,
    randomizeRoomName,
    createPrivateLinkRoom,
    joinRoomByCode,
    copyShareLink,
    openShopModal,
    activateVip,
    clearCurrentBoard,
    handleQuickTrash,
    openActivityModal,
    handleQuickPost,
  };
})();
