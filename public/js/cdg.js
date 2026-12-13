// Decodificador CD+G (formato MP3+G): desenha a letra sincronizada num canvas 300x216
class CDGPlayer {
  constructor(canvas) {
    this.canvas = canvas;
    canvas.width = 300; canvas.height = 216;
    this.ctx = canvas.getContext('2d');
    this.img = this.ctx.createImageData(300, 216);
    this.pix = new Uint8Array(300 * 216);
    this.data = null;
    this.reset();
  }
  load(buffer) { this.data = new Uint8Array(buffer); this.reset(); }
  reset() {
    this.pix.fill(0);
    this.colors = Array.from({ length: 16 }, () => [0, 0, 0]);
    this.pos = 0; this.hOff = 0; this.vOff = 0; this.dirty = true;
  }
  // tempo em segundos do áudio: 300 pacotes por segundo
  update(time) {
    if (!this.data) return;
    const target = Math.min(Math.floor(time * 300), Math.floor(this.data.length / 24));
    if (target < this.pos) this.reset();
    for (; this.pos < target; this.pos++) this.packet(this.pos * 24);
    if (this.dirty) this.render();
  }
  packet(o) {
    const d = this.data;
    if ((d[o] & 0x3f) !== 9) return;
    const inst = d[o + 1] & 0x3f, p = o + 4;
    switch (inst) {
      case 1: if ((d[p + 1] & 0x0f) === 0) { this.pix.fill(d[p] & 0x0f); this.dirty = true; } break;
      case 2: this.border(d[p] & 0x0f); break;
      case 6: case 38: this.tile(d, p, inst === 38); break;
      case 20: case 24: this.scroll(d, p, inst === 24); break;
      case 30: case 31: {
        const base = inst === 31 ? 8 : 0;
        for (let i = 0; i < 8; i++) {
          const hi = d[p + 2 * i] & 0x3f, lo = d[p + 2 * i + 1] & 0x3f;
          const r = (hi >> 2) & 0x0f, g = ((hi & 0x03) << 2) | ((lo >> 4) & 0x03), b = lo & 0x0f;
          this.colors[base + i] = [r * 17, g * 17, b * 17];
        }
        this.dirty = true;
        break;
      }
    }
  }
  border(c) {
    for (let y = 0; y < 216; y++) for (let x = 0; x < 300; x++) {
      if (x < 6 || x >= 294 || y < 12 || y >= 204) this.pix[y * 300 + x] = c;
    }
    this.dirty = true;
  }
  tile(d, p, xor) {
    const c0 = d[p] & 0x0f, c1 = d[p + 1] & 0x0f;
    const row = d[p + 2] & 0x1f, col = d[p + 3] & 0x3f;
    const x0 = col * 6, y0 = row * 12;
    if (x0 + 6 > 300 || y0 + 12 > 216) return;
    for (let i = 0; i < 12; i++) {
      const bits = d[p + 4 + i] & 0x3f;
      for (let j = 0; j < 6; j++) {
        const c = (bits >> (5 - j)) & 1 ? c1 : c0;
        const k = (y0 + i) * 300 + x0 + j;
        this.pix[k] = xor ? (this.pix[k] ^ c) : c;
      }
    }
    this.dirty = true;
  }
  scroll(d, p, copy) {
    const color = d[p] & 0x0f;
    const h = d[p + 1] & 0x3f, v = d[p + 2] & 0x3f;
    const hCmd = (h & 0x30) >> 4, vCmd = (v & 0x30) >> 4;
    this.hOff = h & 0x07; this.vOff = v & 0x0f;
    const dx = hCmd === 1 ? 6 : hCmd === 2 ? -6 : 0;
    const dy = vCmd === 1 ? 12 : vCmd === 2 ? -12 : 0;
    if (dx || dy) {
      const src = this.pix.slice();
      for (let y = 0; y < 216; y++) for (let x = 0; x < 300; x++) {
        let sx = x - dx, sy = y - dy;
        let val;
        if (sx < 0 || sx >= 300 || sy < 0 || sy >= 216) {
          if (copy) { sx = (sx + 300) % 300; sy = (sy + 216) % 216; val = src[sy * 300 + sx]; } else val = color;
        } else val = src[sy * 300 + sx];
        this.pix[y * 300 + x] = val;
      }
    }
    this.dirty = true;
  }
  render() {
    const px = this.img.data, cols = this.colors;
    for (let i = 0, k = 0; i < this.pix.length; i++, k += 4) {
      const c = cols[this.pix[i]];
      px[k] = c[0]; px[k + 1] = c[1]; px[k + 2] = c[2]; px[k + 3] = 255;
    }
    this.ctx.putImageData(this.img, -this.hOff, -this.vOff);
    this.dirty = false;
  }
}
