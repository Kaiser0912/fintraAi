import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Instant tabs: keep pages already visited (and prefetched tabs) in the
  // client router for 5 minutes, so switching back is not a server round trip
  // to Sydney. Screens fetch their own data, which stays fresh separately.
  experimental: {
    staleTimes: { dynamic: 300, static: 300 },
  },
  // Force Next.js/Turbopack to transpile ESM-only packages in the unified
  // ecosystem so react-markdown and remark-gfm work correctly in both SSR
  // and client bundles.
  transpilePackages: [
    "react-markdown",
    "remark-gfm",
    "remark",
    "remark-parse",
    "unified",
    "vfile",
    "vfile-message",
    "unist-util-stringify-position",
    "mdast-util-gfm",
    "mdast-util-to-markdown",
    "micromark-extension-gfm",
  ],
};

export default nextConfig;
