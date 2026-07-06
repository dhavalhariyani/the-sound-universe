/**
 * Live audio session: streams microphone levels for the real-time formation
 * show while a MediaRecorder captures the definitive blob. The live levels
 * are presentation-only — the permanent universe is always generated from the
 * recorded bytes through the deterministic pipeline.
 */

export interface LiveLevels {
  /** Instantaneous loudness 0–1. */
  level: number;
  /** Spectral centroid in Hz. */
  centroid: number;
  /** Spectral flatness 0–1 — noisy vs tonal. */
  noisiness: number;
  /** Integrated loudness over the session — total matter gathered. */
  cumulative: number;
  /** Seconds since the session started. */
  elapsed: number;
  /**
   * Onset strength 0–1: spikes on beats, drum hits, note attacks
   * (spectral flux against its own running average). Decays fast.
   */
  onset: number;
  /** Dominant pitch in Hz (strongest spectral peak, 60–2500 Hz), smoothed. */
  pitchHz: number;
}

export interface LiveSession {
  levels: LiveLevels;
  stop: () => void;
}

/** Matter needed before the protostar ignites — a few seconds of real sound. */
export const IGNITION_MATTER = 0.6;
/** Additional matter per condensed world. */
const MATTER_PER_WORLD = 2.2;
export const MAX_LIVE_WORLDS = 10;

/** How many worlds have condensed from the gathered matter so far. */
export function condensedWorlds(cumulative: number): number {
  return Math.min(
    MAX_LIVE_WORLDS,
    Math.max(0, Math.floor((cumulative - IGNITION_MATTER) / MATTER_PER_WORLD))
  );
}

export async function startLiveSession(onBlob: (blob: Blob) => void): Promise<LiveSession> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.75;
  ctx.createMediaStreamSource(stream).connect(analyser);

  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.start();

  const levels: LiveLevels = {
    level: 0, centroid: 0, noisiness: 0, cumulative: 0, elapsed: 0, onset: 0, pitchHz: 0,
  };
  const bins = new Uint8Array(analyser.frequencyBinCount);
  const prevBins = new Float32Array(analyser.frequencyBinCount);
  const binHz = ctx.sampleRate / analyser.fftSize;
  const pitchLo = Math.max(1, Math.round(60 / binHz));
  const pitchHi = Math.min(bins.length - 1, Math.round(2500 / binHz));
  const started = performance.now();
  let last = started;
  let fluxAvg = 0;
  let raf = 0;

  const tick = () => {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;

    analyser.getByteFrequencyData(bins);
    let sum = 0, weighted = 0, logSum = 0, nonZero = 0, flux = 0;
    let peakBin = pitchLo, peakVal = 0;
    for (let i = 1; i < bins.length; i++) {
      const v = bins[i] / 255;
      sum += v;
      weighted += v * i * binHz;
      if (v > 0) {
        logSum += Math.log(v);
        nonZero++;
      }
      // Spectral flux: only rising energy counts toward an onset.
      flux += Math.max(0, v - prevBins[i]);
      prevBins[i] = v;
      if (i >= pitchLo && i <= pitchHi && v > peakVal) {
        peakVal = v;
        peakBin = i;
      }
    }
    flux /= bins.length;

    // Broadband energy plus the strongest peak, so pure tones (voice, sung
    // notes) register as loud as noise with the same perceived volume.
    levels.level = Math.min(1, (sum / bins.length) * 3 + peakVal * 0.5);
    levels.centroid = sum > 0 ? weighted / sum : 0;
    // Flatness: geometric mean / arithmetic mean of the nonzero spectrum.
    levels.noisiness =
      nonZero > 0 && sum > 0 ? Math.min(1, Math.exp(logSum / nonZero) / (sum / nonZero)) : 0;
    levels.cumulative += levels.level * dt;
    levels.elapsed = (now - started) / 1000;

    // Onset: flux spiking above its own running average → a musical event.
    fluxAvg = fluxAvg * 0.95 + flux * 0.05;
    const spike = flux - (fluxAvg * 1.6 + 0.004);
    levels.onset = spike > 0
      ? Math.min(1, spike / (fluxAvg + 1e-3) / 2)
      : Math.max(0, levels.onset - dt * 6); // fast decay between hits

    // Dominant pitch, smoothed so vibrato doesn't jitter the mapping.
    if (peakVal > 0.12) {
      const hz = peakBin * binHz;
      levels.pitchHz = levels.pitchHz === 0 ? hz : levels.pitchHz * 0.8 + hz * 0.2;
    }

    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    levels,
    stop: () => {
      cancelAnimationFrame(raf);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close();
        onBlob(new Blob(chunks, { type: recorder.mimeType }));
      };
      recorder.stop();
    },
  };
}
