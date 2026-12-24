import type { NextConfig } from "next";
import { buildIdFromEnv } from "@anchor-nights/kit/env";
import { validateBuildEnv } from "./src/lib/env";
import { eventImageRemotePatterns } from "@anchor-nights/kit/events/image-host";
import { securityHeaders } from "@anchor-nights/kit/auth/headers";
import { readSentryLabels } from "./src/lib/sentry/settings";

// Fails the build (and `next dev` start-up) with a message naming any missing or
// malformed variable, rather than shipping and failing on a pub night.
validateBuildEnv();

const nextConfig: NextConfig = {
  // Next 16.5's `next dev` writes an agent-rules block and an upgrade-reminders
  // block into AGENTS.md (a symlink to CLAUDE.md), and `next build` nudges
  // upgrades. This repo's agent rules live in CLAUDE.md alone, so both are off;
  // false also removes a block already written.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The shared kit ships TypeScript source, so Next compiles it with the app.
  transpilePackages: ["@anchor-nights/kit"],
  env: {
    // The release this bundle was built from (VERCEL_GIT_COMMIT_SHA). The
    // long-lived screens compare it with GET /api/build to pick up a new
    // release (src/hooks/use-build-check.ts). 'dev' outside Vercel, which
    // never triggers a reload.
    NEXT_PUBLIC_BUILD_ID: buildIdFromEnv(),
    // Built in so that the browser's error reports name the same deploy as the server's.
    ...readSentryLabels(),
  },
  images: {
    // Event artwork from the management app's event-images bucket and any place
    // in EVENT_IMAGE_BASE_URLS, and nothing else. The kit's events feed drops
    // any image URL outside these patterns
    // (@anchor-nights/kit/events/image-host), so the optimiser never refuses one.
    remotePatterns: eventImageRemotePatterns(),
  },
  // The auth standard's security headers on every response (section 3). The
  // CSP is Report-Only for now; move to cspMode: "enforce" after two weeks of
  // clean reports. Documented exceptions (CLAUDE.md, owner Peter, reviewed
  // quarterly): script-src 'unsafe-inline' because Next's inline scripts carry
  // no nonce yet, and style-src 'unsafe-inline' for React style attributes
  // and next/font. Event artwork comes through the image optimiser
  // (/_next/image), so img-src needs no extra host.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          cspMode: "report-only",
          extra: { scriptSrc: ["'unsafe-inline'"], styleSrc: ["'unsafe-inline'"] },
        }),
      },
    ];
  },
};

export default nextConfig;
