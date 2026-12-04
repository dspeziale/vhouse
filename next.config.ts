import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// versione mostrata nel footer: viene da package.json (npm run version:bump a ogni deploy)
const { version } = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as { version: string };

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: version },
  /* config options here */
  // lettura degli avvisi email (IMAP): librerie Node caricate senza bundling
  serverExternalPackages: ["imapflow", "mailparser"],
  cacheComponents: true,
  partialPrefetching: true,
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
