import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev server only: phones on the home network open it by the Mac's LAN address (http://192.168.x.y:3000), which
  // Next blocks by default, leaving the page on the loading screen.
  allowedDevOrigins: ["192.168.*.*"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
