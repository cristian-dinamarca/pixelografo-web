// @ts-check
import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import sitemap from "@astrojs/sitemap";
import { loadEnv } from "vite";
import { isNoindexRoute } from "./src/utils/seo.ts";

// import.meta.env does not exist while this file loads: read the real
// environment and .env files instead of importing SITE_URL from consts.ts.
const { PUBLIC_SITE_URL } = loadEnv(
  process.env.NODE_ENV || "production",
  process.cwd(),
  "PUBLIC_",
);
const site = new URL(PUBLIC_SITE_URL || "http://localhost:4321");

export default defineConfig({
  site: site.origin,
  output: "server",
  security: {
    // Trust the proxy's Host and X-Forwarded-* headers only for this domain.
    // Without it Astro reports localhost and every visitor shares one IP.
    allowedDomains: [
      {
        hostname: site.hostname,
        protocol: site.protocol === "https:" ? "https" : "http",
      },
    ],
  },
  // Reviews accept videos of up to 40 MB.
  adapter: node({ mode: "standalone", bodySizeLimit: 48 * 1024 * 1024 }),
  prefetch: {
    prefetchAll: true,
    defaultStrategy: "hover",
  },
  integrations: [
    sitemap({
      filter: (page) => !isNoindexRoute(new URL(page).pathname),
    }),
  ],
  vite: { build: { cssTarget: "safari15.4" } },
});
