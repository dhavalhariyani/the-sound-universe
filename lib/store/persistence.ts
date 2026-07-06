/**
 * Phase 2 persistence: nothing disappears.
 *
 * Analysis records (features + seed + birth time) live in localStorage;
 * original audio blobs live in IndexedDB so every sound stays listenable.
 * The interface is small on purpose — a real backend swaps in behind it later.
 */

import type { AudioFeatures } from "@/lib/audio/analyze";

export interface SoundRecord {
  /** seedHex doubles as the id: same sound → same record → same system. */
  seedHex: string;
  features: AudioFeatures;
  /** Epoch ms of first upload — the system's birth time (drives evolution). */
  createdAt: number;
  mimeType: string;
}

const LS_KEY = "sound-universe/records/v1";
const DB_NAME = "sound-universe";
const DB_STORE = "audio";

export function loadRecords(): SoundRecord[] {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SoundRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Persist a new sound. Returns the stored record (existing one if re-uploaded). */
export async function saveRecord(
  seedHex: string,
  features: AudioFeatures,
  blob: Blob
): Promise<SoundRecord> {
  const records = loadRecords();
  const existing = records.find((r) => r.seedHex === seedHex);
  if (existing) return existing; // same sound, same universe — already immortal

  const record: SoundRecord = {
    seedHex,
    features,
    createdAt: Date.now(),
    mimeType: blob.type || "audio/webm",
  };
  records.push(record);
  localStorage.setItem(LS_KEY, JSON.stringify(records));
  await putAudio(seedHex, blob).catch(() => {
    // Audio archival is best-effort; the universe itself needs only the record.
  });
  return record;
}

export async function getAudio(seedHex: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readonly");
      const req = tx.objectStore(DB_STORE).get(seedHex);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function putAudio(seedHex: string, blob: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put(blob, seedHex);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DB_STORE)) {
        req.result.createObjectStore(DB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
