import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Node-only libraries: don't bundle them
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer", "pg", "@prisma/adapter-pg", "unpdf", "node-cron"],
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb", // resume upload
    },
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
