// Mudança de tom em tempo real (sem alterar a velocidade): duas cabeças de leitura
// sobre um buffer circular, com janelas triangulares cruzadas.
class PitchShifter extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'ratio', defaultValue: 1, minValue: 0.5, maxValue: 2 }]; }
  constructor() {
    super();
    this.W = Math.round(sampleRate * 0.06); // janela de ~60 ms
    this.N = this.W * 4;
    this.buf = [new Float32Array(this.N), new Float32Array(this.N)];
    this.w = 0;
    this.phase = 0;
  }
  read(b, pos) {
    const N = this.N;
    pos = ((pos % N) + N) % N;
    const i = Math.floor(pos), f = pos - i;
    return b[i] * (1 - f) + b[(i + 1) % N] * f;
  }
  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    if (!input || !input.length) return true;
    const ratio = params.ratio.length ? params.ratio[0] : 1;
    const frames = output[0].length;
    const chs = Math.min(2, output.length);
    if (Math.abs(ratio - 1) < 1e-4) {
      for (let c = 0; c < chs; c++) {
        const inp = input[c] || input[0];
        output[c].set(inp);
        const b = this.buf[c];
        for (let n = 0; n < frames; n++) b[(this.w + n) % this.N] = inp[n];
      }
      this.w = (this.w + frames) % this.N;
      return true;
    }
    const W = this.W, step = (1 - ratio) / W;
    for (let n = 0; n < frames; n++) {
      const p1 = this.phase, p2 = (this.phase + 0.5) % 1;
      const g1 = 1 - Math.abs(2 * p1 - 1), g2 = 1 - Math.abs(2 * p2 - 1);
      for (let c = 0; c < chs; c++) {
        const inp = input[c] || input[0];
        const b = this.buf[c];
        b[this.w] = inp[n];
        output[c][n] = this.read(b, this.w - p1 * W - 1) * g1 + this.read(b, this.w - p2 * W - 1) * g2;
      }
      this.w = (this.w + 1) % this.N;
      this.phase += step;
      this.phase -= Math.floor(this.phase);
    }
    return true;
  }
}
registerProcessor('pitch-shifter', PitchShifter);
