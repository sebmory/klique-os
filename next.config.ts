import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    ...(process.env.KLIQUE_BUILD_WORKERS === "2" ? { cpus: 2 } : {}),
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
  headers() {
    return [
      {
        source: "/dossier/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
