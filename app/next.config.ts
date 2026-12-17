import type { NextConfig } from "next";

/**
 * Content-Security-Policy. App Router injects inline bootstrap scripts, so without per-request nonces
 * script-src needs 'unsafe-inline'; everything else is locked to our own origin (next/font self-hosts fonts).
 * 'unsafe-eval' only in `next dev` (React Refresh). Email previews render in <iframe sandbox="" srcDoc>, which
 * inherits this policy — so remote images/scripts inside stored e-mail HTML cannot load either.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // A second `next dev` (screenshots on a fresh demo DB) needs its own build folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // PGlite ships WASM + data files; keep it external so its assets resolve at runtime.
  serverExternalPackages: ["@electric-sql/pglite", "exceljs", "nodemailer", "pg", "unpdf"],
  // Self-hosting (deploy/Dockerfile): a standalone server bundle with only the files it needs. Vercel ignores this.
  ...(process.env.BUILD_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  outputFileTracingIncludes: {
    "/**": [
      "./node_modules/@electric-sql/pglite/dist/**/*.{wasm,data}",
      // exceljs pulls these in through a conditional "require.mjs" export that the tracer misses; without it every Excel download fails on the VPS
      "./node_modules/generator-function/**",
      "./node_modules/async-function/**",
      // unpdf loads its pdf.js build with a dynamic import; keep the whole dist folder in the standalone bundle
      "./node_modules/unpdf/dist/**",
    ],
  },
  poweredByHeader: false,
  // BOQ uploads go through server actions (default limit is 1 MB): Excel up to 8 MB, PDFs and photos up to 20 MB.
  experimental: {
    serverActions: { bodySizeLimit: "22mb" },
    // Screens already opened (or loaded on hover, see components/link.tsx) are kept in the browser for 5 minutes,
    // so going back to them is instant, like Sirah OS's 5-minute query cache. Every save calls revalidatePath,
    // which clears this cache, so your own changes always show; RefreshOnFocus brings in others' changes.
    staleTimes: { dynamic: 300, static: 300 },
    // Lets <Link unstable_dynamicOnHover> load the whole screen while the pointer rests on a link,
    // so most clicks find the screen already in the browser.
    dynamicOnHover: true,
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: CSP },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ],
    }];
  },
};

export default nextConfig;
