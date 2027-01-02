import type { NextConfig } from "next";

const allowedDevOrigins = (process.env.ALLOWED_DEV_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const includeDemoDb = process.env.INCLUDE_DEMO_DB?.trim() !== "0";
const tracedExcludes = [
  "./node_modules/sharp/**/*",
  "./node_modules/@img/**/*",
  "./node_modules/maplibre-gl/src/**/*",
  "./node_modules/maplibre-gl/build/**/*",
  "./node_modules/maplibre-gl/dist/*-dev.*",
  "./node_modules/maplibre-gl/dist/*.map",
  "./node_modules/maplibre-gl/dist/*.d.ts",
  ...(includeDemoDb ? [] : ["./node_modules/@electric-sql/pglite/**/*"]),
];

const nextConfig: NextConfig = {
  allowedDevOrigins,
  cacheComponents: true,
  partialPrefetching: false,
  experimental: {
    proxyClientMaxBodySize: "1mb",
    serverActions: { bodySizeLimit: "64kb" },
  },
  images: { unoptimized: true },
  output: "standalone",
  serverExternalPackages: ["@electric-sql/pglite"],
  outputFileTracingIncludes: {
    "/maplibre/[version]/[file]": [
      "./node_modules/maplibre-gl/package.json",
      "./node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs",
      "./node_modules/maplibre-gl/dist/maplibre-gl-shared.mjs",
    ],
    ...(includeDemoDb
      ? { "/*": ["./node_modules/@electric-sql/pglite/dist/**/*"] }
      : {}),
  },
  outputFileTracingExcludes: {
    "/*": tracedExcludes,
    "**": tracedExcludes,
  },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value:
              "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
      {
        source: "/:page(setup|invite|reset)",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};

const staticLandingConfig: NextConfig = {
  typescript: { ignoreBuildErrors: true },
  output: "export",
  pageExtensions: ["landing.tsx", "landing.ts"],
  images: { unoptimized: true },
  poweredByHeader: false,
};

export default process.env.STATIC_LANDING === "1"
  ? staticLandingConfig
  : nextConfig;
