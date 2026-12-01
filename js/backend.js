/**
 * backend.js — ระบบซิงค์และฐานข้อมูลจริง (Supabase Realtime + Postgres และ Local BroadcastChannel Fallback)
 */
window.App = window.App || {};

App.backend = (function () {
  let sb = null;
  let activeChannel = null;
  let bc = null;
  let lastCursorSent = 0;
  let heartbeatTimer = null;
  let supportsExtendedTypes = true;

  async function init() {
    let cfg = { supabaseUrl: '', supabaseAnonKey: '' };

    // ดึง Config จากหลังบ้าน (/api/config) เท่านั้น
    if (window.location.protocol !== 'file:') {
      try {
        const res = await fetch('/api/config', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data.supabaseUrl && data.supabaseAnonKey) {
            cfg = data;
          }
        }
      } catch (e) {}
    }

    if (cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase?.createClient) {
      sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        realtime: { params: { eventsPerSecond: 20 } },
      });
      App.state.backendMode = 'supabase';
    } else {
      sb = null;
      App.state.backendMode = 'local';
    }

    App.inspector.updateConnectionBadge();
  }

  function cleanupSubscriptions() {
    if (activeChannel && sb) {
      sb.removeChannel(activeChannel);
      activeChannel = null;
    }
    if (bc) {
      try {
        bc.postMessage({ type: 'presence_leave', sessionId: App.state.sessionId });
        bc.close();
      } catch (e) {}
      bc = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    App.state.onlineUsers = {};
    App.presence.renderCursors();
    App.presence.updateOnlineCount();
  }

  function computeLockState() {
    const s = App.state;
    if (s.isVip || !s.expiresAt) {
      s.isLocked = false;
    } else {
      s.isLocked = new Date(s.expiresAt).getTime() <= Date.now();
    }
    App.ui.applyLockState();
  }

  async function joinRoom(slug, defaultTitle) {
    cleanupSubscriptions();

    App.state.roomSlug = slug;
    App.state.roomTitle = defaultTitle;
    App.state.isPublicRoom = slug === App.CONFIG.PUBLIC_ROOM_SLUG;
    App.state.items = [];
    App.state.drawLayers = App.CONFIG.DEFAULT_DRAW_LAYERS.map((l) => ({ ...l }));
    App.state.activeDrawLayerId = 'layer_1';
    App.state.activityFeed = [];
    App.history?.clear();

    if (App.state.backendMode === 'supabase' && sb) {
      await joinSupabaseRoom(slug, defaultTitle);
    } else {
      joinLocalRoom(slug, defaultTitle);
    }

    App.ui.updateRoomHeader();
    computeLockState();
    App.presence.updateCountdownDisplay();
    App.inspector.logEvent('JOIN_ROOM', {
      room_slug: slug,
      mode: App.state.backendMode,
      items_loaded: App.state.items.length,
    });
  }

  // ==================== SUPABASE MODE ====================
  async function joinSupabaseRoom(slug, defaultTitle) {
    // โหลดหรือสร้างห้องใน Postgres
    let { data: room, error } = await sb
      .from('rooms')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    if (!room && !error) {
      const isPublic = slug === App.CONFIG.PUBLIC_ROOM_SLUG;
      const newRoom = {
        slug,
        title: defaultTitle,
        is_vip: isPublic,
        max_users: isPublic ? 100 : 15,
        expires_at: isPublic ? null : new Date(Date.now() + App.CONFIG.ROOM_TTL_MS).toISOString(),
      };
      const inserted = await sb.from('rooms').insert(newRoom).select().single();
      room = inserted.data || newRoom;
    }

    if (room) {
      App.state.roomTitle = room.title;
      App.state.isVip = !!room.is_vip;
      App.state.maxUsers = room.max_users || 15;
      App.state.expiresAt = room.expires_at;
    }

    // โหลดวัตถุบนกระดานจาก Postgres (ไม่มี seed ปลอม — ถ้าว่างคือว่างจริง)
    const { data: rows } = await sb
      .from('canvas_items')
      .select('*')
      .eq('room_slug', slug)
      .order('created_at', { ascending: true });

    const allRows = (rows || []).map((r) => ({
      ...r.data,
      id: r.id,
      type: r.data?.actualType || r.type,
      author: r.author,
      createdAt: r.data?.createdAt || r.created_at,
      updatedAt: r.data?.updatedAt || r.updated_at,
      updatedBy: r.data?.updatedBy || r.author,
    }));

    const layerCfg = allRows.find((i) => i.type === 'layer_config' && Array.isArray(i.layers) && i.layers.length);
    if (layerCfg) {
      App.state.drawLayers = layerCfg.layers;
      if (!App.state.drawLayers.some((l) => l.id === App.state.activeDrawLayerId)) {
        App.state.activeDrawLayerId = App.state.drawLayers[0].id;
      }
    }

    const items = allRows.filter((i) => i.type !== 'layer_config');
    App.state.items = items;
    App.canvas.loadItems(items);
    App.ui.renderSubpanel();

    // Subscribe Realtime (DB Changes + Broadcast Cursor + Presence)
    activeChannel = sb.channel(`chaos-room:${slug}`, {
      config: { presence: { key: App.state.sessionId } },
    });

    activeChannel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'canvas_items', filter: `room_slug=eq.${slug}` },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new;
            const item = {
              ...row.data,
              id: row.id,
              type: row.data?.actualType || row.type,
              author: row.author,
              createdAt: row.data?.createdAt || row.created_at,
              updatedAt: row.data?.updatedAt || row.updated_at,
              updatedBy: row.data?.updatedBy || row.author,
            };
            if (item.type === 'layer_config' && Array.isArray(item.layers) && item.layers.length) {
              App.state.drawLayers = item.layers;
              if (!App.state.drawLayers.some((l) => l.id === App.state.activeDrawLayerId)) {
                App.state.activeDrawLayerId = App.state.drawLayers[0].id;
              }
              App.canvas.syncDrawLayers();
              App.ui.renderLayersPanel();
              App.ui.renderSubpanel();
              return;
            }
            syncStateItem(item);
            App.canvas.applyRemoteUpsert(item);
            App.inspector.refreshDbView();
            if (row.data?.lastSessionId !== App.state.sessionId) {
              App.inspector.recordActivity(
                payload.eventType === 'INSERT' ? 'REMOTE_ADD' : 'REMOTE_UPDATE',
                item,
                item.updatedBy || item.author
              );
            }
          } else if (payload.eventType === 'DELETE') {
            const id = payload.old?.id;
            if (id) {
              const removed = App.state.items.find((i) => i.id === id);
              App.state.items = App.state.items.filter((i) => i.id !== id);
              App.canvas.applyRemoteDelete(id);
              App.inspector.refreshDbView();
              if (removed) {
                App.inspector.recordActivity('REMOTE_DELETE', removed, 'เพื่อนในห้อง');
              }
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `slug=eq.${slug}` },
        (payload) => {
          const r = payload.new;
          App.state.isVip = !!r.is_vip;
          App.state.maxUsers = r.max_users || 15;
          App.state.expiresAt = r.expires_at;
          computeLockState();
          App.presence.updateCountdownDisplay();
          App.inspector.refreshDbView();
        }
      )
      .on('broadcast', { event: 'cursor' }, ({ payload }) => {
        if (!payload || payload.sessionId === App.state.sessionId) return;
        App.state.onlineUsers[payload.sessionId] = {
          ...(App.state.onlineUsers[payload.sessionId] || {}),
          nickname: payload.nickname,
          color: payload.color,
          x: payload.x,
          y: payload.y,
          lastSeen: Date.now(),
        };
        App.presence.renderCursors();
      })
      .on('broadcast', { event: 'chaos_shake' }, ({ payload }) => {
        if (!payload || payload.sessionId === App.state.sessionId) return;
        App.canvas.playAirhornEffect(payload.x, payload.y);
      })
      .on('presence', { event: 'sync' }, () => {
        const state = activeChannel.presenceState();
        const nextUsers = {};
        Object.entries(state).forEach(([sid, metas]) => {
          const meta = metas[0];
          if (!meta) return;
          const prev = App.state.onlineUsers[sid] || {};
          nextUsers[sid] = {
            nickname: meta.nickname,
            color: meta.color,
            x: prev.x ?? null,
            y: prev.y ?? null,
            lastSeen: Date.now(),
          };
        });
        App.state.onlineUsers = nextUsers;
        App.presence.updateOnlineCount();
        App.presence.renderCursors();
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await activeChannel.track({
            nickname: App.state.nickname,
            color: App.state.cursorColor,
          });
        }
      });
  }

  // ==================== LOCAL / MULTI-TAB MODE ====================
  function getLocalMetaKey(slug) { return `chaos_room_meta_${slug}`; }
  function getLocalItemsKey(slug) { return `chaos_room_items_${slug}`; }

  function joinLocalRoom(slug, defaultTitle) {
    let meta = null;
    try {
      meta = JSON.parse(localStorage.getItem(getLocalMetaKey(slug)) || 'null');
    } catch (e) {}

    if (!meta) {
      const isPublic = slug === App.CONFIG.PUBLIC_ROOM_SLUG;
      meta = {
        slug,
        title: defaultTitle,
        is_vip: isPublic,
        max_users: isPublic ? 100 : 15,
        expires_at: isPublic ? null : new Date(Date.now() + App.CONFIG.ROOM_TTL_MS).toISOString(),
      };
      localStorage.setItem(getLocalMetaKey(slug), JSON.stringify(meta));
    }

    App.state.roomTitle = meta.title;
    App.state.isVip = !!meta.is_vip;
    App.state.maxUsers = meta.max_users || 15;
    App.state.expiresAt = meta.expires_at;

    let rawItems = [];
    try {
      rawItems = JSON.parse(localStorage.getItem(getLocalItemsKey(slug)) || '[]');
    } catch (e) {}

    try {
      const savedLayers = JSON.parse(localStorage.getItem(`chaos_room_layers_${slug}`) || 'null');
      if (Array.isArray(savedLayers) && savedLayers.length) {
        App.state.drawLayers = savedLayers;
        if (!App.state.drawLayers.some((l) => l.id === App.state.activeDrawLayerId)) {
          App.state.activeDrawLayerId = App.state.drawLayers[0].id;
        }
      }
    } catch (e) {}

    const items = rawItems.filter((i) => i.type !== 'layer_config');
    App.state.items = items;
    App.canvas.loadItems(items);
    App.ui.renderSubpanel();

    // Presence สำหรับแท็บปัจจุบัน
    App.state.onlineUsers[App.state.sessionId] = {
      nickname: App.state.nickname,
      color: App.state.cursorColor,
      x: null,
      y: null,
      lastSeen: Date.now(),
    };

    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(`chaos_room_${slug}`);
      bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.sender === App.state.sessionId) return;

        if (msg.type === 'item_upsert') {
          syncStateItem(msg.item);
          App.canvas.applyRemoteUpsert(msg.item);
          App.inspector.refreshDbView();
          App.inspector.recordActivity('REMOTE_SYNC', msg.item, msg.item.updatedBy || msg.item.author);
        } else if (msg.type === 'item_delete') {
          const removed = App.state.items.find((i) => i.id === msg.id);
          App.state.items = App.state.items.filter((i) => i.id !== msg.id);
          App.canvas.applyRemoteDelete(msg.id);
          App.inspector.refreshDbView();
          if (removed) {
            App.inspector.recordActivity('REMOTE_DELETE', removed, msg.actor || 'แท็บอื่น');
          }
        } else if (msg.type === 'layers_update') {
          if (Array.isArray(msg.layers) && msg.layers.length) {
            App.state.drawLayers = msg.layers;
            if (!App.state.drawLayers.some((l) => l.id === App.state.activeDrawLayerId)) {
              App.state.activeDrawLayerId = App.state.drawLayers[0].id;
            }
            App.canvas.syncDrawLayers();
            App.ui.renderLayersPanel();
            App.ui.renderSubpanel();
          }
        } else if (msg.type === 'room_clear') {
          App.state.items = [];
          App.canvas.loadItems([]);
          App.inspector.refreshDbView();
          App.inspector.recordActivity('CLEAR_ROOM', {}, msg.actor || 'แท็บอื่น');
        } else if (msg.type === 'room_update') {
          App.state.isVip = !!msg.meta.is_vip;
          App.state.maxUsers = msg.meta.max_users;
          App.state.expiresAt = msg.meta.expires_at;
          computeLockState();
          App.presence.updateCountdownDisplay();
          App.inspector.refreshDbView();
        } else if (msg.type === 'cursor') {
          App.state.onlineUsers[msg.sender] = {
            nickname: msg.nickname,
            color: msg.color,
            x: msg.x,
            y: msg.y,
            lastSeen: Date.now(),
          };
          App.presence.renderCursors();
          App.presence.updateOnlineCount();
        } else if (msg.type === 'chaos_shake') {
          App.canvas.playAirhornEffect(msg.x, msg.y);
        } else if (msg.type === 'presence_ping') {
          App.state.onlineUsers[msg.sender] = {
            ...(App.state.onlineUsers[msg.sender] || {}),
            nickname: msg.nickname,
            color: msg.color,
            lastSeen: Date.now(),
          };
          App.presence.updateOnlineCount();
        } else if (msg.type === 'presence_leave') {
          delete App.state.onlineUsers[msg.sender];
          App.presence.updateOnlineCount();
          App.presence.renderCursors();
        }
      };

      const sendPing = () => {
        bc?.postMessage({
          type: 'presence_ping',
          sender: App.state.sessionId,
          nickname: App.state.nickname,
          color: App.state.cursorColor,
        });
        // ลบผู้ใช้ที่ขาดการติดต่อเกิน 6 วินาที
        const now = Date.now();
        let changed = false;
        Object.keys(App.state.onlineUsers).forEach((sid) => {
          if (sid !== App.state.sessionId && now - App.state.onlineUsers[sid].lastSeen > 6000) {
            delete App.state.onlineUsers[sid];
            changed = true;
          }
        });
        if (changed) {
          App.presence.updateOnlineCount();
          App.presence.renderCursors();
        }
      };
      sendPing();
      heartbeatTimer = setInterval(sendPing, 2000);
    }

    App.presence.updateOnlineCount();
  }

  async function saveLayerConfig() {
    if (App.state.isLocked) return;
    const layers = App.state.drawLayers;
    if (App.state.backendMode === 'supabase' && sb) {
      await saveItem(
        {
          id: `layers_${App.state.roomSlug}`,
          type: 'layer_config',
          author: App.state.nickname,
          layers,
        },
        'UPDATE_LAYERS'
      );
      // เอา layer_config ออกจาก App.state.items เพื่อไม่ให้นับปนกับวัตถุบนบอร์ด
      App.state.items = App.state.items.filter((i) => i.type !== 'layer_config');
      App.inspector.refreshDbView();
    } else {
      localStorage.setItem(`chaos_room_layers_${App.state.roomSlug}`, JSON.stringify(layers));
      bc?.postMessage({ type: 'layers_update', sender: App.state.sessionId, layers });
      App.inspector.logEvent('UPDATE_LAYERS', { count: layers.length });
    }
  }

  function syncStateItem(item) {
    if (item.type === 'layer_config') return;
    const idx = App.state.items.findIndex((i) => i.id === item.id);
    if (idx >= 0) {
      App.state.items[idx] = item;
    } else {
      App.state.items.push(item);
    }
  }

  function toCompatibleDbType(type) {
    if (supportsExtendedTypes) return type;
    return type === 'stroke' || type === 'eraser_stroke' ? 'stroke' : 'note';
  }

  async function saveItem(item, actionLabel = 'SAVE_ITEM') {
    if (App.state.isLocked) return;
    const enriched = {
      ...item,
      actualType: item.type,
      createdAt: item.createdAt || Date.now(),
      updatedAt: item.updatedAt || Date.now(),
      updatedBy: item.updatedBy || App.state.nickname,
      lastSessionId: App.state.sessionId,
    };
    syncStateItem(enriched);

    if (App.state.backendMode === 'supabase' && sb) {
      const { id, type, author, ...data } = enriched;
      let payload = {
        id,
        room_slug: App.state.roomSlug,
        type: toCompatibleDbType(type),
        author: author || App.state.nickname,
        data,
        updated_at: new Date().toISOString(),
      };

      let { error } = await sb.from('canvas_items').upsert(payload);

      // Fallback อัตโนมัติหากตารางใน Supabase ยังใช้ CHECK constraint เดิม ('note' | 'stroke')
      if (error && (error.code === '23514' || /type_check/i.test(error.message || ''))) {
        supportsExtendedTypes = false;
        payload = { ...payload, type: toCompatibleDbType(type) };
        ({ error } = await sb.from('canvas_items').upsert(payload));
      }

      if (error) {
        const msg = /row-level security/i.test(error.message || '')
          ? 'ห้องนี้หมดอายุแล้ว ไม่สามารถบันทึกได้'
          : `บันทึกข้อมูลไม่สำเร็จ: ${error.message}`;
        App.ui.showToast('⚠️', msg);
        App.inspector.logEvent('DB_ERROR', { code: error.code, message: error.message });
        return;
      }
    } else {
      localStorage.setItem(getLocalItemsKey(App.state.roomSlug), JSON.stringify(App.state.items));
      bc?.postMessage({ type: 'item_upsert', sender: App.state.sessionId, item: enriched });
    }

    App.inspector.logEvent(actionLabel, enriched);
  }

  async function deleteItem(id, actionLabel = 'DELETE_ITEM') {
    if (App.state.isLocked) return;
    const removed = App.state.items.find((i) => i.id === id);
    App.state.items = App.state.items.filter((i) => i.id !== id);

    if (App.state.backendMode === 'supabase' && sb) {
      await sb.from('canvas_items').delete().eq('id', id);
    } else {
      localStorage.setItem(getLocalItemsKey(App.state.roomSlug), JSON.stringify(App.state.items));
      bc?.postMessage({ type: 'item_delete', sender: App.state.sessionId, id, actor: App.state.nickname });
    }

    App.inspector.logEvent(actionLabel, removed || { id });
  }

  async function clearRoom() {
    if (App.state.isLocked) return;
    App.state.items = [];

    if (App.state.backendMode === 'supabase' && sb) {
      await sb
        .from('canvas_items')
        .delete()
        .eq('room_slug', App.state.roomSlug)
        .neq('id', `layers_${App.state.roomSlug}`);
    } else {
      localStorage.setItem(getLocalItemsKey(App.state.roomSlug), JSON.stringify([]));
      bc?.postMessage({ type: 'room_clear', sender: App.state.sessionId, actor: App.state.nickname });
    }

    App.inspector.logEvent('CLEAR_ROOM', { room_slug: App.state.roomSlug });
  }

  async function upgradeVip() {
    if (App.state.backendMode === 'supabase' && sb) {
      const res = await fetch('/api/vip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomSlug: App.state.roomSlug }),
      });
      if (!res.ok) {
        App.ui.showToast('อัปเกรด VIP ไม่สำเร็จ กรุณาลองใหม่');
        return false;
      }
      App.state.isVip = true;
      App.state.maxUsers = 100;
      App.state.expiresAt = null;
      computeLockState();
      App.presence.updateCountdownDisplay();
    } else {
      App.state.isVip = true;
      App.state.maxUsers = 100;
      App.state.expiresAt = null;
      computeLockState();
      App.presence.updateCountdownDisplay();

      const meta = {
        slug: App.state.roomSlug,
        title: App.state.roomTitle,
        is_vip: true,
        max_users: 100,
        expires_at: null,
      };
      localStorage.setItem(getLocalMetaKey(App.state.roomSlug), JSON.stringify(meta));
      bc?.postMessage({ type: 'room_update', sender: App.state.sessionId, meta });
    }

    App.inspector.logEvent('ROOM_UPGRADED_VIP', { room_slug: App.state.roomSlug });
    return true;
  }

  function sendCursor(worldX, worldY) {
    const now = Date.now();
    if (now - lastCursorSent < 50) return;
    lastCursorSent = now;

    if (App.state.backendMode === 'supabase' && activeChannel) {
      activeChannel.send({
        type: 'broadcast',
        event: 'cursor',
        payload: {
          sessionId: App.state.sessionId,
          nickname: App.state.nickname,
          color: App.state.cursorColor,
          x: Math.round(worldX),
          y: Math.round(worldY),
        },
      });
    } else if (bc) {
      bc.postMessage({
        type: 'cursor',
        sender: App.state.sessionId,
        nickname: App.state.nickname,
        color: App.state.cursorColor,
        x: Math.round(worldX),
        y: Math.round(worldY),
      });
    }
  }

  function sendChaosShake(x = 0, y = 0) {
    if (App.state.backendMode === 'supabase' && activeChannel) {
      activeChannel.send({
        type: 'broadcast',
        event: 'chaos_shake',
        payload: { sessionId: App.state.sessionId, x, y },
      });
    } else if (bc) {
      bc.postMessage({ type: 'chaos_shake', sender: App.state.sessionId, x, y });
    }
  }

  async function updateNicknamePresence() {
    if (App.state.backendMode === 'supabase' && activeChannel) {
      await activeChannel.track({
        nickname: App.state.nickname,
        color: App.state.cursorColor,
      });
    } else if (bc) {
      bc.postMessage({
        type: 'presence_ping',
        sender: App.state.sessionId,
        nickname: App.state.nickname,
        color: App.state.cursorColor,
      });
    }
  }

  return {
    init,
    joinRoom,
    saveItem,
    saveLayerConfig,
    deleteItem,
    clearRoom,
    upgradeVip,
    sendCursor,
    sendChaosShake,
    updateNicknamePresence,
    computeLockState,
  };
})();
