import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Native/parsing libraries used by the server-side renderer.
  serverExternalPackages: ["sharp", "satori", "opentype.js", "ffmpeg-static"],
  // Ship the bundled ffmpeg binary with the server functions that render reels.
  outputFileTracingIncludes: { "/api/**": ["./node_modules/ffmpeg-static/ffmpeg"] },
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
