/**
 * Server-side counterpart to lib/audio/analyze.ts's analyzeAudio(). Same
 * seed hashing and the exact same extractFeatures() math — only the decode
 * step differs. This is the ONE code path new uploads run through after
 * cutover; see lib/audio/analyze.ts for why the browser path must not be
 * revived or reconciled against this one.
 *
 * Decoding uses ffmpeg (via ffmpeg-static) rather than a native Web Audio
 * API port: MediaRecorder produces audio/webm;codecs=opus for every live
 * recording, and that codec has no support in the alternatives evaluated
 * (node-web-audio-api's bundled decoder does not support Opus/WebM at all —
 * confirmed by testing, not assumed). ffmpeg is decode-format-agnostic,
 * which matters more here than bit-for-bit parity with any one browser.
 */

import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { extractFeatures, hashSeed, SAMPLE_RATE, type AnalyzedAudio } from "./analyze";

export async function analyzeAudioServer(bytes: ArrayBuffer): Promise<AnalyzedAudio> {
  const seedHex = await hashSeed(bytes.slice(0));
  const pcm = await decodeToMono(bytes, SAMPLE_RATE);
  const features = extractFeatures(pcm, SAMPLE_RATE);
  return { features, seedHex };
}

/**
 * ffmpeg needs real input/output files when decoding compressed container
 * formats (stdin piping is unreliable for WebM/Opus specifically) — a
 * short-lived temp dir keeps this self-contained and cleaned up per call.
 */
async function decodeToMono(bytes: ArrayBuffer, rate: number): Promise<Float32Array> {
  const dir = await mkdtemp(join(tmpdir(), "sound-universe-"));
  const inPath = join(dir, "in");
  try {
    await writeFile(inPath, Buffer.from(bytes));
    const raw = await runFfmpeg(inPath, rate);
    const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const samples = new Float32Array(raw.length / 2);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = view.getInt16(i * 2, true) / 32768;
    }
    return samples;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function runFfmpeg(inPath: string, rate: number): Promise<Buffer> {
  const bin: string | null = ffmpegPath;
  if (!bin) throw new Error("ffmpeg binary not found.");
  return new Promise<Buffer>((resolve, reject) => {
    execFile(
      bin,
      ["-y", "-i", inPath, "-f", "s16le", "-ac", "1", "-ar", String(rate), "-"],
      { maxBuffer: 1024 * 1024 * 200, encoding: "buffer" },
      (err: Error | null, stdout: Buffer) => {
        if (err) reject(err);
        else resolve(stdout);
      }
    );
  });
}
