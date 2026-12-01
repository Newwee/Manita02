/**
 * config.js — ค่าคงที่ของแอป Chaos Canvas
 */
window.App = window.App || {};

App.CONFIG = {
  PUBLIC_ROOM_SLUG: 'public-plaza',
  PUBLIC_ROOM_TITLE: 'ห้องสาธารณะกลาง',
  ROOM_TTL_MS: 24 * 60 * 60 * 1000, // ค่าเริ่มต้น 24 ชม.

  // ตัวเลือกอายุห้องตอนสร้างห้องใหม่
  ROOM_DURATIONS: [
    { id: '1h',      label: '1 ชม.',   ms: 1 * 60 * 60 * 1000 },
    { id: '6h',      label: '6 ชม.',   ms: 6 * 60 * 60 * 1000 },
    { id: '24h',     label: '24 ชม.',  ms: 24 * 60 * 60 * 1000 },
    { id: '3d',      label: '3 วัน',   ms: 3 * 24 * 60 * 60 * 1000 },
    { id: '7d',      label: '7 วัน',   ms: 7 * 24 * 60 * 60 * 1000 },
    { id: 'forever', label: '∞ ตลอดไป', ms: null },
  ],

  // สีปากกาวาดเส้นและขนาดยางลบ
  DRAW_COLORS: ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#18181b', '#ffffff'],
  DRAW_SIZES: [2, 6, 12, 24],
  ERASER_SIZES: [12, 24, 48, 96],

  // หัวแปรงวาดรูป
  BRUSH_HEADS: [
    { id: 'pen',    icon: '🖊️', label: 'ปากกา' },
    { id: 'marker', icon: '🖍️', label: 'ไฮไลท์' },
    { id: 'neon',   icon: '✨', label: 'นีออน' },
    { id: 'spray',  icon: '💨', label: 'สเปรย์' },
  ],

  // รูปแบบลายเส้น
  LINE_STYLES: [
    { id: 'solid',   icon: '━━', label: 'เส้นทึบ' },
    { id: 'dashed',  icon: '╌╌', label: 'เส้นประ' },
    { id: 'dotted',  icon: '•••', label: 'เส้นจุด' },
    { id: 'dashdot', icon: '━•━', label: 'ประสลับจุด' },
  ],

  DEFAULT_DRAW_LAYERS: [
    { id: 'layer_1', name: 'Layer 1', visible: true, opacity: 1 },
  ],

  // สีกระดาษโพสต์อิท
  NOTE_COLORS: [
    { id: 'yellow', label: 'เหลือง', note: '#fef08a', stroke: '#f59e0b' },
    { id: 'green',  label: 'เขียว',  note: '#bbf7d0', stroke: '#10b981' },
    { id: 'blue',   label: 'ฟ้า',    note: '#bfdbfe', stroke: '#3b82f6' },
    { id: 'pink',   label: 'ชมพู',  note: '#fbcfe8', stroke: '#ec4899' },
    { id: 'orange', label: 'ส้ม',    note: '#fed7aa', stroke: '#f97316' },
    { id: 'purple', label: 'ม่วง',   note: '#e9d5ff', stroke: '#8b5cf6' },
  ],

  // อัปเกรด compatibility alias สำหรับ context menu
  get COLORS() {
    return this.NOTE_COLORS;
  },

  // สติกเกอร์มีม
  MEME_STICKERS: ['🔥', '😂', '💀', '👀', '🎉', '❤️', '🤡', '💯', '👑', '🚀', '🐸', '⚡', '🙏', '✨', '🫡', '🫶'],

  // โหมดไอเทมป่วน
  CHAOS_MODES: [
    { id: 'egg', label: '🥚 ปาไข่' },
    { id: 'splat', label: '🎨 สาดสี' },
    { id: 'airhorn', label: '📢 แตรลม' },
  ],

  // สีสาดสำหรับโหมดสาดสี
  SPLAT_COLORS: ['#ef4444', '#ec4899', '#8b5cf6', '#06b6d4', '#22c55e', '#f97316'],

  // ชื่อห้องสุ่มสำหรับปุ่มทอยลูกเต๋า
  RANDOM_ROOM_NAMES: [
    'แก๊งหลังห้องไม่ยอมนอน 🌙',
    'บอร์ดอวยพรวันเกิด 🎂',
    'สภากาแฟยามบ่าย ☕',
    'รวมพลคนปั่นงานไฟไหม้ 🔥',
    'ห้องระบายความในใจ 💬',
    'ปาร์ตี้คืนวันศุกร์ 🎉',
  ],

  // สีเคอร์เซอร์สำหรับผู้ใช้ที่ออนไลน์จริง
  CURSOR_COLORS: ['#ec4899', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'],
};
