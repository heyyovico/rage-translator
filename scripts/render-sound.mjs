#!/usr/bin/env node
/*
 * Renders the page's startup sting to a WAV file using the same synthesis the
 * browser plays (site/audio.js). No dependencies.
 *
 *   node scripts/render-sound.mjs out.wav
 */
import { writeFileSync } from "node:fs";
import { renderSting, SAMPLE_RATE } from "../site/audio.js";

const target = process.argv[2] ?? "startup-sting.wav";
const samples = renderSting();

const bytes = Buffer.alloc(44 + samples.length * 2);
bytes.write("RIFF", 0);
bytes.writeUInt32LE(36 + samples.length * 2, 4);
bytes.write("WAVE", 8);
bytes.write("fmt ", 12);
bytes.writeUInt32LE(16, 16);
bytes.writeUInt16LE(1, 20);
bytes.writeUInt16LE(1, 22);
bytes.writeUInt32LE(SAMPLE_RATE, 24);
bytes.writeUInt32LE(SAMPLE_RATE * 2, 28);
bytes.writeUInt16LE(2, 32);
bytes.writeUInt16LE(16, 34);
bytes.write("data", 36);
bytes.writeUInt32LE(samples.length * 2, 40);
samples.forEach((value, index) => {
  const clamped = Math.max(-1, Math.min(1, value));
  bytes.writeInt16LE(Math.round(clamped * 32767), 44 + index * 2);
});

writeFileSync(target, bytes);
process.stdout.write(`${target}: ${(samples.length / SAMPLE_RATE).toFixed(2)}s, ${Math.round(bytes.length / 1024)} KB\n`);
