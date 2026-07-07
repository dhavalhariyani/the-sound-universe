/**
 * Client-direct-to-Blob upload handler. Large recordings never pass through
 * a function body — the browser uploads straight to Vercel Blob using a
 * short-lived token issued here, then calls POST /api/sounds with the
 * resulting URL to trigger analysis + persistence.
 */

import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { auth } from "@/auth";

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async () => {
        const session = await auth();
        if (!session?.user?.id) {
          throw new Error("Sign in required to upload.");
        }
        return {
          allowedContentTypes: ["audio/*", "video/webm"], // MediaRecorder sometimes reports video/webm for audio-only capture
          addRandomSuffix: true,
          access: "public", // set to "public" so redirects from the audio route work without extra signing
        };
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Upload failed." },
      { status: 400 }
    );
  }
}
