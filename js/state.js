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
  const defaultColor = App.CONFIG.COLORS[0];

  // กำหนดสีเคอร์เซอร์จาก sessionId
  const hash = sessionId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const cursorColor = App.CONFIG.CURSOR_COLORS[hash % App.CONFIG.CURSOR_COLORS.length];

  App.state = {
    roomSlug: roomFromUrl || App.CONFIG.PUBLIC_ROOM_SLUG,
    roomTitle: roomFromUrl ? `🔒 ห้องเพื่อน #${roomFromUrl}` : App.CONFIG.PUBLIC_ROOM_TITLE,
    sessionId,
    nickname: defaultNick,
    cursorColor,
    theme: localStorage.getItem('chaos_theme') || 'light',
    tool: 'select',
    activeColorId: defaultColor.id,
    noteColor: defaultColor.note,
    strokeColor: defaultColor.stroke,
    isVip: !roomFromUrl, // ห้องสาธารณะกลางเปิดถาวร, ห้องส่วนตัวเริ่มที่ 24 ชม.
    maxUsers: !roomFromUrl ? 100 : 15,
    expiresAt: !roomFromUrl ? null : new Date(Date.now() + App.CONFIG.ROOM_TTL_MS).toISOString(),
    isLocked: false,
    showCursors: true,
    backendMode: 'local', // 'supabase' หรือ 'local'
    onlineUsers: {},      // { [sessionId]: { nickname, color, x, y, lastSeen } }
    items: [],
    events: [],
    activityFeed: [],
    clipboard: null,
    pasteCount: 0,
    toolUsage: { select: 1, draw: 1, note: 1, sticker: 1, chaos: 1 },
  };
})();
