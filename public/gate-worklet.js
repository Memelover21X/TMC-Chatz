// TMC Chatz "Strong" noise suppression: a noise gate.
// Quiet sound (keyboard clicks, fans, room noise) between words is turned right
// down; when you talk it opens straight away, then closes gently after you stop.
class NoiseGate extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: "threshold", defaultValue: -48, minValue: -90, maxValue: 0 }];
  }
  constructor() {
    super();
    this.gain = 1;
    this.hold = 0; // samples left before the gate starts closing
  }
  process(inputs, outputs, params) {
    const input = inputs[0], output = outputs[0];
    if (!input.length) return true;
    const ch = input[0];
    let sum = 0;
    for (let i = 0; i < ch.length; i++) sum += ch[i] * ch[i];
    const db = 10 * Math.log10(sum / ch.length + 1e-12);
    const open = db > params.threshold[0];
    if (open) this.hold = sampleRate * 0.25; // stay open 250 ms after speech
    else this.hold = Math.max(0, this.hold - ch.length);
    const target = open || this.hold > 0 ? 1 : 0.03;
    // fast attack (about 5 ms), slow release (about 150 ms)
    const rate = target > this.gain ? 1 - Math.exp(-1 / (sampleRate * 0.005)) : 1 - Math.exp(-1 / (sampleRate * 0.15));
    for (let c = 0; c < output.length; c++) {
      const src = input[c] || ch, dst = output[c];
      let g = this.gain;
      for (let i = 0; i < dst.length; i++) {
        g += (target - g) * rate;
        dst[i] = src[i] * g;
      }
      if (c === output.length - 1) this.gain = g;
    }
    return true;
  }
}
registerProcessor("tmc-noise-gate", NoiseGate);
