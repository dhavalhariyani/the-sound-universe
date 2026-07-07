import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ffmpeg-static ships a platform binary; keep Next from trying to
  // bundle/trace it and just require() it at runtime instead.
  serverExternalPackages: ["ffmpeg-static"],
};

export default nextConfig;
