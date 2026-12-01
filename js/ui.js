/**
 * ui.js — จัดการหน้าต่าง Modal, แถบเครื่องมือ, Subpanel (วาด/ยางลบ/สติกเกอร์/โน้ต/ป่วน), ธีม และ Toast
 */
window.App = window.App || {};

App.ui = (function () {
  let editingNoteId = null;
  let editingNoteColor = '#fef08a';
  let selectedDurationId = '24h';
  let exportPayload = null;
  let exportObjectUrl = null;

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
    const backPublicBtn = document.getElementById('back-public-btn');

    if (titleEl) titleEl.textContent = s.roomTitle;
    if (iconEl) iconEl.textContent = s.isPublicRoom ? '🌐' : (s.hasPassword ? '🔒' : '🔗');
    if (dotEl) {
      dotEl.className = s.isPublicRoom
        ? 'w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0'
        : 'w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse shrink-0';
    }
    if (slugEl) slugEl.textContent = `?room=${s.roomSlug}`;
    if (backPublicBtn) {
      backPublicBtn.classList.toggle('hidden', s.isPublicRoom);
      backPublicBtn.classList.toggle('flex', !s.isPublicRoom);
    }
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
    btn.textContent = item?.locked ? '📌 ปักหมุดอยู่' : 'ปลดหมุดอยู่';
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
    if (toolName !== 'draw' && toolName !== 'eraser') {
      closeLayersPanel();
    }
    App.state.tool = toolName;
    bumpAdaptiveTool(toolName);
    App.canvas.refreshToolInteractivity();
    updateDockUI();
    renderSubpanel();
  }

  // ==================== LAYERS PANEL ====================
  function closeLayersPanel() {
    const pop = document.getElementById('layers-popover');
    if (pop) pop.classList.add('hidden');
  }

  function toggleLayersPanel(anchorEl) {
    const pop = document.getElementById('layers-popover');
    if (!pop) return;
    const isHidden = pop.classList.contains('hidden');
    if (!isHidden) {
      closeLayersPanel();
      return;
    }
    renderLayersPanel();
    pop.classList.remove('hidden');

    if (anchorEl) {
      const rect = anchorEl.getBoundingClientRect();
      const popRect = pop.getBoundingClientRect();
      let left = rect.left + rect.width / 2 - popRect.width / 2;
      let top = rect.top - popRect.height - 10;
      left = Math.max(10, Math.min(window.innerWidth - popRect.width - 10, left));
      if (top < 10) top = rect.bottom + 10;
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
    }
  }

  function renderLayersPanel() {
    const list = document.getElementById('layers-list');
    if (!list) return;
    list.innerHTML = '';

    const layers = App.state.drawLayers;
    // แสดง Layer บนสุดอยู่ด้านบน
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      const isActive = l.id === App.state.activeDrawLayerId;
      const strokeCount = App.state.items.filter(
        (it) => it.type === 'stroke' && (it.layerId || 'layer_1') === l.id
      ).length;

      const row = document.createElement('div');
      row.className = `rounded-2xl border p-2 transition space-y-1.5 ${
        isActive
          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
          : 'border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/60'
      }`;

      const top = document.createElement('div');
      top.className = 'flex items-center justify-between gap-1.5';

      const leftPart = document.createElement('div');
      leftPart.className = 'flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer';
      leftPart.addEventListener('click', () => App.canvas.selectDrawLayer(l.id));

      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.title = l.visible === false ? 'แสดง Layer' : 'ซ่อน Layer';
      eyeBtn.className = `px-1.5 py-0.5 rounded-lg text-xs ${
        l.visible === false ? 'opacity-40' : 'hover:bg-zinc-200/70 dark:hover:bg-zinc-700'
      }`;
      eyeBtn.textContent = l.visible === false ? '🙈' : '👁️';
      eyeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        App.canvas.toggleLayerVisibility(l.id);
      });

      const nameEl = document.createElement('span');
      nameEl.className = 'text-xs font-bold truncate';
      nameEl.textContent = l.name;

      const countEl = document.createElement('span');
      countEl.className = 'text-[10px] font-mono text-zinc-400 shrink-0';
      countEl.textContent = `(${strokeCount})`;

      leftPart.append(eyeBtn, nameEl, countEl);

      const controls = document.createElement('div');
      controls.className = 'flex items-center gap-0.5 shrink-0';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.title = 'ย้ายขึ้น';
      upBtn.disabled = i === layers.length - 1;
      upBtn.className = `px-1 py-0.5 rounded text-[11px] ${i === layers.length - 1 ? 'opacity-30' : 'hover:bg-zinc-200 dark:hover:bg-zinc-700'}`;
      upBtn.textContent = '⬆️';
      upBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        App.canvas.moveDrawLayer(l.id, 1);
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.title = 'ย้ายลง';
      downBtn.disabled = i === 0;
      downBtn.className = `px-1 py-0.5 rounded text-[11px] ${i === 0 ? 'opacity-30' : 'hover:bg-zinc-200 dark:hover:bg-zinc-700'}`;
      downBtn.textContent = '⬇️';
      downBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        App.canvas.moveDrawLayer(l.id, -1);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.title = 'ลบ Layer';
      delBtn.disabled = layers.length <= 1;
      delBtn.className = `px-1 py-0.5 rounded text-[11px] ${layers.length <= 1 ? 'opacity-30' : 'text-rose-500 hover:bg-rose-500/10'}`;
      delBtn.textContent = '🗑️';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        App.canvas.deleteDrawLayer(l.id);
      });

      controls.append(upBtn, downBtn, delBtn);
      top.append(leftPart, controls);

      // Opacity Slider ต่อ Layer
      const bot = document.createElement('div');
      bot.className = 'flex items-center gap-2 px-1';
      const opLabel = document.createElement('span');
      opLabel.className = 'text-[10px] text-zinc-400 shrink-0';
      opLabel.textContent = 'ทึบแสง';
      const opSlider = document.createElement('input');
      opSlider.type = 'range';
      opSlider.min = '10';
      opSlider.max = '100';
      opSlider.value = String(Math.round((l.opacity ?? 1) * 100));
      opSlider.className = 'flex-1 h-1.5 accent-indigo-600 cursor-pointer';
      const opVal = document.createElement('span');
      opVal.className = 'text-[10px] font-mono text-zinc-500 w-8 text-right shrink-0';
      opVal.textContent = `${Math.round((l.opacity ?? 1) * 100)}%`;

      opSlider.addEventListener('input', () => {
        const v = Number(opSlider.value) / 100;
        opVal.textContent = `${opSlider.value}%`;
        App.canvas.setLayerOpacity(l.id, v, false);
      });
      opSlider.addEventListener('change', () => {
        App.canvas.setLayerOpacity(l.id, Number(opSlider.value) / 100, true);
      });

      bot.append(opLabel, opSlider, opVal);
      row.append(top, bot);
      list.appendChild(row);
    }
  }

  function renderSubpanel() {
    const panel = document.getElementById('tool-subpanel');
    const content = document.getElementById('tool-subpanel-content');
    if (!panel || !content) return;

    content.innerHTML = '';
    const tool = App.state.tool;

    const makeRow = () => {
      const r = document.createElement('div');
      r.className = 'flex items-center gap-1.5 sm:gap-2';
      content.appendChild(r);
      return r;
    };

    const addDivider = (targetRow) => {
      const d = document.createElement('div');
      d.className = 'h-5 w-[1px] bg-zinc-200 dark:bg-zinc-700 mx-0.5 shrink-0';
      targetRow.appendChild(d);
    };

    const makeLayerBtn = () => {
      const activeMeta = App.state.drawLayers.find((l) => l.id === App.state.activeDrawLayerId) || App.state.drawLayers[0];
      const layerBtn = document.createElement('button');
      layerBtn.id = 'layers-toggle-btn';
      layerBtn.type = 'button';
      layerBtn.title = 'จัดการ Layer วาดรูป (เพิ่ม/สลับ/ซ่อน/ปรับทึบแสง)';
      layerBtn.className = 'px-2.5 py-1 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 shrink-0 flex items-center gap-1';
      layerBtn.textContent = `🗂️ ${activeMeta?.name || 'Layer 1'} (${App.state.drawLayers.length})`;
      layerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleLayersPanel(layerBtn);
      });
      return layerBtn;
    };

    if (tool === 'draw') {
      // แถวที่ 1: วงล้อสี RGB + สีด่วน + สไลด์ปรับขนาดเส้น + ย้อนกลับ
      const row1 = makeRow();
      const drawDotBtns = [];
      const syncDrawDots = () => {
        drawDotBtns.forEach(({ c, b }) => {
          const active = App.state.drawColor.toLowerCase() === c.toLowerCase();
          b.className = `w-5 h-5 sm:w-6 sm:h-6 rounded-full shrink-0 border-2 transition-transform ${
            active ? 'scale-125 border-indigo-500 ring-2 ring-indigo-300' : 'border-zinc-300 dark:border-zinc-600'
          }`;
        });
      };

      row1.appendChild(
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
        row1.appendChild(b);
      });
      syncDrawDots();

      addDivider(row1);

      const sizeWrap = document.createElement('div');
      sizeWrap.className = 'flex items-center gap-1.5 shrink-0';
      const sizeSlider = document.createElement('input');
      sizeSlider.id = 'draw-size-slider';
      sizeSlider.type = 'range';
      sizeSlider.min = '1';
      sizeSlider.max = '60';
      sizeSlider.value = String(App.state.drawSize);
      sizeSlider.title = 'เลื่อนปรับขนาดหัวแปรง';
      sizeSlider.className = 'w-20 sm:w-24 h-1.5 accent-indigo-600 cursor-pointer';
      const sizeLabel = document.createElement('span');
      sizeLabel.id = 'draw-size-label';
      sizeLabel.className = 'text-[11px] font-mono font-bold text-zinc-600 dark:text-zinc-300 w-9 shrink-0';
      sizeLabel.textContent = `${App.state.drawSize}px`;
      sizeSlider.addEventListener('input', () => {
        App.state.drawSize = Number(sizeSlider.value);
        sizeLabel.textContent = `${App.state.drawSize}px`;
      });
      sizeWrap.append(sizeSlider, sizeLabel);
      row1.appendChild(sizeWrap);

      addDivider(row1);

      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'px-2 py-1 rounded-lg text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0';
      undoBtn.textContent = '↩️ ย้อนกลับ';
      undoBtn.addEventListener('click', () => App.history.undo());
      row1.appendChild(undoBtn);

      // แถวที่ 2: หัวแปรง + ลายเส้น + ปุ่ม Layer
      const row2 = makeRow();

      App.CONFIG.BRUSH_HEADS.forEach((h) => {
        const active = App.state.brushHead === h.id;
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.brushHead = h.id;
        b.title = `หัวแปรง: ${h.label}`;
        b.className = `px-2 py-1 rounded-xl text-[11px] font-bold shrink-0 transition ${
          active
            ? 'bg-indigo-600 text-white shadow-sm'
            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
        }`;
        b.textContent = `${h.icon} ${h.label}`;
        b.addEventListener('click', () => {
          App.state.brushHead = h.id;
          renderSubpanel();
        });
        row2.appendChild(b);
      });

      addDivider(row2);

      const isSpray = App.state.brushHead === 'spray';
      App.CONFIG.LINE_STYLES.forEach((st) => {
        const active = App.state.lineStyle === st.id && !isSpray;
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.lineStyle = st.id;
        b.disabled = isSpray;
        b.title = isSpray ? 'สเปรย์ใช้แบบจุดฟุ้ง' : `ลายเส้น: ${st.label}`;
        b.className = `px-2 py-1 rounded-xl text-[11px] font-mono font-bold shrink-0 transition ${
          isSpray
            ? 'opacity-35 cursor-not-allowed bg-zinc-100 dark:bg-zinc-800'
            : active
              ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-sm'
              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
        }`;
        b.textContent = st.icon;
        b.addEventListener('click', () => {
          App.state.lineStyle = st.id;
          renderSubpanel();
        });
        row2.appendChild(b);
      });

      addDivider(row2);
      row2.appendChild(makeLayerBtn());
    } else if (tool === 'eraser') {
      const row = makeRow();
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
        row.appendChild(b);
      });

      if (App.state.eraserMode === 'brush') {
        addDivider(row);

        const previewDot = document.createElement('span');
        previewDot.className = 'rounded-full border-2 border-rose-500 bg-rose-500/15 shrink-0 inline-block';
        const updateDot = (px) => {
          const d = Math.max(8, Math.min(26, Math.round(px / 5)));
          previewDot.style.width = `${d}px`;
          previewDot.style.height = `${d}px`;
        };
        updateDot(App.state.eraserSize);

        const slider = document.createElement('input');
        slider.id = 'eraser-size-slider';
        slider.type = 'range';
        slider.min = '4';
        slider.max = '150';
        slider.value = String(App.state.eraserSize);
        slider.title = 'เลื่อนปรับขนาดวงกลมยางลบ (4px - 150px)';
        slider.className = 'w-24 sm:w-32 h-1.5 accent-rose-600 cursor-pointer';

        const sizeBadge = document.createElement('span');
        sizeBadge.id = 'eraser-size-label';
        sizeBadge.className = 'text-[11px] font-mono font-bold text-rose-600 dark:text-rose-400 w-11 shrink-0';
        sizeBadge.textContent = `${App.state.eraserSize}px`;

        slider.addEventListener('input', () => {
          App.state.eraserSize = Number(slider.value);
          sizeBadge.textContent = `${App.state.eraserSize}px`;
          updateDot(App.state.eraserSize);
        });

        row.append(previewDot, slider, sizeBadge);
        addDivider(row);
        row.appendChild(makeLayerBtn());
      }

      addDivider(row);

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-bold bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400 hover:bg-rose-100 shrink-0';
      clearBtn.textContent = '🧹 ล้างกระดาน';
      clearBtn.addEventListener('click', requestClearBoard);
      row.appendChild(clearBtn);
    } else if (tool === 'note') {
      const row = makeRow();
      const label = document.createElement('span');
      label.className = 'text-xs font-semibold text-zinc-500 px-1 shrink-0';
      label.textContent = 'สีโน้ต:';
      row.appendChild(label);

      const noteDotBtns = [];
      const syncNoteDots = () => {
        noteDotBtns.forEach(({ c, b }) => {
          const active = App.state.noteColor.toLowerCase() === c.note.toLowerCase();
          b.className = `w-7 h-7 rounded-xl shrink-0 border-2 transition-transform ${
            active ? 'scale-110 border-indigo-500 shadow-sm' : 'border-zinc-300/80 dark:border-zinc-700'
          }`;
        });
      };

      row.appendChild(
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
        row.appendChild(b);
      });
      syncNoteDots();
    } else if (tool === 'sticker') {
      const row = makeRow();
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
        row.appendChild(b);
      });

      addDivider(row);

      const randBtn = document.createElement('button');
      randBtn.type = 'button';
      randBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300 hover:bg-indigo-100 shrink-0';
      randBtn.textContent = '🎲 สุ่มแปะเลย';
      randBtn.addEventListener('click', () => App.canvas.dropRandomSticker());
      row.appendChild(randBtn);
    } else if (tool === 'chaos') {
      const row = makeRow();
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
        row.appendChild(b);
      });

      addDivider(row);

      const fireBtn = document.createElement('button');
      fireBtn.type = 'button';
      fireBtn.className = 'px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 shrink-0';
      fireBtn.textContent = '💥 ปล่อยกลางจอ';
      fireBtn.addEventListener('click', () => App.canvas.triggerChaos(undefined, undefined, App.state.selectedChaos));
      row.appendChild(fireBtn);
    } else if (tool === 'select' && App.state.selectedItemId) {
      const item = App.canvas.getItemById(App.state.selectedItemId);
      if (item) {
        const row = makeRow();
        if (item.type === 'note') {
          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300 shrink-0';
          editBtn.textContent = '✏️ แก้ไข';
          editBtn.addEventListener('click', () => openNoteEditor(item.id));
          row.appendChild(editBtn);

          const pinBtn = document.createElement('button');
          pinBtn.type = 'button';
          pinBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300 shrink-0';
          pinBtn.textContent = item.locked ? '🔓 ปลดหมุด' : '📌 ปักหมุด';
          pinBtn.addEventListener('click', () => App.canvas.toggleNotePin(item.id));
          row.appendChild(pinBtn);
        }

        const dupBtn = document.createElement('button');
        dupBtn.type = 'button';
        dupBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 shrink-0';
        dupBtn.textContent = '📋 ทำซ้ำ';
        dupBtn.addEventListener('click', () => App.canvas.duplicateItem(item.id));
        row.appendChild(dupBtn);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'px-2.5 py-1.5 rounded-xl text-xs font-bold bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400 shrink-0';
        delBtn.textContent = '🗑️ ลบ';
        delBtn.addEventListener('click', () => App.canvas.deleteSelected());
        row.appendChild(delBtn);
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
        ? '🔒 ห้องนี้หมดเวลาแล้ว (อ่านอย่างเดียว)'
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
  function renderRoomDurationOptions() {
    const wrap = document.getElementById('room-duration-options');
    if (!wrap) return;
    wrap.innerHTML = '';

    const customInput = document.getElementById('custom-duration-num');
    const hasCustom = customInput && Number(customInput.value) > 0;

    (App.CONFIG.ROOM_DURATIONS || []).forEach((opt) => {
      const active = !hasCustom && selectedDurationId === opt.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.durationId = opt.id;
      btn.className = `px-2.5 py-2 rounded-xl text-xs font-bold border transition text-center ${
        active
          ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
          : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700'
      }`;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        selectedDurationId = opt.id;
        if (customInput) customInput.value = '';
        renderRoomDurationOptions();
      });
      wrap.appendChild(btn);
    });
  }

  function renderRecentRooms() {
    const section = document.getElementById('recent-rooms-section');
    const list = document.getElementById('recent-rooms-list');
    if (!section || !list) return;

    const rooms = App.state.recentRooms || [];
    if (!rooms.length) {
      section.classList.add('hidden');
      list.innerHTML = '';
      return;
    }

    section.classList.remove('hidden');
    list.innerHTML = '';

    rooms.forEach((r) => {
      const isCurrent = r.slug === App.state.roomSlug;
      const row = document.createElement('div');
      row.className = `flex items-center justify-between gap-2 p-2.5 rounded-2xl border transition ${
        isCurrent
          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/35'
          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 hover:bg-zinc-100 dark:hover:bg-zinc-800'
      }`;

      const infoBtn = document.createElement('button');
      infoBtn.type = 'button';
      infoBtn.className = 'flex items-center gap-2.5 min-w-0 flex-1 text-left';
      infoBtn.addEventListener('click', () => switchRoom(r.slug, r.title));

      const icon = document.createElement('span');
      icon.className = 'text-base shrink-0';
      icon.textContent = r.hasPassword ? '🔒' : '🔗';

      const meta = document.createElement('div');
      meta.className = 'min-w-0 flex-1';

      const title = document.createElement('div');
      title.className = 'text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate';
      title.textContent = r.title || `ห้อง #${r.slug}`;

      const sub = document.createElement('div');
      sub.className = 'text-[10px] font-mono text-zinc-500 dark:text-zinc-400 truncate';
      sub.textContent = `?room=${r.slug}${r.isOwner ? ' · เจ้าของ' : ''}`;

      meta.append(title, sub);
      infoBtn.append(icon, meta);

      const right = document.createElement('div');
      right.className = 'flex items-center gap-1.5 shrink-0';

      if (isCurrent) {
        const badge = document.createElement('span');
        badge.className = 'px-2 py-0.5 rounded-lg bg-indigo-600 text-white text-[10px] font-bold';
        badge.textContent = 'กำลังอยู่';
        right.appendChild(badge);
      } else {
        const enterBtn = document.createElement('button');
        enterBtn.type = 'button';
        enterBtn.className = 'px-2.5 py-1 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 text-[11px] font-bold hover:opacity-90';
        enterBtn.textContent = 'สลับ';
        enterBtn.addEventListener('click', () => switchRoom(r.slug, r.title));
        right.appendChild(enterBtn);
      }

      if (r.isOwner) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.title = 'ลบห้องนี้ถาวร (เฉพาะเจ้าของห้อง)';
        delBtn.className = 'p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 text-xs';
        delBtn.textContent = '🗑️';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteOwnedRoom(r.slug, r.title);
        });
        right.appendChild(delBtn);
      }

      row.append(infoBtn, right);
      list.appendChild(row);
    });
  }

  function openRoomSwitcherModal() {
    renderRoomDurationOptions();
    renderRecentRooms();
    const delCurrentBtn = document.getElementById('delete-current-room-btn');
    if (delCurrentBtn) {
      const canDelete = App.state.isRoomOwner && !App.state.isPublicRoom;
      delCurrentBtn.classList.toggle('hidden', !canDelete);
    }
    openModal('room-switcher-modal');
  }

  async function switchRoom(slug, title, createOptions = null) {
    const cleanSlug = slug.trim();
    if (!cleanSlug) return;
    try {
      const nextUrl = cleanSlug === App.CONFIG.PUBLIC_ROOM_SLUG
        ? window.location.pathname
        : `${window.location.pathname}?room=${encodeURIComponent(cleanSlug)}`;
      window.history.replaceState({}, '', nextUrl);
    } catch (e) {}
    closeModal('room-switcher-modal');
    await App.backend.joinRoom(cleanSlug, title, createOptions);
    if (!App.state.isPasswordLocked) {
      showToast(
        App.state.isPublicRoom ? '🌐' : (App.state.hasPassword ? '🔒' : '🔗'),
        `เข้าสู่ "${App.state.roomTitle}" เรียบร้อย!`
      );
    }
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
    const customNumEl = document.getElementById('custom-duration-num');
    const customUnitEl = document.getElementById('custom-duration-unit');
    const pwdToggle = document.getElementById('room-password-toggle');
    const pwdInput = document.getElementById('new-room-password');

    let durationMs = App.CONFIG.ROOM_TTL_MS;
    const customNum = Number(customNumEl?.value);
    if (customNum > 0) {
      const unitMs = customUnitEl?.value === 'days' ? 86400000 : 3600000;
      durationMs = customNum * unitMs;
    } else {
      const opt = (App.CONFIG.ROOM_DURATIONS || []).find((d) => d.id === selectedDurationId);
      durationMs = opt ? opt.ms : App.CONFIG.ROOM_TTL_MS;
    }

    let password = '';
    if (pwdToggle?.checked) {
      password = (pwdInput?.value || '').trim();
      if (!password) {
        showToast('🔒', 'กรุณากรอกรหัสผ่านที่ต้องการตั้งก่อนสร้างห้อง');
        pwdInput?.focus();
        return;
      }
    }

    const randomSlug = Math.random().toString(36).substring(2, 8).toUpperCase();
    const roomName = val || `ห้องเพื่อน #${randomSlug}`;

    if (input) input.value = '';
    if (customNumEl) customNumEl.value = '';
    if (pwdToggle) pwdToggle.checked = false;
    if (pwdInput) {
      pwdInput.value = '';
      pwdInput.classList.add('hidden');
    }

    switchRoom(randomSlug, roomName, {
      isCreate: true,
      durationMs,
      password: password || null,
    });
  }

  async function deleteOwnedRoom(slug, title) {
    if (!slug || slug === App.CONFIG.PUBLIC_ROOM_SLUG) return;
    const ok = window.confirm(`ต้องการลบห้อง "${title || slug}" ถาวรใช่ไหม? ข้อมูลทั้งหมดในห้องนี้จะหายไปทันที`);
    if (!ok) return;

    await App.backend.deleteRoom(slug);
    renderRecentRooms();
    showToast('🗑️', `ลบห้อง "${title || slug}" เรียบร้อยแล้ว`);

    if (slug === App.state.roomSlug) {
      await switchRoom(App.CONFIG.PUBLIC_ROOM_SLUG, App.CONFIG.PUBLIC_ROOM_TITLE);
    }
  }

  async function deleteCurrentRoom() {
    if (!App.state.isRoomOwner || App.state.isPublicRoom) {
      showToast('⚠️', 'เฉพาะเจ้าของห้องเท่านั้นที่ลบห้องนี้ได้');
      return;
    }
    await deleteOwnedRoom(App.state.roomSlug, App.state.roomTitle);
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
    showToast(
      '🔗',
      App.state.hasPassword
        ? 'คัดลอกลิงก์แล้ว! อย่าลืมส่งรหัสผ่านให้เพื่อนด้วยนะ'
        : 'คัดลอกลิงก์แล้ว! ส่งให้เพื่อนกดเข้าพิมพ์ได้เลย'
    );
  }

  // ==================== ROOM PASSWORD MODAL ====================
  function openPasswordModal(slug, title) {
    const titleEl = document.getElementById('room-password-title');
    const input = document.getElementById('room-password-input');
    const errEl = document.getElementById('room-password-error');
    if (titleEl) titleEl.textContent = `ห้อง "${title || slug}" ต้องใส่รหัสผ่าน`;
    if (input) input.value = '';
    if (errEl) errEl.classList.add('hidden');
    openModal('room-password-modal');
    setTimeout(() => input?.focus(), 40);
  }

  async function handlePasswordSubmit(e) {
    if (e) e.preventDefault();
    const input = document.getElementById('room-password-input');
    const errEl = document.getElementById('room-password-error');
    const val = (input?.value || '').trim();
    if (!val) return;
    const ok = await App.backend.verifyRoomPassword(val);
    if (!ok) {
      if (errEl) errEl.classList.remove('hidden');
      if (input) {
        input.focus();
        input.select();
      }
    }
  }

  // ==================== EXPORT PNG MODAL ====================
  function openExportModal(dataURL, blob, filename) {
    if (exportObjectUrl) {
      URL.revokeObjectURL(exportObjectUrl);
      exportObjectUrl = null;
    }
    exportPayload = { dataURL, blob, filename };

    const img = document.getElementById('export-preview-img');
    if (img) img.src = dataURL;

    const shareBtn = document.getElementById('export-share-btn');
    if (shareBtn) {
      let canNativeShare = false;
      try {
        if (blob && navigator.canShare && typeof File !== 'undefined') {
          const testFile = new File([blob], filename, { type: 'image/png' });
          canNativeShare = navigator.canShare({ files: [testFile] });
        }
      } catch (e) {
        canNativeShare = false;
      }
      shareBtn.classList.toggle('hidden', !canNativeShare);
    }

    openModal('export-modal');
  }

  function triggerExportDownload() {
    if (!exportPayload) return;
    const { dataURL, blob, filename } = exportPayload;
    let href = dataURL;
    if (blob) {
      if (exportObjectUrl) URL.revokeObjectURL(exportObjectUrl);
      exportObjectUrl = URL.createObjectURL(blob);
      href = exportObjectUrl;
    }

    const link = document.createElement('a');
    link.download = filename;
    link.href = href;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('📸', 'กำลังดาวน์โหลดภาพกระดาน (.png) แล้ว!');
  }

  async function triggerExportShare() {
    if (!exportPayload?.blob || !navigator.share) return;
    try {
      const file = new File([exportPayload.blob], exportPayload.filename, { type: 'image/png' });
      await navigator.share({
        files: [file],
        title: `Chaos Canvas — ${App.state.roomTitle}`,
      });
    } catch (e) {
      if (e?.name !== 'AbortError') {
        showToast('💡', 'กดค้างที่รูปด้านบนเพื่อบันทึกลงเครื่องได้เลย');
      }
    }
  }

  function closeExportModal() {
    if (exportObjectUrl) {
      URL.revokeObjectURL(exportObjectUrl);
      exportObjectUrl = null;
    }
    exportPayload = null;
    closeModal('export-modal');
  }

  function requestClearBoard() {
    if (App.state.isLocked) {
      showToast('🔒', 'ห้องหมดเวลาแล้ว');
      return;
    }
    if (!App.state.items.length) {
      showToast('🧹', 'กระดานว่างอยู่แล้ว');
      return;
    }
    const desc = document.getElementById('confirm-clear-desc');
    if (desc) {
      desc.textContent = `ต้องการลบวัตถุทั้งหมด ${App.state.items.length} ชิ้น บนกระดานห้องนี้ใช่ไหม? (กด Ctrl+Z กู้คืนได้)`;
    }
    closeModal('room-switcher-modal');
    openModal('confirm-clear-modal');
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
    closeModal('confirm-clear-modal');
    closeModal('room-switcher-modal');
    showToast('🧹', 'ล้างกระดานห้องนี้เรียบร้อยแล้ว');
  }

  function handleQuickTrash() {
    if (App.state.selectedItemId) {
      App.canvas.deleteSelected();
    } else {
      requestClearBoard();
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
    toggleLayersPanel,
    closeLayersPanel,
    renderLayersPanel,
    updateDeleteBtn,
    applyLockState,
    toggleTheme,
    openRoomSwitcherModal,
    renderRoomDurationOptions,
    renderRecentRooms,
    switchRoom,
    randomizeRoomName,
    createPrivateLinkRoom,
    deleteOwnedRoom,
    deleteCurrentRoom,
    joinRoomByCode,
    copyShareLink,
    openPasswordModal,
    handlePasswordSubmit,
    openExportModal,
    triggerExportDownload,
    triggerExportShare,
    closeExportModal,
    requestClearBoard,
    clearCurrentBoard,
    handleQuickTrash,
    openActivityModal,
    handleQuickPost,
  };
})();
