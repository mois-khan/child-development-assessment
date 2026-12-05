import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The report PDF snapshot (lib/pdf/generate.ts) launches Chromium inside
  // the serverless function. These packages must stay as real node_modules
  // rather than being bundled, and Chromium's compressed binary (in bin/)
  // must be traced into the report-ready function or it cannot start.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  outputFileTracingIncludes: {
    // App Router routes are traced under their internal ".../route" name.
    "/api/notifications/report-ready/route": ["./node_modules/@sparticuz/chromium/bin/**"],
  },
  webpack: (config, { dev }) => {
    // Windows dev builds intermittently fail to rename the webpack pack
    // cache file (ENOENT), corrupting the cache and dropping routes (404s)
    // until a full restart. In-memory caching in dev sidesteps that disk
    // write entirely (still faster than no cache at all).
    if (dev) {
      config.cache = { type: "memory" };
    }
    return config;
  },
};

export default nextConfig;
