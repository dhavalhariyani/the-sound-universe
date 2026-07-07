/**
 * Server-side audio analysis. Fixes the cross-browser determinism bug:
 * decodeAudioData differs slightly between browsers, so the same file could
 * previously yield slightly different features depending on the visitor's
 * browser. This route is the ONE place new uploads are analyzed going
 * forward — see lib/audio/analyzeServer.ts.
 */

import { NextRequest, NextResponse } from "next/server";
import { analyzeAudioServer } from "@/lib/audio/analyzeServer";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength === 0) {
    return NextResponse.json({ error: "Empty audio payload." }, { status: 400 });
  }
  try {
    const result = await analyzeAudioServer(bytes);
    return NextResponse.json(result);
  } catch {
    // Don't leak ffmpeg's raw stderr (file paths, build config) to the client.
    return NextResponse.json({ error: "Could not analyze audio." }, { status: 422 });
  }
}
