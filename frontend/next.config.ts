import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export: plain HTML/CSS/JS files that can be served from the
  // ethio-edu-frontend S3 bucket (behind a CDN) with no server to run or pay for.
  output: "export",
  // /courses/ -> courses/index.html, which plain object storage can serve directly.
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
