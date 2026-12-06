import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "playwright",
    "axe-core",
    "pdf2json",
    "pdf-parse",
    "mammoth",
    "sharp",
    "tesseract.js",
    "jsdom",
  ],
  experimental: {
    proxyClientMaxBodySize: "50mb",
  },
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