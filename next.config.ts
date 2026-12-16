import type { NextConfig } from "next";

// cacheComponents is intentionally off: every page in this app shows live store data,
// so plain per-request server rendering is simpler to reason about and to explain.
const nextConfig: NextConfig = {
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
