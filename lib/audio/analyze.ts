/**
 * Deterministic audio analysis.
 *
 * Decodes audio to PCM at a fixed sample rate and runs our own DFT-based
 * feature extraction over it. No AnalyserNode, no realtime timing — the same
 * file always produces the same AudioFeatures, which is the root of the
 * universe's determinism guarantee.
 */

export interface AudioFeatures {
  /** Overall RMS energy, 0–1 (normalized). */
  energy: number;
  /** Dynamic range: gap between loud and quiet passages, 0–1. */
  dynamicRange: number;
  /** Spectral centroid in Hz — the "brightness" of the sound. */
  spectralCentroid: number;
  /** Energy balance across low/mid/high bands, each 0–1, sums to 1. */
  bands: { low: number; mid: number; high: number };
  /** Zero-crossing rate, 0–1 — noisiness / percussiveness proxy. */
  zcr: number;
  /** Spectral entropy, 0–1 — tonal (low) vs chaotic (high). */
  entropy: number;
  /** Harmonic ratio, 0–1 — how much energy sits in harmonic peaks. */
  harmonicity: number;
  /** Fraction of the clip that is (near) silence, 0–1. */
  silenceRatio: number;
  /** Stability of the rhythmic pulse, 0–1. */
  rhythmStability: number;
  /** Estimated tempo in BPM (0 when no pulse is detectable). */
  tempo: number;
  /** Duration in seconds. */
  duration: number;
}

export interface AnalyzedAudio {
  features: AudioFeatures;
  /** SHA-256 hex digest of the raw file bytes — the universe seed. */
  seedHex: string;
}

const SAMPLE_RATE = 22050;
const FRAME = 2048;
const HOP = 1024;
const SILENCE_RMS = 0.004;

export async function analyzeAudio(file: Blob): Promise<AnalyzedAudio> {
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const seedHex = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const pcm = await decodeToMono(bytes.slice(0), SAMPLE_RATE);
  const features = extractFeatures(pcm, SAMPLE_RATE);
  return { features, seedHex };
}

async function decodeToMono(bytes: ArrayBuffer, rate: number): Promise<Float32Array> {
  // Probe decode to learn duration, then re-decode at the fixed rate.
  const probe = new OfflineAudioContext(1, rate, rate);
  const probeBuf = await probe.decodeAudioData(bytes.slice(0));
  const length = Math.max(1, Math.ceil(probeBuf.duration * rate));
  const ctx = new OfflineAudioContext(1, length, rate);
  const buf = await ctx.decodeAudioData(bytes);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  const rendered = await ctx.startRendering();
  return rendered.getChannelData(0);
}

