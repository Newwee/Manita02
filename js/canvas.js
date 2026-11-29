/**
 * canvas.js — กระดาน Konva แบบ Real-time (เริ่มว่างเปล่า 100%, ซิงค์ทุกวัตถุ, ซูม/แพน, Export PNG)
 */
window.App = window.App || {};

App.canvas = (function () {
  let stage;
  let layer;
  let transformer;
  let isDrawing = false;
  let currentLine = null;
  let lastDist = 0;
  let lastCenter = null;

  function init() {
    stage = new Konva.Stage({
      container: 'konva-container',
      width: window.innerWidth,
      height: window.innerHeight,
      draggable: true,
    });

    layer = new Konva.Layer();
    stage.add(layer);

    transformer = new Konva.Transformer({
      anchorSize: 14,
      anchorCornerRadius: 7,
      borderStroke: '#4f46e5',
      anchorStroke: '#4f46e5',
      anchorFill: '#ffffff',
    });
    layer.add(transformer);

    window.addEventListener('resize', () => {
      stage.width(window.innerWidth);
      stage.height(window.innerHeight);
      App.presence.renderCursors();
    });

    bindStageEvents();
  }

  function getRelativePos() {
    const transform = stage.getAbsoluteTransform().copy().invert();
    const pos = stage.getPointerPosition();
    return pos ? transform.point(pos) : null;
  }

  function worldToScreen(x, y) {
    if (!stage) return null;
    return stage.getAbsoluteTransform().point({ x, y });
  }

  function getDistance(p1, p2) {
    return Math.hypot(p2.x - p1.x, p2.y - p1.y);
  }

  function getCenter(p1, p2) {
    return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  }

  function bindStageEvents() {
    stage.on('dragmove', () => {
      App.presence.renderCursors();
    });

    stage.on('mousedown touchstart', (e) => {
      if (e.target === stage) {
        transformer.nodes([]);
        App.ui.updateDeleteBtn(false);
      }

      if (e.evt.touches && e.evt.touches.length > 1) {
        isDrawing = false;
        return;
      }

      if (App.state.isLocked) return;

      const pos = getRelativePos();
      if (!pos) return;

      if (App.state.tool === 'note' && e.target === stage) {
        App.ui.openTextModal({
          title: '📝 แปะโน้ตตรงนี้',
          placeholder: 'พิมพ์ข้อความที่อยากแปะ...',
          initialValue: '',
          confirmText: 'แปะโน้ต',
          onConfirm: (txt) => {
            createStickyNote(txt, pos.x - 85, pos.y - 75);
          },
        });
        return;
      }

      if (App.state.tool === 'draw') {
        isDrawing = true;
        currentLine = new Konva.Line({
          stroke: App.state.strokeColor,
          strokeWidth: 4,
          globalCompositeOperation: 'source-over',
          lineCap: 'round',
          lineJoin: 'round',
          tension: 0.4,
          points: [pos.x, pos.y],
          listening: false,
        });
        layer.add(currentLine);
      }
    });

    stage.on('mousemove touchmove', (e) => {
      const touches = e.evt.touches;
      if (touches && touches.length === 2) {
        e.evt.preventDefault();
        const p1 = { x: touches[0].clientX, y: touches[0].clientY };
        const p2 = { x: touches[1].clientX, y: touches[1].clientY };

        if (!lastCenter) {
          lastCenter = getCenter(p1, p2);
          lastDist = getDistance(p1, p2);
          return;
        }

        const newCenter = getCenter(p1, p2);
        const dist = getDistance(p1, p2);
        const pointTo = {
          x: (newCenter.x - stage.x()) / stage.scaleX(),
          y: (newCenter.y - stage.y()) / stage.scaleX(),
        };

        const scale = Math.max(0.3, Math.min(3.5, stage.scaleX() * (dist / lastDist)));
        stage.scale({ x: scale, y: scale });

        const dx = newCenter.x - lastCenter.x;
        const dy = newCenter.y - lastCenter.y;
        stage.position({
          x: newCenter.x - pointTo.x * scale + dx,
          y: newCenter.y - pointTo.y * scale + dy,
        });

        lastDist = dist;
        lastCenter = newCenter;
        App.presence.renderCursors();
        return;
      }

      const pos = getRelativePos();
      if (pos) {
        App.backend.sendCursor(pos.x, pos.y);
      }

      if (!isDrawing || !currentLine || App.state.tool !== 'draw') return;
      if (!pos) return;
      currentLine.points(currentLine.points().concat([pos.x, pos.y]));
      layer.batchDraw();
    });

    stage.on('mouseup touchend', () => {
      lastDist = 0;
      lastCenter = null;

      if (isDrawing && currentLine) {
        isDrawing = false;
        const pts = currentLine.points();
        currentLine.destroy();
        currentLine = null;

        if (pts.length > 2 && !App.state.isLocked) {
          const item = {
            id: 'stroke_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
            type: 'stroke',
            author: App.state.nickname,
            points: pts.map((v) => Math.round(v * 10) / 10),
            strokeColor: App.state.strokeColor,
            strokeWidth: 4,
            x: 0,
            y: 0,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
          };
          renderStrokeNode(item);
          App.backend.saveItem(item, 'COMMIT_STROKE');
        } else {
          layer.batchDraw();
        }
      }
    });

    stage.on('wheel', (e) => {
      e.evt.preventDefault();
      const scaleBy = 1.08;
      const oldScale = stage.scaleX();
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const mousePointTo = {
        x: (pointer.x - stage.x()) / oldScale,
        y: (pointer.y - stage.y()) / oldScale,
      };
      const newScale = Math.max(0.3, Math.min(3.5, e.evt.deltaY < 0 ? oldScale * scaleBy : oldScale / scaleBy));
      stage.scale({ x: newScale, y: newScale });
      stage.position({
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale,
      });
      App.presence.renderCursors();
    });
  }

  function renderNoteNode(item) {
    const canEdit = App.state.tool === 'select' && !App.state.isLocked;
    const group = new Konva.Group({
      id: item.id,
      x: item.x ?? 0,
      y: item.y ?? 0,
      rotation: item.rotation ?? 0,
      scaleX: item.scaleX ?? 1,
      scaleY: item.scaleY ?? 1,
      draggable: canEdit,
      listening: App.state.tool === 'select',
    });

    const rect = new Konva.Rect({
      width: 170,
      height: 155,
      fill: item.bgColor || '#FEF08A',
      cornerRadius: 10,
      shadowColor: 'rgba(0,0,0,0.16)',
      shadowBlur: 12,
      shadowOffset: { x: 2, y: 5 },
    });

    const bodyText = new Konva.Text({
      name: 'note-body',
      text: item.text || '',
      x: 14,
      y: 14,
      width: 142,
      height: 105,
      fontSize: 15,
      fontFamily: 'IBM Plex Sans Thai',
      fill: '#18181b',
      wrap: 'word',
    });

    const authorTag = new Konva.Text({
      text: `— ${item.author || 'ผู้มาเยือน'}`,
      x: 14,
      y: 130,
      width: 142,
      fontSize: 11,
      fontFamily: 'IBM Plex Sans Thai',
      fill: '#52525b',
    });

    group.add(rect, bodyText, authorTag);
    layer.add(group);
    transformer.moveToTop();
    layer.draw();

    group.on('click tap', (e) => {
      if (App.state.isLocked || App.state.tool !== 'select') return;
      e.cancelBubble = true;
      transformer.nodes([group]);
      App.ui.updateDeleteBtn(true);
    });

    group.on('dblclick dbltap', () => {
      if (App.state.isLocked || App.state.tool !== 'select') return;
      App.ui.openTextModal({
        title: '✏️ แก้ไขข้อความบนโพสต์อิท',
        placeholder: 'พิมพ์ข้อความใหม่...',
        initialValue: bodyText.text(),
        confirmText: 'บันทึก',
        onConfirm: (nextText) => {
          bodyText.text(nextText);
          layer.draw();
          const current = App.state.items.find((i) => i.id === item.id);
          if (current) {
            const updated = { ...current, text: nextText };
            App.backend.saveItem(updated, 'UPDATE_NOTE');
          }
        },
      });
    });

    const commitTransform = () => {
      const current = App.state.items.find((i) => i.id === item.id);
      if (!current) return;
      const updated = {
        ...current,
        x: Math.round(group.x()),
        y: Math.round(group.y()),
        rotation: Math.round(group.rotation() * 10) / 10,
        scaleX: Math.round(group.scaleX() * 100) / 100,
        scaleY: Math.round(group.scaleY() * 100) / 100,
      };
      App.backend.saveItem(updated, 'COMMIT_MOVE');
    };

    group.on('dragend', commitTransform);
    group.on('transformend', commitTransform);
  }

  function renderStrokeNode(item) {
    const canEdit = App.state.tool === 'select' && !App.state.isLocked;
    const line = new Konva.Line({
      id: item.id,
      points: item.points || [],
      stroke: item.strokeColor || '#E11D48',
      strokeWidth: item.strokeWidth || 4,
      x: item.x ?? 0,
      y: item.y ?? 0,
      rotation: item.rotation ?? 0,
      scaleX: item.scaleX ?? 1,
      scaleY: item.scaleY ?? 1,
      lineCap: 'round',
      lineJoin: 'round',
      tension: 0.4,
      hitStrokeWidth: 18,
      draggable: canEdit,
      listening: App.state.tool === 'select',
    });

    layer.add(line);
    transformer.moveToTop();
    layer.draw();

    line.on('click tap', (e) => {
      if (App.state.isLocked || App.state.tool !== 'select') return;
      e.cancelBubble = true;
      transformer.nodes([line]);
      App.ui.updateDeleteBtn(true);
    });

    const commitTransform = () => {
      const current = App.state.items.find((i) => i.id === item.id);
      if (!current) return;
      const updated = {
        ...current,
        x: Math.round(line.x()),
        y: Math.round(line.y()),
        rotation: Math.round(line.rotation() * 10) / 10,
        scaleX: Math.round(line.scaleX() * 100) / 100,
        scaleY: Math.round(line.scaleY() * 100) / 100,
      };
      App.backend.saveItem(updated, 'COMMIT_MOVE_STROKE');
    };

    line.on('dragend', commitTransform);
    line.on('transformend', commitTransform);
  }

  function createStickyNote(text, x, y, bgColor = App.state.noteColor, author = App.state.nickname) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว ไม่สามารถเพิ่มโน้ตได้');
      return;
    }
    const id = 'note_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const posX = x ?? Math.round((window.innerWidth / 2 - 85 + (Math.random() - 0.5) * 140 - stage.x()) / stage.scaleX());
    const posY = y ?? Math.round((window.innerHeight / 2 - 85 + (Math.random() - 0.5) * 140 - stage.y()) / stage.scaleY());

    const item = {
      id,
      type: 'note',
      text,
      author,
      bgColor,
      x: posX,
      y: posY,
      rotation: Math.round((Math.random() - 0.5) * 80) / 10,
      scaleX: 1,
      scaleY: 1,
    };

    renderNoteNode(item);
    App.backend.saveItem(item, 'ADD_NOTE');
  }

  function loadItems(items) {
    transformer.nodes([]);
    App.ui.updateDeleteBtn(false);
    layer.getChildren((node) => node !== transformer).forEach((node) => node.destroy());

    (items || []).forEach((item) => {
      if (item.type === 'note') {
        renderNoteNode(item);
      } else if (item.type === 'stroke') {
        renderStrokeNode(item);
      }
    });
    layer.draw();
  }

  function applyRemoteUpsert(item) {
    const existing = layer.findOne('#' + item.id);
    if (!existing) {
      if (item.type === 'note') renderNoteNode(item);
      else if (item.type === 'stroke') renderStrokeNode(item);
      return;
    }

    if (existing.isDragging()) return;

    existing.position({ x: item.x ?? 0, y: item.y ?? 0 });
    existing.rotation(item.rotation ?? 0);
    existing.scale({ x: item.scaleX ?? 1, y: item.scaleY ?? 1 });

    if (item.type === 'note') {
      const textNode = existing.findOne('.note-body');
      if (textNode && textNode.text() !== item.text) {
        textNode.text(item.text);
      }
    }
    layer.batchDraw();
  }

  function applyRemoteDelete(id) {
    const existing = layer.findOne('#' + id);
    if (existing) {
      if (transformer.nodes().includes(existing)) {
        transformer.nodes([]);
        App.ui.updateDeleteBtn(false);
      }
      existing.destroy();
      layer.batchDraw();
    }
  }

  function refreshToolInteractivity() {
    if (!stage || !layer) return;
    const isSelect = App.state.tool === 'select';
    stage.draggable(isSelect);
    if (!isSelect) {
      transformer.nodes([]);
      App.ui.updateDeleteBtn(false);
    }
    layer.getChildren((node) => node !== transformer).forEach((node) => {
      node.listening(isSelect);
      node.draggable(isSelect && !App.state.isLocked);
    });
    layer.batchDraw();
  }

  function deleteSelected() {
    if (App.state.isLocked) return;
    const nodes = transformer.nodes();
    if (!nodes.length) return;
    nodes.forEach((node) => {
      const id = node.id();
      node.destroy();
      App.backend.deleteItem(id);
    });
    transformer.nodes([]);
    App.ui.updateDeleteBtn(false);
    layer.draw();
    App.ui.showToast('ลบรายการที่เลือกแล้ว');
  }

  function dropRandomSticker() {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว');
      return;
    }
    App.ui.bumpAdaptiveTool('sticker');
    const memes = App.CONFIG.MEMES;
    const pick = memes[Math.floor(Math.random() * memes.length)];
    createStickyNote(pick, undefined, undefined, '#FBCFE8');
  }

  function playChaosEffectOnly() {
    const shell = document.getElementById('app-shell');
    if (shell) {
      shell.classList.remove('shake-screen');
      void shell.offsetWidth;
      shell.classList.add('shake-screen');
    }
    playPopSound();
  }

  function triggerChaosBomb() {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว');
      return;
    }
    App.ui.bumpAdaptiveTool('chaos');
    playChaosEffectOnly();
    App.backend.sendChaosShake();

    const splats = App.CONFIG.CHAOS_SPLATS;
    const splatText = splats[Math.floor(Math.random() * splats.length)];
    createStickyNote(splatText, undefined, undefined, '#FECDD3');
    App.ui.showToast('💣 ปล่อยไอเทมป่วนใส่ห้องแล้ว!');
  }

  function playPopSound() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(280, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(75, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } catch (e) {}
  }

  function exportBoard() {
    transformer.nodes([]);
    App.ui.updateDeleteBtn(false);

    // วาดพื้นหลังทึบตามธีมก่อน Export เพื่อให้ภาพคมชัดเมื่อแชร์
    const bgRect = new Konva.Rect({
      x: -stage.x() / stage.scaleX(),
      y: -stage.y() / stage.scaleY(),
      width: stage.width() / stage.scaleX(),
      height: stage.height() / stage.scaleY(),
      fill: App.state.theme === 'dark' ? '#09090b' : '#f8fafc',
      listening: false,
    });
    layer.add(bgRect);
    bgRect.moveToBottom();
    layer.draw();

    const dataURL = stage.toDataURL({ pixelRatio: 2 });
    bgRect.destroy();
    layer.draw();

    const link = document.createElement('a');
    link.download = `chaos-canvas-${App.state.roomSlug}.png`;
    link.href = dataURL;
    link.click();
    App.inspector.logEvent('EXPORT_PNG', { resolution: '2x', watermark: !App.state.isVip });
    App.ui.showToast('ดาวน์โหลดภาพกระดานเรียบร้อย!');
  }

  return {
    init,
    worldToScreen,
    addStickyNote: createStickyNote,
    loadItems,
    applyRemoteUpsert,
    applyRemoteDelete,
    refreshToolInteractivity,
    deleteSelected,
    dropRandomSticker,
    triggerChaosBomb,
    playChaosEffectOnly,
    exportBoard,
  };
})();
