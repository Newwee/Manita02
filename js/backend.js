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
  let pendingLockedItems = [];

  async function hashPassword(raw) {
    const str = String(raw || '');
    if (!str) return null;
    try {
      if (window.crypto?.subtle) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('chaos_v1:' + str));
        return Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      }
    } catch (e) {}
    // Fallback hash สำหรับกรณีเปิดบน http:// ที่ไม่มี crypto.subtle
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'f_' + (h >>> 0).toString(16);
  }

  function rememberRoom(entry) {
    if (!entry || !entry.slug || entry.slug === App.CONFIG.PUBLIC_ROOM_SLUG) return;
    const list = (App.state.recentRooms || []).filter((r) => r.slug !== entry.slug);
    list.unshift({
      slug: entry.slug,
      title: entry.title || `ห้องเพื่อน #${entry.slug}`,
      isOwner: !!entry.isOwner,
      hasPassword: !!entry.hasPassword,
      expiresAt: entry.expiresAt || null,
      visitedAt: Date.now(),
    });
    if (list.length > 20) list.length = 20;
    App.state.recentRooms = list;
    localStorage.setItem('chaos_recent_rooms', JSON.stringify(list));
  }

  function forgetRoom(slug) {
    App.state.recentRooms = (App.state.recentRooms || []).filter((r) => r.slug !== slug);
    localStorage.setItem('chaos_recent_rooms', JSON.stringify(App.state.recentRooms));
  }

  async function init() {
    let cfg = { supabaseUrl: '', supabaseAnonKey: '' };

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
    const expired = s.expiresAt ? new Date(s.expiresAt).getTime() <= Date.now() : false;
    s.isLocked = !!s.isPasswordLocked || expired;
    App.ui.applyLockState();
  }

  function applyRoomMeta(meta, slug) {
    const s = App.state;
    s.ownerSessionId = meta?.ownerSessionId || null;
    s.isRoomOwner = !s.isPublicRoom && !!s.ownerSessionId && s.ownerSessionId === s.sessionId;
    s.hasPassword = !!meta?.hasPassword;
    s.passwordHash = meta?.passwordHash || null;
    s.isDeletedRoom = !!meta?.deleted;

    if (s.hasPassword && s.passwordHash) {
      const unlockedHash = sessionStorage.getItem(`chaos_unlocked_${slug}`);
      s.isPasswordLocked = !(s.isRoomOwner || unlockedHash === s.passwordHash);
    } else {
      s.isPasswordLocked = false;
    }
  }

  async function joinRoom(slug, defaultTitle, createOptions = null) {
    cleanupSubscriptions();
    pendingLockedItems = [];

    App.state.roomSlug = slug;
    App.state.roomTitle = defaultTitle;
    App.state.isPublicRoom = slug === App.CONFIG.PUBLIC_ROOM_SLUG;
    App.state.ownerSessionId = null;
    App.state.isRoomOwner = false;
    App.state.hasPassword = false;
    App.state.passwordHash = null;
    App.state.isPasswordLocked = false;
    App.state.isDeletedRoom = false;
    App.state.items = [];
    App.state.drawLayers = App.CONFIG.DEFAULT_DRAW_LAYERS.map((l) => ({ ...l }));
    App.state.activeDrawLayerId = 'layer_1';
    App.state.activityFeed = [];
    App.history?.clear();

    if (App.state.backendMode === 'supabase' && sb) {
      await joinSupabaseRoom(slug, defaultTitle, createOptions);
    } else {
      await joinLocalRoom(slug, defaultTitle, createOptions);
    }

    if (App.state.isDeletedRoom && slug !== App.CONFIG.PUBLIC_ROOM_SLUG) {
      forgetRoom(slug);
      App.ui.showToast('🗑️', 'ห้องนี้ถูกเจ้าของลบไปแล้ว กำลังพากลับห้องสาธารณะกลาง');
      await App.ui.switchRoom(App.CONFIG.PUBLIC_ROOM_SLUG, App.CONFIG.PUBLIC_ROOM_TITLE);
      return;
    }

    if (!App.state.isPublicRoom) {
      rememberRoom({
        slug: App.state.roomSlug,
        title: App.state.roomTitle,
        isOwner: App.state.isRoomOwner,
        hasPassword: App.state.hasPassword,
        expiresAt: App.state.expiresAt,
      });
    }

    App.ui.updateRoomHeader();
    computeLockState();
    App.presence.updateCountdownDisplay();

    if (App.state.isPasswordLocked) {
      App.ui.openPasswordModal(App.state.roomSlug, App.state.roomTitle);
    } else {
      App.ui.closeModal('room-password-modal');
    }

    App.inspector.logEvent('JOIN_ROOM', {
      room_slug: slug,
      mode: App.state.backendMode,
      items_loaded: App.state.items.length,
      has_password: App.state.hasPassword,
    });
  }

  async function verifyRoomPassword(rawPassword) {
    const hash = await hashPassword(rawPassword);
    if (!hash || hash !== App.state.passwordHash) {
      return false;
    }
    sessionStorage.setItem(`chaos_unlocked_${App.state.roomSlug}`, hash);
    App.state.isPasswordLocked = false;
    App.state.items = pendingLockedItems.slice();
    pendingLockedItems = [];
    App.canvas.loadItems(App.state.items);
    computeLockState();
    App.ui.closeModal('room-password-modal');
    App.ui.showToast('🔓', 'ปลดล็อกเข้าห้องสำเร็จ!');
    return true;
  }

  // ==================== SUPABASE MODE ====================
  async function joinSupabaseRoom(slug, defaultTitle, createOptions) {
    const isPublic = slug === App.CONFIG.PUBLIC_ROOM_SLUG;
    let { data: room, error } = await sb
      .from('rooms')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    let createdMeta = null;

    if (!room && !error) {
      let expiresAt = null;
      if (!isPublic) {
        if (createOptions && 'durationMs' in createOptions) {
          expiresAt = createOptions.durationMs
            ? new Date(Date.now() + createOptions.durationMs).toISOString()
            : null;
        } else {
          expiresAt = new Date(Date.now() + App.CONFIG.ROOM_TTL_MS).toISOString();
        }
      }

      const newRoom = {
        slug,
        title: defaultTitle,
        is_vip: isPublic,
        max_users: 100,
        expires_at: expiresAt,
      };
      const inserted = await sb.from('rooms').insert(newRoom).select().single();
      room = inserted.data || newRoom;

      if (!isPublic && createOptions?.isCreate) {
        const pwdHash = createOptions.password ? await hashPassword(createOptions.password) : null;
        createdMeta = {
          id: `meta_${slug}`,
          type: 'room_meta',
          author: App.state.nickname,
          ownerSessionId: App.state.sessionId,
          hasPassword: !!pwdHash,
          passwordHash: pwdHash,
          deleted: false,
        };
        if (pwdHash) {
          sessionStorage.setItem(`chaos_unlocked_${slug}`, pwdHash);
        }
      }
    }

    if (room) {
      App.state.roomTitle = room.title;
      App.state.maxUsers = room.max_users || 100;
      App.state.expiresAt = room.expires_at;
    }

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

    const roomMeta = createdMeta || allRows.find((i) => i.type === 'room_meta');
    applyRoomMeta(roomMeta, slug);

    if (createdMeta) {
      await saveItem(createdMeta, 'ROOM_META_INIT', true);
    }

    const layerCfg = allRows.find((i) => i.type === 'layer_config' && Array.isArray(i.layers) && i.layers.length);
    if (layerCfg) {
      App.state.drawLayers = layerCfg.layers;
      if (!App.state.drawLayers.some((l) => l.id === App.state.activeDrawLayerId)) {
        App.state.activeDrawLayerId = App.state.drawLayers[0].id;
      }
    }

    const items = allRows.filter((i) => i.type !== 'layer_config' && i.type !== 'room_meta');
    if (App.state.isPasswordLocked) {
      pendingLockedItems = items;
      App.state.items = [];
      App.canvas.loadItems([]);
    } else {
      App.state.items = items;
      App.canvas.loadItems(items);
    }
    App.ui.renderSubpanel();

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

            if (item.type === 'room_meta') {
              if (item.deleted && slug !== App.CONFIG.PUBLIC_ROOM_SLUG) {
                forgetRoom(slug);
                App.ui.showToast('🗑️', 'เจ้าของห้องได้ลบห้องนี้แล้ว');
                App.ui.switchRoom(App.CONFIG.PUBLIC_ROOM_SLUG, App.CONFIG.PUBLIC_ROOM_TITLE);
              }
              return;
            }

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

            if (App.state.isPasswordLocked) {
              const idx = pendingLockedItems.findIndex((i) => i.id === item.id);
              if (idx >= 0) pendingLockedItems[idx] = item;
              else pendingLockedItems.push(item);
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
              if (App.state.isPasswordLocked) {
                pendingLockedItems = pendingLockedItems.filter((i) => i.id !== id);
                return;
              }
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
      .on('broadcast', { event: 'room_deleted' }, ({ payload }) => {
        if (!payload || payload.sessionId === App.state.sessionId) return;
        forgetRoom(slug);
        App.ui.showToast('🗑️', 'เจ้าของห้องได้ลบห้องนี้แล้ว');
        App.ui.switchRoom(App.CONFIG.PUBLIC_ROOM_SLUG, App.CONFIG.PUBLIC_ROOM_TITLE);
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

  async function joinLocalRoom(slug, defaultTitle, createOptions) {
    const isPublic = slug === App.CONFIG.PUBLIC_ROOM_SLUG;
    let meta = null;
    try {
      meta = JSON.parse(localStorage.getItem(getLocalMetaKey(slug)) || 'null');
    } catch (e) {}

    if (!meta || createOptions?.isCreate) {
      let expiresAt = null;
      if (!isPublic) {
        if (createOptions && 'durationMs' in createOptions) {
          expiresAt = createOptions.durationMs
            ? new Date(Date.now() + createOptions.durationMs).toISOString()
            : null;
        } else {
          expiresAt = new Date(Date.now() + App.CONFIG.ROOM_TTL_MS).toISOString();
        }
      }
      const pwdHash = createOptions?.password ? await hashPassword(createOptions.password) : null;
      if (pwdHash) {
        sessionStorage.setItem(`chaos_unlocked_${slug}`, pwdHash);
      }

      meta = {
        slug,
        title: defaultTitle,
        max_users: 100,
        expires_at: expiresAt,
        ownerSessionId: isPublic ? null : App.state.sessionId,
        hasPassword: !!pwdHash,
        passwordHash: pwdHash,
        deleted: false,
      };
      localStorage.setItem(getLocalMetaKey(slug), JSON.stringify(meta));
    }

    App.state.roomTitle = meta.title;
    App.state.maxUsers = meta.max_users || 100;
    App.state.expiresAt = meta.expires_at;
    applyRoomMeta(meta, slug);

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

    const items = rawItems.filter((i) => i.type !== 'layer_config' && i.type !== 'room_meta');
    if (App.state.isPasswordLocked) {
      pendingLockedItems = items;
      App.state.items = [];
      App.canvas.loadItems([]);
    } else {
      App.state.items = items;
      App.canvas.loadItems(items);
    }
    App.ui.renderSubpanel();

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

        if (msg.type === 'room_deleted') {
          forgetRoom(slug);
          App.ui.showToast('🗑️', 'เจ้าของห้องได้ลบห้องนี้แล้ว');
          App.ui.switchRoom(App.CONFIG.PUBLIC_ROOM_SLUG, App.CONFIG.PUBLIC_ROOM_TITLE);
          return;
        }
        if (App.state.isPasswordLocked) return;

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
        'UPDATE_LAYERS',
        true
      );
      App.inspector.refreshDbView();
    } else {
      localStorage.setItem(`chaos_room_layers_${App.state.roomSlug}`, JSON.stringify(layers));
      bc?.postMessage({ type: 'layers_update', sender: App.state.sessionId, layers });
      App.inspector.logEvent('UPDATE_LAYERS', { count: layers.length });
    }
  }

  function syncStateItem(item) {
    if (item.type === 'layer_config' || item.type === 'room_meta') return;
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

  async function saveItem(item, actionLabel = 'SAVE_ITEM', bypassLock = false) {
    if (App.state.isLocked && !bypassLock) return;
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

    if (item.type !== 'room_meta') {
      App.inspector.logEvent(actionLabel, enriched);
    }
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
        .neq('id', `layers_${App.state.roomSlug}`)
        .neq('id', `meta_${App.state.roomSlug}`);
    } else {
      localStorage.setItem(getLocalItemsKey(App.state.roomSlug), JSON.stringify([]));
      bc?.postMessage({ type: 'room_clear', sender: App.state.sessionId, actor: App.state.nickname });
    }

    App.inspector.logEvent('CLEAR_ROOM', { room_slug: App.state.roomSlug });
  }

  async function deleteRoom(slug) {
    if (!slug || slug === App.CONFIG.PUBLIC_ROOM_SLUG) return false;

    if (App.state.backendMode === 'supabase' && sb) {
      await sb.from('canvas_items').delete().eq('room_slug', slug);
      // เขียน tombstone เผื่อตาราง rooms ยังไม่มีสิทธิ์ DELETE จาก schema เดิม
      const tombstone = {
        id: `meta_${slug}`,
        room_slug: slug,
        type: toCompatibleDbType('room_meta'),
        author: App.state.nickname,
        data: { actualType: 'room_meta', deleted: true, ownerSessionId: App.state.sessionId },
        updated_at: new Date().toISOString(),
      };
      let { error } = await sb.from('canvas_items').upsert(tombstone);
      if (error && (error.code === '23514' || /type_check/i.test(error.message || ''))) {
        supportsExtendedTypes = false;
        await sb.from('canvas_items').upsert({ ...tombstone, type: 'note' });
      }
      await sb.from('rooms').delete().eq('slug', slug);
      if (activeChannel && App.state.roomSlug === slug) {
        activeChannel.send({
          type: 'broadcast',
          event: 'room_deleted',
          payload: { sessionId: App.state.sessionId },
        });
      }
    } else {
      localStorage.removeItem(getLocalMetaKey(slug));
      localStorage.removeItem(getLocalItemsKey(slug));
      localStorage.removeItem(`chaos_room_layers_${slug}`);
      if (bc && App.state.roomSlug === slug) {
        bc.postMessage({ type: 'room_deleted', sender: App.state.sessionId });
      }
    }

    sessionStorage.removeItem(`chaos_unlocked_${slug}`);
    forgetRoom(slug);
    App.inspector.logEvent('DELETE_ROOM', { room_slug: slug });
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
    verifyRoomPassword,
    saveItem,
    saveLayerConfig,
    deleteItem,
    clearRoom,
    deleteRoom,
    sendCursor,
    sendChaosShake,
    updateNicknamePresence,
    computeLockState,
  };
})();
