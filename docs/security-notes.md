# Security Notes and Dependency Upgrade Plan

## Non-Breaking Dependency Audit (`npm audit fix`)

Ran `npm audit fix` without `--force` (no major upgrades to Next 16 or Prisma 8). Transient non-breaking package updates were applied to `package-lock.json`.

## Remaining Vulnerabilities (Breaking Upgrades Only)

The remaining production/CLI vulnerabilities require breaking major-version changes:

| Package | Transitive Package(s) | Severity | Advisories | Runtime Exposure Assessment |
| --- | --- | --- | --- | --- |
| `next` (`^15.5.29`) | `postcss` (`<=8.5.22`) | High (postcss), Moderate (`next`) | GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q, GHSA-fxqj-rqcc-2cmp, GHSA-r28c-9q8g-f849 | Build-time CSS compilation only; user input is never compiled by PostCSS at request time. `npm audit fix --force` proposes jumping to `next@16.5.1`. |
| `prisma` (`^6.19.3`) | `@prisma/config` -> `deepmerge-ts` (`<8.0.0`), `effect` (`<=3.22.0`) | High | GHSA-ggr8-5vv4-36mx, GHSA-7589-6fvf-x4pw | CLI/config loader (`prisma.config.ts`) only, not executed on HTTP requests. `npm audit fix --force` proposes downgrading to `prisma@6.12.0` or upgrading across a major Prisma version. |

## Planned Major Upgrade Roadmap (Phase 2B Prep)

1. **Next.js 16 Upgrade (isolated branch)**
   - Verify `next-auth` (`5.0.0-beta.32` or stable v5) compatibility with Next 16 request/middleware APIs.
   - Review Next 16 async dynamic APIs and caching defaults, then run `npm run lint`, `npm run typecheck`, `npm run build`, unit tests, and Playwright E2E.
2. **Prisma Major Upgrade (isolated branch)**
   - Evaluate Prisma 7+ / 8 changes around `prisma.config.ts`, `@prisma/client` generator outputs, and raw SQL / RLS transaction handling.
   - Re-verify `prisma migrate deploy`, `prisma/migrations/*_rls/migration.sql` behavior under `kivi_app`, and seed idempotency before merging.
