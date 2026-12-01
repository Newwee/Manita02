/**
 * state.js — สถานะหลักของแอป (ห้อง, ผู้ใช้, เครื่องมือ, การซิงค์จริง)
 */
window.App = window.App || {};

(function () {
  const urlParams = new URLSearchParams(window.location.search);
  const roomFromUrl = urlParams.get('room')?.trim();

  let sessionId = localStorage.getItem('chaos_session_id');
  if (!sessionId) {
    sessionId = 'sess_' + Math.random().toString(36).substring(2, 10);
    localStorage.setItem('chaos_session_id', sessionId);
  }

  const savedNick = localStorage.getItem('chaos_nickname');
  const defaultNick = savedNick || ('ผู้มาเยือน #' + Math.floor(100 + Math.random() * 899));

  const hash = sessionId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const cursorColor = App.CONFIG.CURSOR_COLORS[hash % App.CONFIG.CURSOR_COLORS.length];

  let recentRooms = [];
  try {
    recentRooms = JSON.parse(localStorage.getItem('chaos_recent_rooms') || '[]');
    if (!Array.isArray(recentRooms)) recentRooms = [];
  } catch (e) {
    recentRooms = [];
  }

  App.state = {
    roomSlug: roomFromUrl || App.CONFIG.PUBLIC_ROOM_SLUG,
    roomTitle: roomFromUrl ? `ห้องเพื่อน #${roomFromUrl}` : App.CONFIG.PUBLIC_ROOM_TITLE,
    isPublicRoom: !roomFromUrl || roomFromUrl === App.CONFIG.PUBLIC_ROOM_SLUG,
    ownerSessionId: null,
    isRoomOwner: false,
    hasPassword: false,
    passwordHash: null,
    isPasswordLocked: false,
    isDeletedRoom: false,
    recentRooms,
    sessionId,
    nickname: defaultNick,
    cursorColor,
    theme: localStorage.getItem('chaos_theme') || 'light',
    tool: 'select', // 'select' | 'draw' | 'eraser' | 'note' | 'sticker' | 'chaos'
    drawColor: App.CONFIG.DRAW_COLORS[0],
    drawSize: 6,
    brushHead: 'pen',    // 'pen' | 'marker' | 'neon' | 'spray'
    lineStyle: 'solid',  // 'solid' | 'dashed' | 'dotted' | 'dashdot'
    drawLayers: App.CONFIG.DEFAULT_DRAW_LAYERS.map((l) => ({ ...l })),
    activeDrawLayerId: 'layer_1',
    eraserMode: 'brush', // 'brush' (ลบตามวง) | 'object' (ลบทั้งชิ้น)
    eraserSize: 24,
    noteColor: App.CONFIG.NOTE_COLORS[0].note,
    selectedSticker: App.CONFIG.MEME_STICKERS[0],
    selectedChaos: 'egg', // 'egg' | 'splat' | 'airhorn'
    selectedItemId: null,
    maxUsers: 100,
    expiresAt: !roomFromUrl ? null : new Date(Date.now() + App.CONFIG.ROOM_TTL_MS).toISOString(),
    isLocked: false,
    showCursors: true,
    backendMode: 'local',
    onlineUsers: {},
    items: [],
    events: [],
    activityFeed: [],
    clipboard: null,
    pasteCount: 0,
    toolUsage: { select: 2, draw: 1, eraser: 1, note: 1, sticker: 1, chaos: 1 },
  };
})();
