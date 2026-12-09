import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  // Keep the development badge from covering Carrot’s starting position.
  devIndicators: false,
  async rewrites() {
    return [
      { source: "/", destination: "/en" },
      { source: "/about", destination: "/en/about" },
    ];
  },
  async redirects() {
    return [
      {
        source: "/:locale(en|ja)/:page(play|muji|nypl)",
        destination: "https://konatsukoko.com/:page",
        permanent: false,
      },
      // Client-side (RSC) navigations use /en directly so they stay soft
      // navigations; only document requests are redirected to the public URL.
      { source: "/en", missing: [{ type: "header", key: "rsc" }], destination: "/", permanent: false },
      { source: "/en/:path+", missing: [{ type: "header", key: "rsc" }], destination: "/:path+", permanent: false },
    ];
  },
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default createNextIntlPlugin("./i18n/request.ts")(nextConfig);
