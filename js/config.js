/**
 * config.js — ค่าคงที่ของแอป Chaos Canvas
 */
window.App = window.App || {};

App.CONFIG = {
  PUBLIC_ROOM_SLUG: 'public-plaza',
  PUBLIC_ROOM_TITLE: '🌐 ห้องสาธารณะกลาง',
  ROOM_TTL_MS: 24 * 60 * 60 * 1000, // 24 ชม.

  // ชุดสีสำหรับกระดาษโพสต์อิทและปากกา
  COLORS: [
    { id: 'yellow', label: 'เหลือง', note: '#FEF08A', stroke: '#E11D48', dotClass: 'bg-yellow-300' },
    { id: 'blue',   label: 'ฟ้า',    note: '#BAE6FD', stroke: '#2563EB', dotClass: 'bg-sky-200' },
    { id: 'pink',   label: 'ชมพู',  note: '#FBCFE8', stroke: '#DB2777', dotClass: 'bg-pink-200' },
    { id: 'green',  label: 'เขียว',  note: '#BBF7D0', stroke: '#16A34A', dotClass: 'bg-green-200' },
  ],

  // สีเคอร์เซอร์สำหรับผู้ใช้ที่ออนไลน์จริง
  CURSOR_COLORS: ['#ec4899', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'],

  // ข้อความมีมสำหรับปุ่ม "สุ่มมีม"
  MEMES: [
    '🔥 ตัวตึงประจำห้อง',
    '😭 สภาพหลังสอบ',
    '💀 ขิตแล้วครับ',
    '🧋 ชาไข่มุกเยียวยาทุกสิ่ง',
    '🚀 To The Moon!',
    '🤡 รับบทตัวตลก',
  ],

  // ข้อความสำหรับปุ่ม "ป่วน!"
  CHAOS_SPLATS: [
    '🥚 แผละ! โดนปาไข่',
    '💥 บึ้ม! ยึดพื้นที่',
    '🎨 สาดสีใส่บอร์ด!',
  ],
};