function extractFeatures(pcm: Float32Array, rate: number): AudioFeatures {
  const duration = pcm.length / rate;
  const frameCount = Math.max(1, Math.floor((pcm.length - FRAME) / HOP) + 1);

  const rmsPerFrame: number[] = [];
  const centroids: number[] = [];
  const entropies: number[] = [];
  const harmonicities: number[] = [];
  let low = 0, mid = 0, high = 0;
  let zeroCrossings = 0;

  const window = hann(FRAME);
  const re = new Float32Array(FRAME);
  const im = new Float32Array(FRAME);

  for (let f = 0; f < frameCount; f++) {
    const start = f * HOP;
    let sum = 0;
    for (let i = 0; i < FRAME; i++) {
      const s = pcm[start + i] ?? 0;
      sum += s * s;
      re[i] = s * window[i];
      im[i] = 0;
      if (i > 0 && (pcm[start + i - 1] ?? 0) * s < 0) zeroCrossings++;
    }
    const rms = Math.sqrt(sum / FRAME);
    rmsPerFrame.push(rms);
    if (rms < SILENCE_RMS) continue; // skip spectral stats on silent frames

    fft(re, im);
    const half = FRAME / 2;
    let mag = 0, weighted = 0, entropy = 0;
    let lowE = 0, midE = 0, highE = 0;
    const mags = new Float32Array(half);
    for (let k = 1; k < half; k++) {
      const m = Math.hypot(re[k], im[k]);
      mags[k] = m;
      const freq = (k * rate) / FRAME;
      mag += m;
      weighted += m * freq;
      if (freq < 250) lowE += m;
      else if (freq < 2000) midE += m;
      else highE += m;
    }
    if (mag > 0) {
      centroids.push(weighted / mag);
      for (let k = 1; k < half; k++) {
        const p = mags[k] / mag;
        if (p > 0) entropy -= p * Math.log2(p);
      }
      entropies.push(entropy / Math.log2(half)); // normalize to 0–1
      harmonicities.push(harmonicRatio(mags, rate));
      low += lowE; mid += midE; high += highE;
    }
  }

  const totalBand = low + mid + high || 1;
  const rmsSorted = [...rmsPerFrame].sort((a, b) => a - b);
  const p95 = rmsSorted[Math.floor(rmsSorted.length * 0.95)] ?? 0;
  const p10 = rmsSorted[Math.floor(rmsSorted.length * 0.1)] ?? 0;
  const silentFrames = rmsPerFrame.filter((r) => r < SILENCE_RMS).length;
  const { tempo, stability } = estimateRhythm(rmsPerFrame, rate / HOP);

  return {
    energy: clamp01(mean(rmsPerFrame) * 6),
    dynamicRange: clamp01(p95 - p10 > 0 ? (p95 - p10) / (p95 + 1e-6) : 0),
    spectralCentroid: mean(centroids) || 0,
    bands: { low: low / totalBand, mid: mid / totalBand, high: high / totalBand },
    zcr: clamp01(zeroCrossings / pcm.length / 0.5),
    entropy: mean(entropies) || 0,
    harmonicity: mean(harmonicities) || 0,
    silenceRatio: silentFrames / rmsPerFrame.length,
    rhythmStability: stability,
    tempo,
    duration,
  };
}

/** Fraction of spectral energy within ±1 bin of integer multiples of the strongest peak. */
function harmonicRatio(mags: Float32Array, rate: number): number {
  const half = mags.length;
  let peak = 1;
  for (let k = 2; k < half / 2; k++) if (mags[k] > mags[peak]) peak = k;
  if (mags[peak] <= 0) return 0;
  let harmonic = 0, total = 0;
  for (let k = 1; k < half; k++) {
    total += mags[k];
    const ratio = k / peak;
    if (Math.abs(ratio - Math.round(ratio)) * peak <= 1) harmonic += mags[k];
  }
  return total > 0 ? harmonic / total : 0;
}

/** Autocorrelation of the onset-strength envelope → tempo + pulse stability. */
function estimateRhythm(rms: number[], frameRate: number): { tempo: number; stability: number } {
  if (rms.length < 16) return { tempo: 0, stability: 0 };
  const onset = rms.map((v, i) => Math.max(0, v - (rms[i - 1] ?? v)));
  const m = mean(onset);
  const centered = onset.map((v) => v - m);
  const minLag = Math.round((60 / 220) * frameRate); // 220 BPM
  const maxLag = Math.min(centered.length - 1, Math.round((60 / 40) * frameRate)); // 40 BPM
  let bestLag = 0, bestCorr = 0, norm = 0;
  for (const v of centered) norm += v * v;
  if (norm === 0) return { tempo: 0, stability: 0 };
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0;
    for (let i = lag; i < centered.length; i++) c += centered[i] * centered[i - lag];
    c /= norm;
    if (c > bestCorr) { bestCorr = c; bestLag = lag; }
  }
  if (bestLag === 0) return { tempo: 0, stability: 0 };
  return {
    tempo: Math.round((60 * frameRate) / bestLag),
    stability: clamp01(bestCorr * 2),
  };
}

/** In-place radix-2 Cooley–Tukey FFT. Length must be a power of two. */
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang), wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1, curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k], uIm = im[i + k];
        const vRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm;
        const vIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe;
        re[i + k] = uRe + vRe; im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe; im[i + k + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

function hann(n: number): Float32Array {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
  return w;
}

const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
