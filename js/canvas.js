/**
 * canvas.js — กระดาน Konva แบบ Real-time (Multi-Layer วาดรูป, หัวแปรง/ลายเส้น, สเปรย์, ยางลบตามวง, โน้ต, สติกเกอร์, ป่วนบอร์ด)
 */
window.App = window.App || {};

App.canvas = (function () {
  let stage;
  let objectsLayer; // โน้ต, สติกเกอร์, ไอเทมป่วน
  let drawLayerMap = {}; // { [layerId]: Konva.Layer }
  let uiLayer; // Transformer + เอฟเฟกต์แตรลม
  let transformer;

  let isDrawing = false;
  let currentLine = null;
  let currentSprayShape = null;
  let currentSprayDots = [];

  let isErasing = false;
  let currentEraserLine = null;
  let eraseBatch = [];
  let erasedIdsInStroke = new Set();

  let lastDist = 0;
  let lastCenter = null;

  function init() {
    stage = new Konva.Stage({
      container: 'canvas-container',
      width: window.innerWidth,
      height: window.innerHeight,
      draggable: true,
    });

    objectsLayer = new Konva.Layer();
    uiLayer = new Konva.Layer();

    stage.add(objectsLayer);
    stage.add(uiLayer);

    syncDrawLayers();

    transformer = new Konva.Transformer({
      borderStroke: '#6366f1',
      borderStrokeWidth: 2,
      anchorFill: '#ffffff',
      anchorStroke: '#6366f1',
      anchorStrokeWidth: 2,
      anchorSize: 10,
      anchorCornerRadius: 4,
      rotateAnchorOffset: 24,
      enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
    });
    uiLayer.add(transformer);

    window.addEventListener('resize', () => {
      stage.width(window.innerWidth);
      stage.height(window.innerHeight);
      App.presence.renderCursors();
    });

    bindStageEvents();
    updateZoomDisplay();
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function isDrawKonvaLayer(layer) {
    return layer && Object.values(drawLayerMap).includes(layer);
  }

  function ensureDrawLayer(layerId) {
    const id = layerId || 'layer_1';
    if (drawLayerMap[id]) return drawLayerMap[id];

    const lyr = new Konva.Layer();
    drawLayerMap[id] = lyr;
    stage.add(lyr);

    if (!App.state.drawLayers.some((l) => l.id === id)) {
      App.state.drawLayers.push({
        id,
        name: `Layer ${App.state.drawLayers.length + 1}`,
        visible: true,
        opacity: 1,
      });
    }
    syncDrawLayers();
    return lyr;
  }

  function syncDrawLayers() {
    if (!stage) return;
    const desiredIds = new Set(App.state.drawLayers.map((l) => l.id));

    // ลบ Konva Layer ที่ถูกลบออกไปแล้ว
    Object.keys(drawLayerMap).forEach((id) => {
      if (!desiredIds.has(id)) {
        drawLayerMap[id].destroy();
        delete drawLayerMap[id];
      }
    });

    objectsLayer.zIndex(0);
    App.state.drawLayers.forEach((meta, idx) => {
      if (!drawLayerMap[meta.id]) {
        const lyr = new Konva.Layer();
        drawLayerMap[meta.id] = lyr;
        stage.add(lyr);
      }
      const konvaLyr = drawLayerMap[meta.id];
      konvaLyr.visible(meta.visible !== false);
      konvaLyr.opacity(meta.opacity ?? 1);
      konvaLyr.zIndex(idx + 1);
      konvaLyr.batchDraw();
    });

    uiLayer.moveToTop();
    uiLayer.batchDraw();
  }

  function getActiveLayerMeta() {
    const layers = App.state.drawLayers;
    return layers.find((l) => l.id === App.state.activeDrawLayerId) || layers[0];
  }

  function findNodeById(id) {
    if (!id) return null;
    const obj = objectsLayer.findOne('#' + id);
    if (obj) return obj;
    for (const lyr of Object.values(drawLayerMap)) {
      const found = lyr.findOne('#' + id);
      if (found) return found;
    }
    return null;
  }

  function getRelativePos() {
    const pointer = stage.getPointerPosition();
    if (!pointer) return null;
    const transform = stage.getAbsoluteTransform().copy();
    transform.invert();
    return transform.point(pointer);
  }

  function worldToScreen(x, y) {
    if (!stage) return null;
    return stage.getAbsoluteTransform().point({ x, y });
  }

  function getZoomPercent() {
    return stage ? Math.round(stage.scaleX() * 100) : 100;
  }

  function updateZoomDisplay() {
    const el = document.getElementById('zoom-reset-btn');
    if (el) el.textContent = `${getZoomPercent()}%`;
  }

  function updateEraserCursor(clientX, clientY, visible) {
    const ring = document.getElementById('eraser-cursor');
    if (!ring) return;

    const shouldShow =
      visible &&
      App.state.tool === 'eraser' &&
      App.state.eraserMode === 'brush' &&
      !App.state.isLocked;

    if (!shouldShow || clientX == null || clientY == null) {
      ring.classList.add('hidden');
      return;
    }

    const sizePx = Math.max(8, App.state.eraserSize * (stage ? stage.scaleX() : 1));
    ring.style.width = `${sizePx}px`;
    ring.style.height = `${sizePx}px`;
    ring.style.left = `${clientX}px`;
    ring.style.top = `${clientY}px`;
    ring.classList.remove('hidden');
  }

  function resetViewport() {
    if (!stage) return;
    stage.to({
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      duration: 0.22,
      easing: Konva.Easings.EaseOut,
      onUpdate: () => {
        updateZoomDisplay();
        App.presence.renderCursors();
      },
      onFinish: () => {
        updateZoomDisplay();
        App.presence.renderCursors();
      },
    });
    App.ui.showToast('🔍', 'รีเซ็ตมุมมองเป็น 100% แล้ว');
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
    while (
      node &&
      node.getParent &&
      node.getParent() !== objectsLayer &&
      !isDrawKonvaLayer(node.getParent())
    ) {
      node = node.getParent();
    }
    if (!node || node === transformer) {
      return transformer.nodes()[0] || null;
    }
    return node.id() ? node : null;
  }

  function setSelectedItem(id) {
    App.state.selectedItemId = id || null;
    if (!id) {
      transformer.nodes([]);
      App.ui.updateDeleteBtn(false);
      uiLayer.batchDraw();
      App.ui.renderSubpanel();
      return;
    }
    const node = findNodeById(id);
    const item = getItemById(id);
    if (node && item && !item.locked && !App.state.isLocked && item.type !== 'eraser_stroke') {
      transformer.nodes([node]);
      App.ui.updateDeleteBtn(true);
    } else {
      transformer.nodes([]);
      App.ui.updateDeleteBtn(false);
    }
    uiLayer.batchDraw();
    App.ui.renderSubpanel();
  }

  function eraseObjectAtPointer() {
    if (App.state.isLocked) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const hit = stage.getIntersection(pointer);
    const node = resolveItemNodeFromTarget(hit);
    if (!node) return;

    const id = node.id();
    if (!id || erasedIdsInStroke.has(id)) return;
    const item = getItemById(id);
    if (!item || item.type === 'eraser_stroke') return;

    if (item.locked) {
      erasedIdsInStroke.add(id);
      App.ui.showToast('🔒', 'โน้ตนี้ถูกปักหมุด VIP ไว้ ลบไม่ได้');
      return;
    }

    erasedIdsInStroke.add(id);
    eraseBatch.push(clone(item));
    if (App.state.selectedItemId === id) {
      setSelectedItem(null);
    }
    const parentLayer = node.getLayer();
    node.destroy();
    parentLayer?.batchDraw();
    App.audio.playErase();
    App.backend.deleteItem(id, 'ERASE_ITEM');
  }

  function getDashArray(lineStyle, size) {
    const w = Math.max(2, size || 6);
    if (lineStyle === 'dashed') return [Math.max(8, w * 2.6), Math.max(6, w * 1.7)];
    if (lineStyle === 'dotted') return [0.1, Math.max(7, w * 2.1)];
    if (lineStyle === 'dashdot') return [Math.max(10, w * 3), Math.max(5, w * 1.5), 0.1, Math.max(5, w * 1.5)];
    return [];
  }

  function addSprayDots(pos) {
    if (currentSprayDots.length >= 900) return;
    const radius = Math.max(8, App.state.drawSize * 1.35);
    const count = Math.min(22, Math.max(8, Math.round(App.state.drawSize * 0.6)));
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * radius;
      currentSprayDots.push({
        x: Math.round((pos.x + Math.cos(angle) * dist) * 10) / 10,
        y: Math.round((pos.y + Math.sin(angle) * dist) * 10) / 10,
        r: Math.round((0.8 + Math.random() * Math.max(1.2, App.state.drawSize * 0.12)) * 10) / 10,
      });
    }
  }

  function bindStageEvents() {
    stage.on('dragmove', () => {
      App.presence.renderCursors();
    });

    stage.on('mouseleave', () => {
      updateEraserCursor(null, null, false);
    });

    stage.on('contextmenu', (e) => {
      e.evt.preventDefault();
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        document.activeElement.blur();
      }
      isDrawing = false;
      isErasing = false;
      updateEraserCursor(null, null, false);

      const worldPos = getRelativePos();
      let targetNode = resolveItemNodeFromTarget(e.target);
      if (!targetNode && stage.getPointerPosition()) {
        const prevStates = [];
        [objectsLayer, ...Object.values(drawLayerMap)].forEach((lyr) => {
          lyr.getChildren().forEach((n) => {
            if (n.name() !== 'eraser-stroke' && !n.listening()) {
              prevStates.push(n);
              n.listening(true);
            }
          });
        });
        const hit = stage.getIntersection(stage.getPointerPosition());
        targetNode = resolveItemNodeFromTarget(hit);
        prevStates.forEach((n) => n.listening(false));
      }

      const itemId = targetNode ? targetNode.id() : null;
      if (itemId && !App.state.isLocked && App.state.tool === 'select') {
        setSelectedItem(itemId);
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
      App.colorWheel?.close();
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        document.activeElement.blur();
      }

      if (e.evt.button === 2) return;

      if (e.evt.touches && e.evt.touches.length > 1) {
        isDrawing = false;
        isErasing = false;
        updateEraserCursor(null, null, false);
        return;
      }

      if (e.target === stage) {
        setSelectedItem(null);
      }

      if (App.state.isLocked) return;

      const pos = getRelativePos();
      if (!pos) return;

      const tool = App.state.tool;
      if (tool === 'draw') {
        const layerMeta = getActiveLayerMeta();
        if (layerMeta && layerMeta.visible === false) {
          App.ui.showToast('👁️', `${layerMeta.name} ถูกซ่อนอยู่ กดเปิดตาในเมนู Layer ก่อนวาด`);
          return;
        }
        const activeKonvaLyr = ensureDrawLayer(layerMeta?.id || 'layer_1');
        isDrawing = true;

        if (App.state.brushHead === 'spray') {
          currentSprayDots = [];
          addSprayDots(pos);
          currentSprayShape = new Konva.Shape({
            listening: false,
            sceneFunc: (ctx) => {
              ctx.fillStyle = App.state.drawColor;
              ctx.beginPath();
              for (const d of currentSprayDots) {
                ctx.moveTo(d.x + d.r, d.y);
                ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
              }
              ctx.fill();
            },
          });
          activeKonvaLyr.add(currentSprayShape);
          activeKonvaLyr.batchDraw();
        } else {
          const head = App.state.brushHead;
          const style = App.state.lineStyle;
          const size = App.state.drawSize;
          const color = App.state.drawColor;
          const isMarker = head === 'marker';
          const isNeon = head === 'neon';

          currentLine = new Konva.Line({
            stroke: color,
            strokeWidth: isMarker ? Math.max(10, size * 1.8) : size,
            opacity: isMarker ? 0.42 : 1,
            globalCompositeOperation: 'source-over',
            lineCap: style === 'dotted' ? 'round' : isMarker ? 'square' : 'round',
            lineJoin: 'round',
            tension: 0.45,
            dash: getDashArray(style, isMarker ? Math.max(10, size * 1.8) : size),
            shadowColor: isNeon ? color : undefined,
            shadowBlur: isNeon ? Math.max(10, size * 1.8) : 0,
            shadowOpacity: isNeon ? 0.95 : 0,
            points: [pos.x, pos.y],
            listening: false,
          });
          activeKonvaLyr.add(currentLine);
          activeKonvaLyr.batchDraw();
        }
      } else if (tool === 'eraser') {
        const pt = e.evt.touches ? e.evt.touches[0] : e.evt;
        if (pt) updateEraserCursor(pt.clientX, pt.clientY, true);

        if (App.state.eraserMode === 'brush') {
          const layerMeta = getActiveLayerMeta();
          if (layerMeta && layerMeta.visible === false) {
            App.ui.showToast('👁️', `${layerMeta.name} ถูกซ่อนอยู่ กดเปิดตาในเมนู Layer ก่อนลบ`);
            return;
          }
          isErasing = true;
          const activeKonvaLyr = ensureDrawLayer(layerMeta?.id || 'layer_1');
          currentEraserLine = new Konva.Line({
            stroke: '#000000',
            strokeWidth: App.state.eraserSize,
            globalCompositeOperation: 'destination-out',
            lineCap: 'round',
            lineJoin: 'round',
            tension: 0.35,
            points: [pos.x, pos.y],
            listening: false,
          });
          activeKonvaLyr.add(currentEraserLine);
          activeKonvaLyr.batchDraw();
        } else {
          isErasing = true;
          eraseBatch = [];
          erasedIdsInStroke = new Set();
          eraseObjectAtPointer();
        }
      } else if (tool === 'note' && e.target === stage) {
        const item = createStickyNote('แตะ 2 ครั้งเพื่อพิมพ์...', pos.x - 95, pos.y - 80);
        App.ui.setTool('select');
        if (item) {
          setSelectedItem(item.id);
          App.ui.openNoteEditor(item.id);
        }
      } else if (tool === 'sticker' && e.target === stage) {
        createSticker(App.state.selectedSticker, pos.x, pos.y);
      } else if (tool === 'chaos') {
        triggerChaos(pos.x, pos.y, App.state.selectedChaos);
      }
    });

    stage.on('mousemove touchmove', (e) => {
      const touches = e.evt.touches;
      if (touches && touches.length === 2) {
        e.evt.preventDefault();
        updateEraserCursor(null, null, false);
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

        const scale = Math.max(0.25, Math.min(3.5, stage.scaleX() * (dist / lastDist)));
        stage.scale({ x: scale, y: scale });

        const dx = newCenter.x - lastCenter.x;
        const dy = newCenter.y - lastCenter.y;
        stage.position({
          x: newCenter.x - pointTo.x * scale + dx,
          y: newCenter.y - pointTo.y * scale + dy,
        });

        lastDist = dist;
        lastCenter = newCenter;
        updateZoomDisplay();
        App.presence.renderCursors();
        return;
      }

      const pt = touches ? touches[0] : e.evt;
      if (pt) {
        updateEraserCursor(pt.clientX, pt.clientY, true);
      }

      const pos = getRelativePos();
      if (pos) {
        App.backend.sendCursor(pos.x, pos.y);
      }

      if (isErasing && App.state.tool === 'eraser') {
        if (App.state.eraserMode === 'brush' && currentEraserLine && pos) {
          currentEraserLine.points(currentEraserLine.points().concat([pos.x, pos.y]));
          currentEraserLine.getLayer()?.batchDraw();
        } else if (App.state.eraserMode === 'object') {
          eraseObjectAtPointer();
        }
        return;
      }

      if (!isDrawing || App.state.tool !== 'draw' || !pos) return;
      if (currentSprayShape) {
        addSprayDots(pos);
        currentSprayShape.getLayer()?.batchDraw();
      } else if (currentLine) {
        currentLine.points(currentLine.points().concat([pos.x, pos.y]));
        currentLine.getLayer()?.batchDraw();
      }
    });

    stage.on('mouseup touchend', () => {
      lastDist = 0;
      lastCenter = null;

      if (isErasing) {
        isErasing = false;
        if (App.state.eraserMode === 'brush' && currentEraserLine) {
          const pts = currentEraserLine.points();
          const lyr = currentEraserLine.getLayer();
          currentEraserLine.destroy();
          currentEraserLine = null;

          if (pts.length >= 2 && !App.state.isLocked) {
            const now = Date.now();
            const layerId = getActiveLayerMeta()?.id || 'layer_1';
            const finalPts =
              pts.length === 2
                ? [Math.round(pts[0] * 10) / 10, Math.round(pts[1] * 10) / 10, Math.round((pts[0] + 0.1) * 10) / 10, Math.round((pts[1] + 0.1) * 10) / 10]
                : pts.map((v) => Math.round(v * 10) / 10);

            const item = {
              id: 'eraser_' + now + '_' + Math.random().toString(36).substring(2, 6),
              type: 'eraser_stroke',
              layerId,
              author: App.state.nickname,
              updatedBy: App.state.nickname,
              createdAt: now,
              updatedAt: now,
              lastAction: 'ลบตามวงยางลบ',
              points: finalPts,
              strokeWidth: App.state.eraserSize,
              x: 0,
              y: 0,
              rotation: 0,
              scaleX: 1,
              scaleY: 1,
            };
            renderEraserStrokeNode(item);
            App.audio.playErase();
            App.history.push({ type: 'add', before: null, after: item, label: 'ลบตามวงยางลบ' });
            App.backend.saveItem(item, 'ERASE_BRUSH');
          } else {
            lyr?.batchDraw();
          }
        } else if (eraseBatch.length > 0) {
          App.history.push({
            type: 'delete',
            before: eraseBatch,
            after: null,
            label: `ลบทั้งชิ้น (${eraseBatch.length} ชิ้น)`,
          });
        }
        eraseBatch = [];
        erasedIdsInStroke = new Set();
      }

      if (isDrawing) {
        isDrawing = false;
        const layerId = getActiveLayerMeta()?.id || 'layer_1';
        const now = Date.now();

        if (currentSprayShape) {
          const lyr = currentSprayShape.getLayer();
          const dots = currentSprayDots.slice();
          currentSprayShape.destroy();
          currentSprayShape = null;
          currentSprayDots = [];

          if (dots.length && !App.state.isLocked) {
            const item = {
              id: 'stroke_' + now + '_' + Math.random().toString(36).substring(2, 6),
              type: 'stroke',
              layerId,
              brushHead: 'spray',
              lineStyle: 'solid',
              author: App.state.nickname,
              updatedBy: App.state.nickname,
              createdAt: now,
              updatedAt: now,
              lastAction: 'พ่นสเปรย์',
              sprayDots: dots,
              strokeColor: App.state.drawColor,
              strokeWidth: App.state.drawSize,
              x: 0,
              y: 0,
              rotation: 0,
              scaleX: 1,
              scaleY: 1,
            };
            renderStrokeNode(item);
            App.history.push({ type: 'add', before: null, after: item, label: 'พ่นสเปรย์' });
            App.backend.saveItem(item, 'COMMIT_STROKE');
          } else {
            lyr?.batchDraw();
          }
        } else if (currentLine) {
          const lyr = currentLine.getLayer();
          const pts = currentLine.points();
          currentLine.destroy();
          currentLine = null;

          if (pts.length >= 2 && !App.state.isLocked) {
            const head = App.state.brushHead;
            const style = App.state.lineStyle;
            const size = App.state.drawSize;
            const finalPts =
              pts.length === 2
                ? [Math.round(pts[0] * 10) / 10, Math.round(pts[1] * 10) / 10, Math.round((pts[0] + 0.1) * 10) / 10, Math.round((pts[1] + 0.1) * 10) / 10]
                : pts.map((v) => Math.round(v * 10) / 10);

            const headMeta = App.CONFIG.BRUSH_HEADS.find((b) => b.id === head);
            const item = {
              id: 'stroke_' + now + '_' + Math.random().toString(36).substring(2, 6),
              type: 'stroke',
              layerId,
              brushHead: head,
              lineStyle: style,
              author: App.state.nickname,
              updatedBy: App.state.nickname,
              createdAt: now,
              updatedAt: now,
              lastAction: `วาดเส้น (${headMeta ? headMeta.label : 'ปากกา'})`,
              points: finalPts,
              strokeColor: App.state.drawColor,
              strokeWidth: head === 'marker' ? Math.max(10, size * 1.8) : size,
              x: 0,
              y: 0,
              rotation: 0,
              scaleX: 1,
              scaleY: 1,
            };
            renderStrokeNode(item);
            App.history.push({ type: 'add', before: null, after: item, label: item.lastAction });
            App.backend.saveItem(item, 'COMMIT_STROKE');
          } else {
            lyr?.batchDraw();
          }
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
      const newScale = Math.max(0.25, Math.min(3.5, e.evt.deltaY < 0 ? oldScale * scaleBy : oldScale / scaleBy));
      stage.scale({ x: newScale, y: newScale });
      stage.position({
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale,
      });
      updateZoomDisplay();
      updateEraserCursor(e.evt.clientX, e.evt.clientY, true);
      App.presence.renderCursors();
    });
  }

  function attachTransformListeners(node, itemId, actionLabel, actionCode) {
    let beforeSnap = null;
    const captureStart = () => {
      const current = getItemById(itemId);
      beforeSnap = current ? clone(current) : null;
    };

    const commitTransform = () => {
      const current = getItemById(itemId);
      if (!current) return;
      const nextX = Math.round(node.x());
      const nextY = Math.round(node.y());
      const nextRot = Math.round(node.rotation() * 10) / 10;
      const nextSX = Math.round(node.scaleX() * 100) / 100;
      const nextSY = Math.round(node.scaleY() * 100) / 100;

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
        lastAction: actionLabel,
      };
      if (beforeSnap) {
        App.history.push({ type: 'update', before: beforeSnap, after: updated, label: actionLabel });
        beforeSnap = null;
      }
      App.backend.saveItem(updated, actionCode);
    };

    node.on('dragstart', captureStart);
    node.on('transformstart', captureStart);
    node.on('dragend', commitTransform);
    node.on('transformend', commitTransform);
  }

  function renderNoteNode(item, animate = false) {
    const noteW = 190;
    const noteH = 160;
    const isSelect = App.state.tool === 'select';
    const isObjEraser = App.state.tool === 'eraser' && App.state.eraserMode === 'object';
    const canDrag = isSelect && !App.state.isLocked && !item.locked;

    const group = new Konva.Group({
      id: item.id,
      x: item.x ?? 0,
      y: item.y ?? 0,
      rotation: item.rotation ?? 0,
      scaleX: item.scaleX ?? 1,
      scaleY: item.scaleY ?? 1,
      draggable: canDrag,
      listening: isSelect || isObjEraser,
      name: 'sticky-note',
    });

    const rect = new Konva.Rect({
      name: 'note-bg',
      width: noteW,
      height: noteH,
      fill: item.bgColor || '#fef08a',
      cornerRadius: 16,
      shadowColor: 'rgba(0,0,0,0.16)',
      shadowBlur: 14,
      shadowOffset: { x: 0, y: 6 },
    });

    const bodyText = new Konva.Text({
      name: 'note-body',
      text: item.text || '',
      x: 14,
      y: 16,
      width: noteW - 28,
      height: noteH - 46,
      fontSize: 14,
      fontFamily: 'Prompt, Noto Sans Thai, sans-serif',
      fill: '#18181b',
      lineHeight: 1.45,
      ellipsis: true,
    });

    const authorTag = new Konva.Text({
      name: 'note-author',
      text: `— ${item.author || 'ผู้มาเยือน'}`,
      x: 14,
      y: noteH - 24,
      width: noteW - 28,
      fontSize: 11,
      fontFamily: 'Prompt, Noto Sans Thai, sans-serif',
      fill: 'rgba(24,24,27,0.58)',
      ellipsis: true,
    });

    const pinIcon = new Konva.Text({
      name: 'note-pin',
      x: noteW - 28,
      y: 8,
      text: '📌',
      fontSize: 16,
      visible: !!item.locked,
    });

    group.add(rect, bodyText, authorTag, pinIcon);
    objectsLayer.add(group);

    if (animate) {
      group.scale({ x: (item.scaleX ?? 1) * 0.72, y: (item.scaleY ?? 1) * 0.72 });
      group.opacity(0);
      group.to({
        scaleX: item.scaleX ?? 1,
        scaleY: item.scaleY ?? 1,
        opacity: 1,
        duration: 0.2,
        easing: Konva.Easings.BackEaseOut,
      });
    } else {
      objectsLayer.batchDraw();
    }

    group.on('click tap', (e) => {
      if (e.evt.button === 2) return;
      if (App.state.isLocked || App.state.tool !== 'select') return;
      e.cancelBubble = true;
      setSelectedItem(item.id);
    });

    group.on('dblclick dbltap', (e) => {
      if (App.state.isLocked || App.state.tool !== 'select') return;
      e.cancelBubble = true;
      App.ui.openNoteEditor(item.id);
    });

    attachTransformListeners(group, item.id, 'ย้าย/ปรับขนาดโน้ต', 'COMMIT_MOVE');
  }

  function renderSprayStrokeNode(item, targetLayer) {
    const isSelect = App.state.tool === 'select';
    const isObjEraser = App.state.tool === 'eraser' && App.state.eraserMode === 'object';
    const dots = item.sprayDots || [];

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const d of dots) {
      if (d.x - d.r < minX) minX = d.x - d.r;
      if (d.x + d.r > maxX) maxX = d.x + d.r;
      if (d.y - d.r < minY) minY = d.y - d.r;
      if (d.y + d.r > maxY) maxY = d.y + d.r;
    }
    if (!Number.isFinite(minX)) { minX = 0; maxX = 10; minY = 0; maxY = 10; }

    const shape = new Konva.Shape({
      id: item.id,
      x: item.x ?? 0,
      y: item.y ?? 0,
      rotation: item.rotation ?? 0,
      scaleX: item.scaleX ?? 1,
      scaleY: item.scaleY ?? 1,
      draggable: isSelect && !App.state.isLocked,
      listening: isSelect || isObjEraser,
      name: 'stroke-line',
      sceneFunc: (ctx) => {
        ctx.fillStyle = shape.getAttr('sprayColor') || item.strokeColor || '#ef4444';
        ctx.beginPath();
        for (const d of dots) {
          ctx.moveTo(d.x + d.r, d.y);
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        }
        ctx.fill();
      },
      hitFunc: (ctx, shp) => {
        ctx.beginPath();
        ctx.rect(minX - 6, minY - 6, maxX - minX + 12, maxY - minY + 12);
        ctx.closePath();
        ctx.fillStrokeShape(shp);
      },
    });
    shape.setAttr('sprayColor', item.strokeColor || '#ef4444');
    shape.getSelfRect = () => ({ x: minX, y: minY, width: maxX - minX, height: maxY - minY });

    targetLayer.add(shape);
    targetLayer.batchDraw();

    shape.on('click tap', (e) => {
      if (e.evt.button === 2) return;
      if (App.state.isLocked || App.state.tool !== 'select') return;
      e.cancelBubble = true;
      setSelectedItem(item.id);
    });

    attachTransformListeners(shape, item.id, 'ย้าย/ปรับขนาดสเปรย์', 'COMMIT_MOVE_STROKE');
  }

  function renderStrokeNode(item) {
    const targetLayer = ensureDrawLayer(item.layerId || 'layer_1');

    if (item.brushHead === 'spray' && Array.isArray(item.sprayDots)) {
      renderSprayStrokeNode(item, targetLayer);
      return;
    }

    const isSelect = App.state.tool === 'select';
    const isObjEraser = App.state.tool === 'eraser' && App.state.eraserMode === 'object';
    const head = item.brushHead || 'pen';
    const style = item.lineStyle || 'solid';
    const size = item.strokeWidth || 6;
    const color = item.strokeColor || '#ef4444';
    const isMarker = head === 'marker';
    const isNeon = head === 'neon';

    const line = new Konva.Line({
      id: item.id,
      points: item.points || [],
      stroke: color,
      strokeWidth: size,
      opacity: isMarker ? 0.42 : 1,
      x: item.x ?? 0,
      y: item.y ?? 0,
      rotation: item.rotation ?? 0,
      scaleX: item.scaleX ?? 1,
      scaleY: item.scaleY ?? 1,
      globalCompositeOperation: 'source-over',
      lineCap: style === 'dotted' ? 'round' : isMarker ? 'square' : 'round',
      lineJoin: 'round',
      tension: 0.45,
      dash: getDashArray(style, size),
      shadowColor: isNeon ? color : undefined,
      shadowBlur: isNeon ? Math.max(10, size * 1.8) : 0,
      shadowOpacity: isNeon ? 0.95 : 0,
      hitStrokeWidth: 18,
      draggable: isSelect && !App.state.isLocked,
      listening: isSelect || isObjEraser,
      name: 'stroke-line',
    });

    targetLayer.add(line);
    targetLayer.batchDraw();

    line.on('click tap', (e) => {
      if (e.evt.button === 2) return;
      if (App.state.isLocked || App.state.tool !== 'select') return;
      e.cancelBubble = true;
      setSelectedItem(item.id);
    });

    attachTransformListeners(line, item.id, 'ย้าย/ปรับขนาดเส้น', 'COMMIT_MOVE_STROKE');
  }

  function renderEraserStrokeNode(item) {
    const targetLayer = ensureDrawLayer(item.layerId || 'layer_1');
    const line = new Konva.Line({
      id: item.id,
      points: item.points || [],
      stroke: '#000000',
      strokeWidth: item.strokeWidth || 24,
      x: item.x ?? 0,
      y: item.y ?? 0,
      rotation: item.rotation ?? 0,
      scaleX: item.scaleX ?? 1,
      scaleY: item.scaleY ?? 1,
      globalCompositeOperation: 'destination-out',
      lineCap: 'round',
      lineJoin: 'round',
      tension: 0.35,
      draggable: false,
      listening: false,
      name: 'eraser-stroke',
    });

    targetLayer.add(line);
    targetLayer.batchDraw();
  }

  function renderStickerNode(item, animate = false) {
    const isSelect = App.state.tool === 'select';
    const isObjEraser = App.state.tool === 'eraser' && App.state.eraserMode === 'object';
    const sticker = new Konva.Text({
      id: item.id,
      x: item.x ?? 0,
      y: item.y ?? 0,
      text: item.emoji || '🔥',
      fontSize: item.fontSize || 54,
      rotation: item.rotation ?? 0,
      scaleX: item.scaleX ?? 1,
      scaleY: item.scaleY ?? 1,
      draggable: isSelect && !App.state.isLocked,
      listening: isSelect || isObjEraser,
      shadowColor: 'rgba(0,0,0,0.2)',
      shadowBlur: 8,
      shadowOffset: { x: 0, y: 4 },
      name: 'meme-sticker',
    });

    objectsLayer.add(sticker);

    if (animate) {
      sticker.scale({ x: 0.5, y: 0.5 });
      sticker.to({
        scaleX: item.scaleX ?? 1,
        scaleY: item.scaleY ?? 1,
        duration: 0.22,
        easing: Konva.Easings.BackEaseOut,
      });
    } else {
      objectsLayer.batchDraw();
    }

    sticker.on('click tap', (e) => {
      if (e.evt.button === 2) return;
      if (App.state.isLocked || App.state.tool !== 'select') return;
      e.cancelBubble = true;
      setSelectedItem(item.id);
    });

    attachTransformListeners(sticker, item.id, 'ย้าย/ปรับขนาดสติกเกอร์', 'COMMIT_MOVE');
  }

  function renderChaosNode(item, animate = false) {
    const isSelect = App.state.tool === 'select';
    const isObjEraser = App.state.tool === 'eraser' && App.state.eraserMode === 'object';
    const group = new Konva.Group({
      id: item.id,
      x: item.x ?? 0,
      y: item.y ?? 0,
      rotation: item.rotation ?? 0,
      scaleX: item.scaleX ?? 1,
      scaleY: item.scaleY ?? 1,
      draggable: isSelect && !App.state.isLocked,
      listening: isSelect || isObjEraser,
      name: 'chaos-item',
    });

    if (item.chaosType === 'egg') {
      (item.lobes || []).forEach((l) => {
        group.add(new Konva.Circle({ x: l.dx, y: l.dy, radius: l.r, fill: '#fefce8', opacity: 0.94 }));
      });
      group.add(new Konva.Circle({ x: 0, y: 0, radius: 22, fill: '#fefce8' }));
      group.add(
        new Konva.Circle({
          x: 2,
          y: -2,
          radius: 13,
          fill: '#f59e0b',
          shadowColor: 'rgba(217,119,6,0.5)',
          shadowBlur: 6,
        })
      );
      group.add(new Konva.Circle({ x: -3, y: -6, radius: 3.5, fill: '#fef3c7', opacity: 0.85 }));
    } else {
      const color = item.color || '#ef4444';
      group.add(new Konva.Circle({ x: 0, y: 0, radius: item.centerRadius || 26, fill: color, opacity: 0.88 }));
      (item.dots || []).forEach((d) => {
        group.add(new Konva.Circle({ x: d.dx, y: d.dy, radius: d.r, fill: color, opacity: 0.85 }));
      });
    }

    objectsLayer.add(group);

    if (animate) {
      group.scale({ x: 0.25, y: 0.25 });
      group.to({
        scaleX: item.scaleX ?? 1,
        scaleY: item.scaleY ?? 1,
        duration: 0.18,
        easing: Konva.Easings.BackEaseOut,
      });
    } else {
      objectsLayer.batchDraw();
    }

    group.on('click tap', (e) => {
      if (e.evt.button === 2) return;
      if (App.state.isLocked || App.state.tool !== 'select') return;
      e.cancelBubble = true;
      setSelectedItem(item.id);
    });

    attachTransformListeners(group, item.id, 'ย้ายไอเทมป่วน', 'COMMIT_MOVE');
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
      App.ui.showToast('🔒', 'ห้องหมดเวลาแล้ว ไม่สามารถเพิ่มโน้ตได้');
      return null;
    }
    const now = Date.now();
    const id = 'note_' + now + '_' + Math.random().toString(36).substring(2, 6);
    const posX = x ?? Math.round((window.innerWidth / 2 - 95 + (Math.random() - 0.5) * 160 - stage.x()) / stage.scaleX());
    const posY = y ?? Math.round((window.innerHeight / 2 - 80 + (Math.random() - 0.5) * 140 - stage.y()) / stage.scaleY());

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
      locked: false,
      x: posX,
      y: posY,
      rotation: Math.round((Math.random() - 0.5) * 60) / 10,
      scaleX: 1,
      scaleY: 1,
    };

    renderNoteNode(item, true);
    App.audio.playPop();
    App.history.push({ type: 'add', before: null, after: item, label: actionLabel });
    App.backend.saveItem(item, 'ADD_NOTE');
    return item;
  }

  function createSticker(emoji = App.state.selectedSticker, worldX, worldY) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒', 'ห้องหมดเวลาแล้ว');
      return null;
    }
    const now = Date.now();
    const id = 'sticker_' + now + '_' + Math.random().toString(36).substring(2, 6);
    const posX = worldX != null
      ? Math.round(worldX - 28)
      : Math.round((window.innerWidth / 2 - 28 + (Math.random() - 0.5) * 160 - stage.x()) / stage.scaleX());
    const posY = worldY != null
      ? Math.round(worldY - 28)
      : Math.round((window.innerHeight / 2 - 28 + (Math.random() - 0.5) * 140 - stage.y()) / stage.scaleY());

    const item = {
      id,
      type: 'sticker',
      emoji,
      fontSize: 54,
      author: App.state.nickname,
      updatedBy: App.state.nickname,
      createdAt: now,
      updatedAt: now,
      lastAction: 'แปะสติกเกอร์',
      x: posX,
      y: posY,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
    };

    renderStickerNode(item, true);
    App.audio.playPop();
    App.history.push({ type: 'add', before: null, after: item, label: `แปะสติกเกอร์ ${emoji}` });
    App.backend.saveItem(item, 'ADD_STICKER');
    return item;
  }

  function playAirhornEffect(x, y) {
    App.audio.playAirhorn();
    const wrapper = document.getElementById('canvas-wrapper');
    if (wrapper) {
      wrapper.classList.remove('animate-shake');
      void wrapper.offsetWidth;
      wrapper.classList.add('animate-shake');
    }

    const cx = x ?? (window.innerWidth / 2 - stage.x()) / stage.scaleX();
    const cy = y ?? (window.innerHeight / 2 - stage.y()) / stage.scaleY();

    [0, 0.12].forEach((delay) => {
      setTimeout(() => {
        const ring = new Konva.Circle({
          x: cx,
          y: cy,
          radius: 16,
          stroke: '#f59e0b',
          strokeWidth: 6,
          opacity: 0.9,
          listening: false,
        });
        uiLayer.add(ring);
        ring.to({
          radius: 190,
          strokeWidth: 1,
          opacity: 0,
          duration: 0.65,
          easing: Konva.Easings.EaseOut,
          onFinish: () => ring.destroy(),
        });
      }, delay * 1000);
    });
  }

  function triggerChaos(worldX, worldY, mode = App.state.selectedChaos) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒', 'ห้องหมดเวลาแล้ว');
      return;
    }

    const cx = worldX != null
      ? Math.round(worldX)
      : Math.round((window.innerWidth / 2 + (Math.random() - 0.5) * 180 - stage.x()) / stage.scaleX());
    const cy = worldY != null
      ? Math.round(worldY)
      : Math.round((window.innerHeight / 2 + (Math.random() - 0.5) * 140 - stage.y()) / stage.scaleY());

    if (mode === 'airhorn') {
      playAirhornEffect(cx, cy);
      App.backend.sendChaosShake(cx, cy);
      App.ui.showToast('📢', 'ปู๊นนนน! กดแตรลมป่วนทั้งห้อง');
      return;
    }

    const now = Date.now();
    const id = 'chaos_' + now + '_' + Math.random().toString(36).substring(2, 6);
    let item;

    if (mode === 'egg') {
      App.audio.playSplat();
      const lobes = [];
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI * 2 * i) / 6 + Math.random() * 0.4;
        const dist = 12 + Math.random() * 14;
        lobes.push({
          dx: Math.round(Math.cos(angle) * dist),
          dy: Math.round(Math.sin(angle) * dist),
          r: Math.round(14 + Math.random() * 12),
        });
      }
      item = {
        id,
        type: 'chaos',
        chaosType: 'egg',
        lobes,
        author: App.state.nickname,
        updatedBy: App.state.nickname,
        createdAt: now,
        updatedAt: now,
        lastAction: 'ปาไข่',
        x: cx,
        y: cy,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      };
    } else {
      App.audio.playSplat();
      const colors = App.CONFIG.SPLAT_COLORS;
      const color = colors[Math.floor(Math.random() * colors.length)];
      const dots = [];
      for (let i = 0; i < 12; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 18 + Math.random() * 44;
        dots.push({
          dx: Math.round(Math.cos(angle) * dist),
          dy: Math.round(Math.sin(angle) * dist),
          r: Math.round(3 + Math.random() * 9),
        });
      }
      item = {
        id,
        type: 'chaos',
        chaosType: 'splat',
        color,
        centerRadius: Math.round(22 + Math.random() * 10),
        dots,
        author: App.state.nickname,
        updatedBy: App.state.nickname,
        createdAt: now,
        updatedAt: now,
        lastAction: 'สาดสี',
        x: cx,
        y: cy,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      };
    }

    renderChaosNode(item, true);
    App.history.push({ type: 'add', before: null, after: item, label: item.lastAction });
    App.backend.saveItem(item, 'ADD_CHAOS');
  }

  function renderNodeByType(item) {
    if (item.type === 'note') renderNoteNode(item);
    else if (item.type === 'stroke') renderStrokeNode(item);
    else if (item.type === 'eraser_stroke') renderEraserStrokeNode(item);
    else if (item.type === 'sticker') renderStickerNode(item);
    else if (item.type === 'chaos') renderChaosNode(item);
  }

  function loadItems(items) {
    setSelectedItem(null);
    objectsLayer.destroyChildren();
    Object.values(drawLayerMap).forEach((lyr) => lyr.destroyChildren());
    syncDrawLayers();
    (items || []).forEach((item) => renderNodeByType(item));
    objectsLayer.draw();
    Object.values(drawLayerMap).forEach((lyr) => lyr.draw());
  }

  function applyLocalSnapshot(item) {
    const existing = findNodeById(item.id);
    if (!existing) {
      renderNodeByType(item);
      return;
    }
    applyRemoteUpsert(item);
  }

  function applyRemoteUpsert(item) {
    const existing = findNodeById(item.id);
    if (!existing) {
      renderNodeByType(item);
      return;
    }
    if (existing.isDragging()) return;

    existing.position({ x: item.x ?? 0, y: item.y ?? 0 });
    existing.rotation(item.rotation ?? 0);
    existing.scale({ x: item.scaleX ?? 1, y: item.scaleY ?? 1 });

    if (item.type === 'note') {
      const textNode = existing.findOne('.note-body');
      if (textNode && textNode.text() !== item.text) textNode.text(item.text);
      const bgNode = existing.findOne('.note-bg');
      if (bgNode && item.bgColor && bgNode.fill() !== item.bgColor) bgNode.fill(item.bgColor);
      const pinNode = existing.findOne('.note-pin');
      if (pinNode) pinNode.visible(!!item.locked);
      existing.draggable(App.state.tool === 'select' && !App.state.isLocked && !item.locked);
      if (item.locked && App.state.selectedItemId === item.id) {
        setSelectedItem(null);
      }
      objectsLayer.batchDraw();
    } else if (item.type === 'stroke') {
      if (item.brushHead === 'spray') {
        if (item.strokeColor) existing.setAttr('sprayColor', item.strokeColor);
      } else if (item.strokeColor && existing.stroke() !== item.strokeColor) {
        existing.stroke(item.strokeColor);
        if (item.brushHead === 'neon') existing.shadowColor(item.strokeColor);
      }
      existing.getLayer()?.batchDraw();
    } else if (item.type === 'sticker') {
      if (item.emoji && existing.text() !== item.emoji) {
        existing.text(item.emoji);
      }
      objectsLayer.batchDraw();
    } else {
      existing.getLayer()?.batchDraw();
    }
  }

  function applyRemoteDelete(id) {
    const existing = findNodeById(id);
    if (existing) {
      if (App.state.selectedItemId === id) {
        setSelectedItem(null);
      }
      const parentLayer = existing.getLayer();
      existing.destroy();
      parentLayer?.batchDraw();
    }
  }

  function refreshToolInteractivity() {
    if (!stage || !objectsLayer) return;
    const tool = App.state.tool;
    const isSelect = tool === 'select';
    const isObjEraser = tool === 'eraser' && App.state.eraserMode === 'object';
    const isBrushEraser = tool === 'eraser' && App.state.eraserMode === 'brush';

    stage.draggable(isSelect);
    const container = document.getElementById('canvas-container');
    if (container) {
      container.style.cursor = isSelect
        ? 'grab'
        : isBrushEraser
          ? 'none'
          : isObjEraser
            ? 'cell'
            : 'crosshair';
    }
    if (!isBrushEraser) {
      updateEraserCursor(null, null, false);
    }

    if (!isSelect) {
      setSelectedItem(null);
    }

    objectsLayer.getChildren().forEach((node) => {
      const item = getItemById(node.id());
      node.listening(isSelect || isObjEraser);
      node.draggable(isSelect && !App.state.isLocked && !(item && item.locked));
    });

    Object.values(drawLayerMap).forEach((lyr) => {
      lyr.getChildren().forEach((node) => {
        if (node.name() === 'eraser-stroke') {
          node.listening(false);
          node.draggable(false);
        } else {
          node.listening(isSelect || isObjEraser);
          node.draggable(isSelect && !App.state.isLocked);
        }
      });
      lyr.batchDraw();
    });

    objectsLayer.batchDraw();
  }

  // ==================== LAYER MANAGEMENT API ====================
  function addDrawLayer() {
    if (App.state.isLocked) {
      App.ui.showToast('🔒', 'ห้องหมดเวลาแล้ว');
      return;
    }
    if (App.state.drawLayers.length >= 10) {
      App.ui.showToast('🗂️', 'สร้างได้สูงสุด 10 Layer ต่อห้อง');
      return;
    }
    const nextNum = App.state.drawLayers.length + 1;
    const id = 'layer_' + Date.now().toString(36) + '_' + nextNum;
    App.state.drawLayers.push({
      id,
      name: `Layer ${nextNum}`,
      visible: true,
      opacity: 1,
    });
    App.state.activeDrawLayerId = id;
    syncDrawLayers();
    App.backend.saveLayerConfig();
    App.ui.renderLayersPanel();
    App.ui.renderSubpanel();
    App.ui.showToast('🗂️', `เพิ่ม Layer ${nextNum} แล้ว`);
  }

  function selectDrawLayer(layerId) {
    App.state.activeDrawLayerId = layerId;
    App.ui.renderLayersPanel();
    App.ui.renderSubpanel();
  }

  function toggleLayerVisibility(layerId) {
    const meta = App.state.drawLayers.find((l) => l.id === layerId);
    if (!meta) return;
    meta.visible = meta.visible === false;
    syncDrawLayers();
    App.backend.saveLayerConfig();
    App.ui.renderLayersPanel();
  }

  function setLayerOpacity(layerId, opacity, commit = false) {
    const meta = App.state.drawLayers.find((l) => l.id === layerId);
    if (!meta) return;
    meta.opacity = Math.max(0.1, Math.min(1, Number(opacity)));
    syncDrawLayers();
    if (commit) {
      App.backend.saveLayerConfig();
    }
  }

  function moveDrawLayer(layerId, dir) {
    const arr = App.state.drawLayers;
    const idx = arr.findIndex((l) => l.id === layerId);
    if (idx < 0) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= arr.length) return;
    const [moved] = arr.splice(idx, 1);
    arr.splice(targetIdx, 0, moved);
    syncDrawLayers();
    App.backend.saveLayerConfig();
    App.ui.renderLayersPanel();
  }

  async function deleteDrawLayer(layerId) {
    if (App.state.isLocked) return;
    if (App.state.drawLayers.length <= 1) {
      App.ui.showToast('🗂️', 'ต้องมีอย่างน้อย 1 Layer');
      return;
    }
    const itemsInLayer = App.state.items.filter(
      (i) => (i.type === 'stroke' || i.type === 'eraser_stroke') && (i.layerId || 'layer_1') === layerId
    );
    for (const item of itemsInLayer) {
      await App.backend.deleteItem(item.id, 'DELETE_ITEM');
    }
    App.state.drawLayers = App.state.drawLayers.filter((l) => l.id !== layerId);
    if (App.state.activeDrawLayerId === layerId) {
      App.state.activeDrawLayerId = App.state.drawLayers[0].id;
    }
    syncDrawLayers();
    await App.backend.saveLayerConfig();
    App.ui.renderLayersPanel();
    App.ui.renderSubpanel();
    App.ui.showToast('🗑️', 'ลบ Layer เรียบร้อย');
  }

  function getItemById(id) {
    return id ? App.state.items.find((i) => i.id === id) || null : null;
  }

  function getSelectedItem() {
    return getItemById(App.state.selectedItemId);
  }

  function updateNote(id, { text, bgColor }) {
    if (App.state.isLocked) return;
    const current = getItemById(id);
    if (!current || current.type !== 'note') return;
    const beforeSnap = clone(current);

    const updated = {
      ...current,
      text: text ?? current.text,
      bgColor: bgColor ?? current.bgColor,
      updatedBy: App.state.nickname,
      updatedAt: Date.now(),
      lastAction: 'แก้ไขข้อความโน้ต',
    };
    applyRemoteUpsert(updated);
    App.audio.playPop();
    App.history.push({ type: 'update', before: beforeSnap, after: updated, label: 'แก้ไขโน้ต' });
    App.backend.saveItem(updated, 'UPDATE_NOTE');
  }

  function toggleNotePin(id) {
    if (App.state.isLocked) return;
    if (!App.state.isVip) {
      App.ui.openShopModal();
      App.ui.showToast('👑', 'อัปเกรด VIP เพื่อปลดล็อกการปักหมุดโน้ตห้ามลบ!');
      return false;
    }
    const current = getItemById(id);
    if (!current || current.type !== 'note') return false;
    const beforeSnap = clone(current);
    const nextLocked = !current.locked;
    const updated = {
      ...current,
      locked: nextLocked,
      updatedBy: App.state.nickname,
      updatedAt: Date.now(),
      lastAction: nextLocked ? 'ปักหมุดโน้ต' : 'ปลดหมุดโน้ต',
    };
    applyRemoteUpsert(updated);
    App.history.push({ type: 'update', before: beforeSnap, after: updated, label: updated.lastAction });
    App.backend.saveItem(updated, 'TOGGLE_PIN');
    App.ui.renderSubpanel();
    App.ui.showToast(nextLocked ? '📌' : '🔓', nextLocked ? 'ปักหมุดโน้ตเรียบร้อยแล้ว' : 'ปลดหมุดโน้ตแล้ว');
    return true;
  }

  function changeItemColor(id, colorObj) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒', 'ห้องหมดเวลาแล้ว');
      return;
    }
    const current = getItemById(id);
    if (!current || !colorObj) return;
    const beforeSnap = clone(current);

    const updated = {
      ...current,
      updatedBy: App.state.nickname,
      updatedAt: Date.now(),
      lastAction: `เปลี่ยนสี (${colorObj.label || colorObj.note || colorObj.stroke})`,
    };
    if (current.type === 'note') {
      updated.bgColor = colorObj.note;
    } else if (current.type === 'stroke') {
      updated.strokeColor = colorObj.stroke;
    }

    applyRemoteUpsert(updated);
    App.history.push({ type: 'update', before: beforeSnap, after: updated, label: 'เปลี่ยนสี' });
    App.backend.saveItem(updated, 'CHANGE_COLOR');
    App.ui.showToast('🎨', 'เปลี่ยนสีเรียบร้อยแล้ว');
  }

  function bringToFront(id) {
    const node = findNodeById(id);
    if (!node) return;
    const parentLayer = node.getLayer();
    node.moveToTop();
    parentLayer?.draw();
    App.ui.showToast('⬆️', 'นำมาไว้ด้านหน้าแล้ว');
  }

  function sendToBack(id) {
    const node = findNodeById(id);
    if (!node) return;
    const parentLayer = node.getLayer();
    node.moveToBottom();
    parentLayer?.draw();
    App.ui.showToast('⬇️', 'ส่งไปด้านหลังแล้ว');
  }

  function copyItem(itemId) {
    const target = itemId ? getItemById(itemId) : getSelectedItem();
    if (!target || target.type === 'eraser_stroke') {
      App.ui.showToast('📋', 'คลิกเลือกโน้ต สติกเกอร์ หรือเส้นวาดก่อนคัดลอก (Ctrl+C)');
      return false;
    }
    App.state.clipboard = clone(target);
    App.state.pasteCount = 0;
    App.ui.showToast('📋', 'คัดลอกแล้ว (กด Ctrl+V เพื่อวาง)');
    return true;
  }

  function deleteById(id, label = 'ลบรายการ', actionCode = 'DELETE_ITEM') {
    if (App.state.isLocked) return;
    const target = getItemById(id);
    if (!target) return;
    if (target.locked) {
      App.ui.showToast('🔒', 'โน้ตนี้ถูกปักหมุด VIP ไว้ ไม่สามารถลบได้');
      return;
    }
    const snap = clone(target);
    applyRemoteDelete(id);
    App.history.push({ type: 'delete', before: [snap], after: null, label });
    App.backend.deleteItem(id, actionCode);
  }

  function cutItem(itemId) {
    if (App.state.isLocked) {
      App.ui.showToast('🔒', 'ห้องหมดเวลาแล้ว');
      return false;
    }
    const target = itemId ? getItemById(itemId) : getSelectedItem();
    if (!target || target.type === 'eraser_stroke') {
      App.ui.showToast('✂️', 'คลิกเลือกวัตถุก่อนตัด (Ctrl+X)');
      return false;
    }
    if (target.locked) {
      App.ui.showToast('🔒', 'โน้ตนี้ถูกปักหมุด VIP ไว้ ตัดไม่ได้');
      return false;
    }
    App.state.clipboard = clone(target);
    App.state.pasteCount = 0;
    deleteById(target.id, 'ตัดรายการ', 'CUT_ITEM');
    App.ui.showToast('✂️', 'ตัดรายการแล้ว (กด Ctrl+V เพื่อวาง)');
    return true;
  }

  function getStrokeCenter(item) {
    if (item.brushHead === 'spray' && Array.isArray(item.sprayDots) && item.sprayDots.length) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const d of item.sprayDots) {
        if (d.x < minX) minX = d.x;
        if (d.x > maxX) maxX = d.x;
        if (d.y < minY) minY = d.y;
        if (d.y > maxY) maxY = d.y;
      }
      return { x: (minX + maxX) / 2 + (item.x || 0), y: (minY + maxY) / 2 + (item.y || 0) };
    }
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
      App.ui.showToast('🔒', 'ห้องหมดเวลาแล้ว');
      return false;
    }
    if (!App.state.clipboard) {
      App.ui.showToast('📋', 'ยังไม่มีรายการที่คัดลอก (กด Ctrl+C ที่วัตถุก่อน)');
      return false;
    }

    const src = clone(App.state.clipboard);
    const now = Date.now();
    const id = `${src.type}_` + now + '_' + Math.random().toString(36).substring(2, 6);

    let nextX = src.x || 0;
    let nextY = src.y || 0;

    if (targetWorldPos) {
      if (src.type === 'note') {
        nextX = Math.round(targetWorldPos.x - 95);
        nextY = Math.round(targetWorldPos.y - 80);
      } else if (src.type === 'sticker') {
        nextX = Math.round(targetWorldPos.x - 28);
        nextY = Math.round(targetWorldPos.y - 28);
      } else if (src.type === 'chaos') {
        nextX = Math.round(targetWorldPos.x);
        nextY = Math.round(targetWorldPos.y);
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
      locked: false,
      layerId: src.type === 'stroke' ? (getActiveLayerMeta()?.id || src.layerId || 'layer_1') : src.layerId,
      author: App.state.nickname,
      updatedBy: App.state.nickname,
      createdAt: now,
      updatedAt: now,
      lastAction: actionLabel,
      x: nextX,
      y: nextY,
    };

    renderNodeByType(item);
    if (App.state.tool === 'select') {
      setSelectedItem(id);
    }

    App.audio.playPop();
    App.history.push({ type: 'add', before: null, after: item, label: actionLabel });
    App.backend.saveItem(item, actionCode);
    App.ui.showToast(actionCode === 'DUPLICATE_ITEM' ? '📑' : '📋', actionCode === 'DUPLICATE_ITEM' ? 'ทำซ้ำวัตถุแล้ว' : 'วางลงกระดานแล้ว');
    return true;
  }

  function duplicateItem(itemId) {
    const target = itemId ? getItemById(itemId) : getSelectedItem();
    if (!target || target.type === 'eraser_stroke') {
      App.ui.showToast('📑', 'คลิกเลือกวัตถุก่อนทำซ้ำ');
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
      if (snap?.locked) {
        App.ui.showToast('🔒', 'โน้ตนี้ถูกปักหมุด VIP ไว้ ไม่สามารถลบได้');
        return;
      }
      if (snap) removedSnaps.push(clone(snap));
      const parentLayer = node.getLayer();
      node.destroy();
      parentLayer?.batchDraw();
      App.backend.deleteItem(id);
    });
    if (removedSnaps.length) {
      App.history.push({ type: 'delete', before: removedSnaps, after: null, label: 'ลบรายการ' });
      App.ui.showToast('🗑️', 'ลบรายการที่เลือกแล้ว');
    }
    setSelectedItem(null);
  }

  function dropRandomSticker(worldPos = null) {
    const stickers = App.CONFIG.MEME_STICKERS;
    const pick = stickers[Math.floor(Math.random() * stickers.length)];
    return createSticker(pick, worldPos?.x, worldPos?.y);
  }

  function exportBoard() {
    const prevSelected = App.state.selectedItemId;
    transformer.nodes([]);

    const bgLayer = new Konva.Layer();
    const bgRect = new Konva.Rect({
      x: -stage.x() / stage.scaleX(),
      y: -stage.y() / stage.scaleY(),
      width: stage.width() / stage.scaleX(),
      height: stage.height() / stage.scaleY(),
      fill: document.documentElement.classList.contains('dark') ? '#09090b' : '#fafafa',
      listening: false,
    });
    bgLayer.add(bgRect);
    stage.add(bgLayer);
    bgLayer.moveToBottom();
    stage.draw();

    const dataURL = stage.toDataURL({ pixelRatio: 2 });
    bgLayer.destroy();
    syncDrawLayers();
    if (prevSelected) setSelectedItem(prevSelected);
    else stage.draw();

    const link = document.createElement('a');
    link.download = `chaos-canvas-${App.state.roomSlug}.png`;
    link.href = dataURL;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    App.audio.playSuccess();
    App.inspector.logEvent('EXPORT_PNG', { resolution: '2x', watermark: !App.state.isVip });
    App.ui.showToast('📸', `บันทึกภาพ chaos-canvas-${App.state.roomSlug}.png แล้ว!`);
  }

  return {
    init,
    worldToScreen,
    getZoomPercent,
    resetViewport,
    syncDrawLayers,
    addDrawLayer,
    selectDrawLayer,
    toggleLayerVisibility,
    setLayerOpacity,
    moveDrawLayer,
    deleteDrawLayer,
    addStickyNote: createStickyNote,
    createSticker,
    dropRandomSticker,
    triggerChaos,
    playAirhornEffect,
    updateNote,
    toggleNotePin,
    loadItems,
    applyLocalSnapshot,
    applyRemoteUpsert,
    applyRemoteDelete,
    refreshToolInteractivity,
    setSelectedItem,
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
    exportBoard,
  };
})();
