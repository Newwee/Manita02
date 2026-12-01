/**
 * colorwheel.js — วงล้อเลือกสี RGB แบบวงกลม (HSV Color Wheel + Brightness + RGB/Hex)
 */
window.App = window.App || {};

App.colorWheel = (function () {
  const SIZE = 160;
  const RADIUS = SIZE / 2;

  let hue = 0;       // 0..360
  let sat = 1;       // 0..1
  let val = 1;       // 0..1
  let onChangeCb = null;
  let isDragging = false;
  let initialized = false;

  function hsvToRgb(h, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;

    if (h < 60)      { r = c; g = x; b = 0; }
    else if (h < 120){ r = x; g = c; b = 0; }
    else if (h < 180){ r = 0; g = c; b = x; }
    else if (h < 240){ r = 0; g = x; b = c; }
    else if (h < 300){ r = x; g = 0; b = c; }
    else             { r = c; g = 0; b = x; }

    return {
      r: Math.round((r + m) * 255),
      g: Math.round((g + m) * 255),
      b: Math.round((b + m) * 255),
    };
  }

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;

    if (d !== 0) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    const s = max === 0 ? 0 : d / max;
    return { h, s, v: max };
  }

  function hexToRgb(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec((hex || '').trim());
    if (!m) return null;
    return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
  }

  function rgbToHex(r, g, b) {
    const toHex = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function drawWheel() {
    const canvas = document.getElementById('rgb-wheel-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(SIZE, SIZE);
    const data = img.data;

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const dx = x - RADIUS;
        const dy = y - RADIUS;
        const dist = Math.hypot(dx, dy);
        const idx = (y * SIZE + x) * 4;

        if (dist > RADIUS) {
          data[idx + 3] = 0;
          continue;
        }

        let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (angle < 0) angle += 360;
        const s = Math.min(1, dist / RADIUS);
        const { r, g, b } = hsvToRgb(angle, s, val);

        // Soft anti-aliased edge
        const alpha = dist > RADIUS - 1.2 ? Math.max(0, Math.round((RADIUS - dist) * 212)) : 255;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = alpha;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function updateUI(emitChange = true) {
    const { r, g, b } = hsvToRgb(hue, sat, val);
    const hex = rgbToHex(r, g, b);

    const preview = document.getElementById('rgb-wheel-preview');
    const rgbLabel = document.getElementById('rgb-wheel-rgb');
    const hexInput = document.getElementById('rgb-wheel-hex');
    const cursor = document.getElementById('rgb-wheel-cursor');
    const slider = document.getElementById('rgb-wheel-brightness');

    if (preview) preview.style.background = hex;
    if (rgbLabel) rgbLabel.textContent = `RGB(${r}, ${g}, ${b})`;
    if (hexInput && document.activeElement !== hexInput) hexInput.value = hex;
    if (slider) slider.value = Math.round(val * 100);

    if (cursor) {
      const rad = (hue * Math.PI) / 180;
      const dist = sat * (RADIUS - 4);
      const cx = RADIUS + Math.cos(rad) * dist;
      const cy = RADIUS + Math.sin(rad) * dist;
      cursor.style.left = `${cx}px`;
      cursor.style.top = `${cy}px`;
      cursor.style.background = hex;
    }

    if (emitChange && onChangeCb) {
      onChangeCb(hex);
    }
  }

  function pickFromPointer(e) {
    const canvas = document.getElementById('rgb-wheel-canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const dx = clientX - rect.left - RADIUS;
    const dy = clientY - rect.top - RADIUS;

    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle < 0) angle += 360;
    const s = Math.min(1, Math.hypot(dx, dy) / RADIUS);

    hue = angle;
    sat = s;
    updateUI(true);
  }

  function bindOnce() {
    if (initialized) return;
    initialized = true;

    const pop = document.getElementById('color-wheel-popover');
    const canvas = document.getElementById('rgb-wheel-canvas');
    const slider = document.getElementById('rgb-wheel-brightness');
    const hexInput = document.getElementById('rgb-wheel-hex');
    const closeBtn = document.getElementById('rgb-wheel-close');

    if (pop) {
      pop.addEventListener('pointerdown', (e) => e.stopPropagation());
      pop.addEventListener('click', (e) => e.stopPropagation());
    }

    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        isDragging = true;
        canvas.setPointerCapture?.(e.pointerId);
        pickFromPointer(e);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!isDragging) return;
        pickFromPointer(e);
      });
      canvas.addEventListener('pointerup', () => {
        isDragging = false;
      });
      canvas.addEventListener('pointercancel', () => {
        isDragging = false;
      });
    }

    if (slider) {
      slider.addEventListener('input', () => {
        val = Math.max(0.05, Math.min(1, Number(slider.value) / 100));
        drawWheel();
        updateUI(true);
      });
    }

    if (hexInput) {
      hexInput.addEventListener('input', () => {
        const rgb = hexToRgb(hexInput.value);
        if (!rgb) return;
        const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        hue = hsv.h;
        sat = hsv.s;
        val = Math.max(0.05, hsv.v);
        drawWheel();
        updateUI(true);
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', close);
    }
  }

  function open({ initialHex = '#ef4444', anchorEl = null, onChange }) {
    bindOnce();
    onChangeCb = onChange;

    const rgb = hexToRgb(initialHex) || { r: 239, g: 68, b: 68 };
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    hue = hsv.h;
    sat = hsv.s;
    val = Math.max(0.1, hsv.v);

    const pop = document.getElementById('color-wheel-popover');
    if (!pop) return;

    pop.classList.remove('hidden');
    drawWheel();
    updateUI(false);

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

  function close() {
    const pop = document.getElementById('color-wheel-popover');
    if (pop) pop.classList.add('hidden');
    onChangeCb = null;
  }

  return {
    open,
    close,
  };
})();
