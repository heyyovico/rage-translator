/*
 * Original 8-bit sound design, synthesised as raw samples so the browser and
 * the offline WAV renderer (scripts/render-sound.mjs) play the same thing.
 * Nothing is sampled from an existing game; every note is written here.
 */
export const SAMPLE_RATE = 44100;

const square = (phase) => (phase % 1 < 0.5 ? 1 : -1);
const triangle = (phase) => 4 * Math.abs(((phase % 1) + 1) % 1 - 0.5) - 1;

function envelope(t, start, length, attack, release) {
  const local = t - start;
  if (local < 0 || local > length) return 0;
  const rise = attack <= 0 ? 1 : Math.min(1, local / attack);
  const fall = release <= 0 ? 1 : Math.min(1, (length - local) / release);
  return Math.min(rise, fall);
}

function addNote(out, { freq, start, length, gain, wave = "square", glide = 0, attack = 0.006, release = 0.08 }) {
  let phase = 0;
  for (let i = Math.floor(start * SAMPLE_RATE); i < Math.min(out.length, (start + length) * SAMPLE_RATE); i += 1) {
    const t = i / SAMPLE_RATE;
    const local = t - start;
    const f = freq + (glide * local) / length;
    phase += f / SAMPLE_RATE;
    const sample = wave === "triangle" ? triangle(phase) : square(phase);
    out[i] += sample * gain * envelope(t, start, length, attack, release);
  }
}

function softClip(out, peak) {
  let max = 0;
  for (const value of out) max = Math.max(max, Math.abs(value));
  if (max === 0) return out;
  const scale = peak / max;
  for (let i = 0; i < out.length; i += 1) out[i] = Math.tanh(out[i] * scale * 1.2) / Math.tanh(1.2);
  return out;
}

/**
 * Title-screen sting, about one second: a bouncy low pair, a bright rising
 * run up an A-major pentatonic, then a soft resolving chord.
 */
export function renderSting() {
  const length = Math.ceil(SAMPLE_RATE * 1.05);
  const out = new Float32Array(length);

  // bouncy low note with a small upward lift, then its answer
  addNote(out, { freq: 110, start: 0, length: 0.17, gain: 0.5, glide: 26, wave: "square", release: 0.1 });
  addNote(out, { freq: 164.81, start: 0.13, length: 0.12, gain: 0.34, glide: 18, wave: "triangle", release: 0.08 });

  // bright rising run
  const run = [220, 277.18, 329.63, 369.99, 440, 554.37];
  run.forEach((freq, index) => {
    addNote(out, {
      freq,
      start: 0.27 + index * 0.055,
      length: 0.09,
      gain: 0.26 - index * 0.015,
      wave: "square",
      release: 0.05,
    });
  });

  // soft resolving chord underneath, held to the tail
  for (const [freq, gain] of [
    [220, 0.16],
    [277.18, 0.12],
    [329.63, 0.11],
    [440, 0.08],
  ]) {
    addNote(out, { freq, start: 0.6, length: 0.45, gain, wave: "triangle", attack: 0.03, release: 0.4 });
  }

  // a whisper of air on the first note so it reads as a machine starting up
  let noise = 0;
  for (let i = 0; i < SAMPLE_RATE * 0.05; i += 1) {
    noise = (noise * 0.72 + (Math.random() * 2 - 1) * 0.28) | 0;
    out[i] += (noise / 32768) * 0.05 * (1 - i / (SAMPLE_RATE * 0.05));
  }

  return softClip(out, 0.58);
}
