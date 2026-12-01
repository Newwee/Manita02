/**
 * canvas.js — กระดาน Konva แบบ Real-time (คลิกขวา, Undo/Redo, Copy/Paste, ซูม/แพน, Export PNG)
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

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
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

  function getZoomPercent() {
    return stage ? Math.round(stage.scaleX() * 100) : 100;
  }

  function resetViewport() {
    if (!stage) return;
    stage.scale({ x: 1, y: 1 });
    stage.position({ x: 0, y: 0 });
    layer.batchDraw();
    App.presence.renderCursors();
    App.ui.showToast('🔍 รีเซ็ตมุมมองเป็น 100% แล้ว');
  }

  function getDistance(p1, p2) {
    return Math.hypot(p2.x - p1.x, p2.y - p1.y);
  }

  function getCenter(p1, p2) {
    return { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  }

  function resolveItemNodeFromTarget(target) {
    if (!target || target === stage) return null;
    let node = target;
    while (node && node.getParent && node.getParent() !== layer) {
      node = node.getParent();
    }
    if (!node || node === transformer) {
      return transformer.nodes()[0] || null;
    }
    return node.id() ? node : null;
  }

  function bindStageEvents() {
    stage.on('dragmove', () => {
      App.presence.renderCursors();
    });

    stage.on('contextmenu', (e) => {
      e.evt.preventDefault();
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        document.activeElement.blur();
      }
      isDrawing = false;

      const worldPos = getRelativePos();
      const targetNode = resolveItemNodeFromTarget(e.target);
      const itemId = targetNode ? targetNode.id() : null;

      if (targetNode && !App.state.isLocked && App.state.tool === 'select') {
        transformer.nodes([targetNode]);
        App.ui.updateDeleteBtn(true);
      }

      App.contextMenu?.open({
        clientX: e.evt.clientX,
        clientY: e.evt.clientY,
        worldPos,
        itemId,
      });
    });

    stage.on('mousedown touchstart', (e) => {
      App.contextMenu?.hide();
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        document.activeElement.blur();
      }

      // ไม่ให้คลิกขวาเริ่มวาดหรือเปิด modal วางโน้ต
      if (e.evt.button === 2) return;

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
          const now = Date.now();
          const item = {
            id: 'stroke_' + now + '_' + Math.random().toString(36).substring(2, 6),
            type: 'stroke',
            author: App.state.nickname,
            updatedBy: App.state.nickname,
            createdAt: now,
            updatedAt: now,
            lastAction: 'วาดเส้น',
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
          App.history.push({ type: 'add', before: null, after: item, label: 'วาดเส้น' });
          App.backend.saveItem(item, 'COMMIT_STROKE');
        } else {
          layer.batchDraw();
        }
      }
    });

    stage.on('wheel', (e) => {
      e.evt.preventDefault();
      App.contextMenu?.hide();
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
      name: 'note-bg',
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
      name: 'note-author',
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
      if (e.evt.button === 2) return;
      if (App.state.isLocked || App.state.tool !== 'select') return;
      e.cancelBubble = true;
      transformer.nodes([group]);
      App.ui.updateDeleteBtn(true);
    });

    group.on('dblclick dbltap', () => {
      if (App.state.isLocked || App.state.tool !== 'select') return;
      openEditNoteModal(item.id);
    });

    let beforeSnap = null;
    const captureStart = () => {
      const current = App.state.items.find((i) => i.id === item.id);
      beforeSnap = current ? clone(current) : null;
    };

    const commitTransform = () => {
      const current = App.state.items.find((i) => i.id === item.id);
      if (!current) return;
      const nextX = Math.round(group.x());
      const nextY = Math.round(group.y());
      const nextRot = Math.round(group.rotation() * 10) / 10;
      const nextSX = Math.round(group.scaleX() * 100) / 100;
      const nextSY = Math.round(group.scaleY() * 100) / 100;

      if (
        beforeSnap &&
        beforeSnap.x === nextX &&
        beforeSnap.y === nextY &&
        beforeSnap.rotation === nextRot &&
        beforeSnap.scaleX === nextSX &&
        beforeSnap.scaleY === nextSY
      ) {
        beforeSnap = null;
        return;
      }

      const updated = {
        ...current,
        x: nextX,
        y: nextY,
        rotation: nextRot,
        scaleX: nextSX,
        scaleY: nextSY,
        updatedBy: App.state.nickname,
        updatedAt: Date.now(),
        lastAction: 'ย้าย/ปรับขนาดโน้ต',
      };
      if (beforeSnap) {
        App.history.push({ type: 'update', before: beforeSnap, after: updated, label: 'ย้าย/ปรับขนาดโน้ต' });
        beforeSnap = null;
      }
      App.backend.saveItem(updated, 'COMMIT_MOVE');
    };

    group.on('dragstart', captureStart);
    group.on('transformstart', captureStart);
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
      if (e.evt.button === 2) return;
      if (App.state.isLocked || App.state.tool !== 'select') return;
      e.cancelBubble = true;
      transformer.nodes([line]);
      App.ui.updateDeleteBtn(true);
    });

    let beforeSnap = null;
    const captureStart = () => {
      const current = App.state.items.find((i) => i.id === item.id);
      beforeSnap = current ? clone(current) : null;
    };

    const commitTransform = () => {
      const current = App.state.items.find((i) => i.id === item.id);
      if (!current) return;
      const nextX = Math.round(line.x());
      const nextY = Math.round(line.y());
      const nextRot = Math.round(line.rotation() * 10) / 10;
      const nextSX = Math.round(line.scaleX() * 100) / 100;
      const nextSY = Math.round(line.scaleY() * 100) / 100;

      if (
        beforeSnap &&
        beforeSnap.x === nextX &&
        beforeSnap.y === nextY &&
        beforeSnap.rotation === nextRot &&
        beforeSnap.scaleX === nextSX &&
        beforeSnap.scaleY === nextSY
      ) {
        beforeSnap = null;
        return;
      }

      const updated = {
        ...current,
        x: nextX,
        y: nextY,
        rotation: nextRot,
        scaleX: nextSX,
        scaleY: nextSY,
        updatedBy: App.state.nickname,
        updatedAt: Date.now(),
        lastAction: 'ย้าย/ปรับขนาดเส้น',
      };
      if (beforeSnap) {
        App.history.push({ type: 'update', before: beforeSnap, after: updated, label: 'ย้าย/ปรับขนาดเส้น' });
        beforeSnap = null;
      }
      App.backend.saveItem(updated, 'COMMIT_MOVE_STROKE');
    };

    line.on('dragstart', captureStart);
    line.on('transformstart', captureStart);
    line.on('dragend', commitTransform);
    line.on('transformend', commitTransform);
  }

  function openEditNoteModal(id) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว');
      return;
    }
    const current = getItemById(id);
    const node = layer.findOne('#' + id);
    if (!current || !node) return;
    const bodyText = node.findOne('.note-body');

    App.ui.openTextModal({
      title: '✏️ แก้ไขข้อความบนโพสต์อิท',
      placeholder: 'พิมพ์ข้อความใหม่...',
      initialValue: bodyText ? bodyText.text() : current.text,
      confirmText: 'บันทึก',
      onConfirm: (nextText) => {
        const beforeSnap = clone(current);
        if (bodyText) bodyText.text(nextText);
        layer.draw();
        const updated = {
          ...current,
          text: nextText,
          updatedBy: App.state.nickname,
          updatedAt: Date.now(),
          lastAction: 'แก้ไขข้อความ',
        };
        App.history.push({ type: 'update', before: beforeSnap, after: updated, label: 'แก้ไขข้อความโน้ต' });
        App.backend.saveItem(updated, 'UPDATE_NOTE');
      },
    });
  }

  function createStickyNote(
    text,
    x,
    y,
    bgColor = App.state.noteColor,
    author = App.state.nickname,
    actionLabel = 'แปะโน้ต'
  ) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว ไม่สามารถเพิ่มโน้ตได้');
      return;
    }
    const now = Date.now();
    const id = 'note_' + now + '_' + Math.random().toString(36).substring(2, 6);
    const posX = x ?? Math.round((window.innerWidth / 2 - 85 + (Math.random() - 0.5) * 140 - stage.x()) / stage.scaleX());
    const posY = y ?? Math.round((window.innerHeight / 2 - 85 + (Math.random() - 0.5) * 140 - stage.y()) / stage.scaleY());

    const item = {
      id,
      type: 'note',
      text,
      author,
      updatedBy: author,
      createdAt: now,
      updatedAt: now,
      lastAction: actionLabel,
      bgColor,
      x: posX,
      y: posY,
      rotation: Math.round((Math.random() - 0.5) * 80) / 10,
      scaleX: 1,
      scaleY: 1,
    };

    renderNoteNode(item);
    App.history.push({ type: 'add', before: null, after: item, label: actionLabel });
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

  function applyLocalSnapshot(item) {
    const existing = layer.findOne('#' + item.id);
    if (!existing) {
      if (item.type === 'note') renderNoteNode(item);
      else if (item.type === 'stroke') renderStrokeNode(item);
      return;
    }
    applyRemoteUpsert(item);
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
      const bgNode = existing.findOne('.note-bg');
      if (bgNode && item.bgColor && bgNode.fill() !== item.bgColor) {
        bgNode.fill(item.bgColor);
      }
    } else if (item.type === 'stroke') {
      if (item.strokeColor && existing.stroke() !== item.strokeColor) {
        existing.stroke(item.strokeColor);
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

  function getItemById(id) {
    return id ? App.state.items.find((i) => i.id === id) || null : null;
  }

  function getSelectedItem() {
    const node = transformer.nodes()[0];
    return node ? getItemById(node.id()) : null;
  }

  function changeItemColor(id, colorObj) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว');
      return;
    }
    const current = getItemById(id);
    if (!current || !colorObj) return;
    const beforeSnap = clone(current);

    const updated = {
      ...current,
      updatedBy: App.state.nickname,
      updatedAt: Date.now(),
      lastAction: `เปลี่ยนสี (${colorObj.label})`,
    };
    if (current.type === 'note') {
      updated.bgColor = colorObj.note;
    } else if (current.type === 'stroke') {
      updated.strokeColor = colorObj.stroke;
    }

    applyRemoteUpsert(updated);
    App.history.push({ type: 'update', before: beforeSnap, after: updated, label: 'เปลี่ยนสี' });
    App.backend.saveItem(updated, 'CHANGE_COLOR');
    App.ui.showToast(`🎨 เปลี่ยนเป็นสี${colorObj.label}แล้ว`);
  }

  function bringToFront(id) {
    const node = layer.findOne('#' + id);
    if (!node) return;
    node.moveToTop();
    transformer.moveToTop();
    layer.draw();
    App.ui.showToast('⬆️ นำมาไว้ด้านหน้าแล้ว');
  }

  function sendToBack(id) {
    const node = layer.findOne('#' + id);
    if (!node) return;
    node.moveToBottom();
    transformer.moveToTop();
    layer.draw();
    App.ui.showToast('⬇️ ส่งไปด้านหลังแล้ว');
  }

  function copyItem(itemId) {
    const target = itemId ? getItemById(itemId) : getSelectedItem();
    if (!target) {
      App.ui.showToast('คลิกเลือกโน้ตหรือเส้นวาดก่อนคัดลอก (Ctrl+C)');
      return false;
    }
    App.state.clipboard = clone(target);
    App.state.pasteCount = 0;
    App.ui.showToast('📋 คัดลอกแล้ว (กด Ctrl+V เพื่อวาง)');
    return true;
  }

  function deleteById(id, label = 'ลบรายการ', actionCode = 'DELETE_ITEM') {
    if (App.state.isLocked) return;
    const target = getItemById(id);
    if (!target) return;
    const snap = clone(target);
    applyRemoteDelete(id);
    App.history.push({ type: 'delete', before: [snap], after: null, label });
    App.backend.deleteItem(id, actionCode);
  }

  function cutItem(itemId) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว');
      return false;
    }
    const target = itemId ? getItemById(itemId) : getSelectedItem();
    if (!target) {
      App.ui.showToast('คลิกเลือกโน้ตหรือเส้นวาดก่อนตัด (Ctrl+X)');
      return false;
    }
    App.state.clipboard = clone(target);
    App.state.pasteCount = 0;
    deleteById(target.id, 'ตัดรายการ', 'CUT_ITEM');
    App.ui.showToast('✂️ ตัดรายการแล้ว (กด Ctrl+V เพื่อวาง)');
    return true;
  }

  function getStrokeCenter(item) {
    const pts = item.points || [];
    if (!pts.length) return { x: item.x || 0, y: item.y || 0 };
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      if (pts[i] < minX) minX = pts[i];
      if (pts[i] > maxX) maxX = pts[i];
      if (pts[i + 1] < minY) minY = pts[i + 1];
      if (pts[i + 1] > maxY) maxY = pts[i + 1];
    }
    return {
      x: (minX + maxX) / 2 + (item.x || 0),
      y: (minY + maxY) / 2 + (item.y || 0),
    };
  }

  function pasteItem(targetWorldPos = null, actionCode = 'PASTE_ITEM', actionLabel = 'วางวัตถุ') {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว');
      return false;
    }
    if (!App.state.clipboard) {
      App.ui.showToast('ยังไม่มีรายการที่คัดลอก (กด Ctrl+C ที่วัตถุก่อน)');
      return false;
    }

    const src = clone(App.state.clipboard);
    const now = Date.now();
    const prefix = src.type === 'stroke' ? 'stroke_' : 'note_';
    const id = prefix + now + '_' + Math.random().toString(36).substring(2, 6);

    let nextX = src.x || 0;
    let nextY = src.y || 0;

    if (targetWorldPos) {
      if (src.type === 'note') {
        nextX = Math.round(targetWorldPos.x - 85);
        nextY = Math.round(targetWorldPos.y - 75);
      } else {
        const center = getStrokeCenter(src);
        nextX = Math.round((src.x || 0) + (targetWorldPos.x - center.x));
        nextY = Math.round((src.y || 0) + (targetWorldPos.y - center.y));
      }
    } else {
      App.state.pasteCount = (App.state.pasteCount || 0) + 1;
      const offset = 28 * App.state.pasteCount;
      nextX = Math.round((src.x || 0) + offset);
      nextY = Math.round((src.y || 0) + offset);
    }

    const item = {
      ...src,
      id,
      author: App.state.nickname,
      updatedBy: App.state.nickname,
      createdAt: now,
      updatedAt: now,
      lastAction: actionLabel,
      x: nextX,
      y: nextY,
    };

    if (item.type === 'note') renderNoteNode(item);
    else renderStrokeNode(item);

    const newNode = layer.findOne('#' + id);
    if (newNode && App.state.tool === 'select') {
      transformer.nodes([newNode]);
      App.ui.updateDeleteBtn(true);
    }

    App.history.push({ type: 'add', before: null, after: item, label: actionLabel });
    App.backend.saveItem(item, actionCode);
    App.ui.showToast(actionCode === 'DUPLICATE_ITEM' ? '📑 ทำซ้ำวัตถุแล้ว' : '📋 วางลงกระดานแล้ว');
    return true;
  }

  function duplicateItem(itemId) {
    const target = itemId ? getItemById(itemId) : getSelectedItem();
    if (!target) {
      App.ui.showToast('คลิกเลือกโน้ตหรือเส้นวาดก่อนทำซ้ำ');
      return false;
    }
    App.state.clipboard = clone(target);
    App.state.pasteCount = 0;
    return pasteItem(null, 'DUPLICATE_ITEM', 'ทำซ้ำวัตถุ');
  }

  function deleteSelected() {
    if (App.state.isLocked) return;
    const nodes = transformer.nodes();
    if (!nodes.length) return;
    const removedSnaps = [];
    nodes.forEach((node) => {
      const id = node.id();
      const snap = getItemById(id);
      if (snap) removedSnaps.push(clone(snap));
      node.destroy();
      App.backend.deleteItem(id);
    });
    if (removedSnaps.length) {
      App.history.push({ type: 'delete', before: removedSnaps, after: null, label: 'ลบรายการ' });
    }
    transformer.nodes([]);
    App.ui.updateDeleteBtn(false);
    layer.draw();
    App.ui.showToast('ลบรายการที่เลือกแล้ว');
  }

  function dropRandomSticker(worldPos = null) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว');
      return;
    }
    App.ui.bumpAdaptiveTool('sticker');
    const memes = App.CONFIG.MEMES;
    const pick = memes[Math.floor(Math.random() * memes.length)];
    const x = worldPos ? Math.round(worldPos.x - 85) : undefined;
    const y = worldPos ? Math.round(worldPos.y - 75) : undefined;
    createStickyNote(pick, x, y, '#FBCFE8', App.state.nickname, 'สุ่มมีม');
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

  function triggerChaosBomb(worldPos = null) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒 ห้องหมดเวลาแล้ว');
      return;
    }
    App.ui.bumpAdaptiveTool('chaos');
    playChaosEffectOnly();
    App.backend.sendChaosShake();

    const splats = App.CONFIG.CHAOS_SPLATS;
    const splatText = splats[Math.floor(Math.random() * splats.length)];
    const x = worldPos ? Math.round(worldPos.x - 85) : undefined;
    const y = worldPos ? Math.round(worldPos.y - 75) : undefined;
    createStickyNote(splatText, x, y, '#FECDD3', App.state.nickname, 'ปล่อยไอเทมป่วน');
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
    getZoomPercent,
    resetViewport,
    addStickyNote: createStickyNote,
    openEditNoteModal,
    loadItems,
    applyLocalSnapshot,
    applyRemoteUpsert,
    applyRemoteDelete,
    refreshToolInteractivity,
    getItemById,
    getSelectedItem,
    changeItemColor,
    bringToFront,
    sendToBack,
    copyItem,
    cutItem,
    pasteItem,
    duplicateItem,
    deleteById,
    deleteSelected,
    dropRandomSticker,
    triggerChaosBomb,
    playChaosEffectOnly,
    exportBoard,
  };
})();
