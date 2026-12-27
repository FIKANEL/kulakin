import type { NextConfig } from "next";

// cacheComponents is intentionally off: every page in this app shows live store data,
// so plain per-request server rendering is simpler to reason about and to explain.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Frame-Options", value: "DENY" }, // nobody can put the approve button inside their own page
        { key: "X-Content-Type-Options", value: "nosniff" },
        // No script rule on purpose: Next.js starts pages with inline scripts, and React already escapes all text.
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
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
