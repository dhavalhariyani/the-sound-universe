"use client";

/**
 * Minimal overlay UI: drop or record a sound, and it becomes a solar system.
 * Per the vision, the interface should disappear into the experience.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { upload } from "@vercel/blob/client";
import type { AnalyzedAudio } from "@/lib/audio/analyze";
import { generateSystem, type SolarSystem } from "@/lib/universe/systemGenerator";
import { saveRecord, type SoundRecord } from "@/lib/store/persistence";
import {
  condensedWorlds,
  IGNITION_MATTER,
  startLiveSession,
  type LiveLevels,
  type LiveSession,
} from "@/lib/audio/live";

type Phase = "idle" | "uploading" | "error";

/** Analysis always runs server-side now — the one path new sounds go through. */
async function analyzeViaApi(blob: Blob): Promise<AnalyzedAudio> {
  const res = await fetch("/api/analyze", { method: "POST", body: blob });
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({ error: null }));
    throw new Error(error || "Could not analyze audio.");
  }
  return res.json();
}

/**
 * Signed-in persistence: upload straight to Blob (no function body-size
 * limit), then let the server re-derive features from the stored bytes
 * rather than trusting client-supplied ones — the server never trusts a
 * client's analysis of what it's uploading.
 */
async function saveRemote(blob: Blob, seedHex: string): Promise<SoundRecord> {
  const { url } = await upload(`recordings/${seedHex}`, blob, {
    access: "public",
    handleUploadUrl: "/api/sounds/upload-url",
  });
  const res = await fetch("/api/sounds", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blobUrl: url, mimeType: blob.type || "audio/webm" }),
  });
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({ error: null }));
    throw new Error(error || "Could not save your sound.");
  }
  return res.json();
}

export function SoundDrop({
  onBorn,
  onLive,
}: {
  onBorn: (system: SolarSystem, record: SoundRecord) => void;
  /** Called with live levels when a mic session starts, null when it ends. */
  onLive: (levels: LiveLevels | null) => void;
}) {
  const { data: authSession } = useSession();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [forgeStatus, setForgeStatus] = useState("");
  const sessionRef = useRef<LiveSession | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Live creation readout while the mic is open.
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      const levels = sessionRef.current?.levels;
      if (!levels) return;
      const worlds = condensedWorlds(levels.cumulative);
      setForgeStatus(
        levels.cumulative < IGNITION_MATTER
          ? "gathering matter…"
          : worlds === 0
            ? "★ ignition"
            : `★ ignited · ${worlds} world${worlds === 1 ? "" : "s"} condensed`
      );
    }, 400);
    return () => clearInterval(id);
  }, [recording]);

  const ingest = useCallback(
    async (blob: Blob) => {
      setPhase("uploading");
      setError("");
      try {
        const { features, seedHex } = await analyzeViaApi(blob);
        // Persist-only gate: signing in only affects WHERE this is saved
        // (server vs. this browser) — anonymous visitors keep full local
        // persistence exactly as before, no account required to create or
        // keep a galaxy.
        const record = authSession?.user
          ? await saveRemote(blob, seedHex)
          : await saveRecord(seedHex, features, blob);
        onBorn(generateSystem(features, seedHex), record);
        setPhase("idle");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not read that sound.");
        setPhase("error");
      }
    },
    [onBorn, authSession]
  );

  const startRecording = useCallback(async () => {
    try {
      const session = await startLiveSession((blob) => {
        onLive(null);
        ingest(blob);
      });
      sessionRef.current = session;
      onLive(session.levels);
      setRecording(true);
      setError("");
      setPhase("idle");
    } catch {
      setError("Microphone unavailable.");
      setPhase("error");
    }
  }, [ingest, onLive]);

  const stopRecording = useCallback(() => {
    sessionRef.current?.stop();
    sessionRef.current = null;
    setRecording(false);
  }, []);

  return (
    <div
      className="overlay"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files[0];
        if (f) ingest(f);
      }}
    >
      {dragOver && <div className="drop-hint">release to create matter</div>}

      <header className="brand">the sound universe</header>

      <div className="dock">
        {phase === "uploading" ? (
          <div className="status">condensing matter…</div>
        ) : recording ? (
          <>
            <div className="status forge-status">{forgeStatus}</div>
            <button className="pill recording" onClick={stopRecording}>
              ◼ birth this sound
            </button>
          </>
        ) : (
          <>
            <button className="pill" onClick={startRecording}>
              ● record a sound
            </button>
            <button className="pill ghost" onClick={() => fileInputRef.current?.click()}>
              drop or choose audio
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) ingest(f);
                e.target.value = "";
              }}
            />
          </>
        )}
        {phase === "error" && <div className="status error">{error}</div>}
      </div>
    </div>
  );
}
