import type { NextConfig } from "next";

/** Sent with every answer. Nobody may put the site in a frame, and the page's own call is the only thing that needs the microphone. */
const HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  headers: () => [{ source: "/:path*", headers: HEADERS }],
};

export default nextConfig;
