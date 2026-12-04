import { handle } from 'hono/vercel';
import { vercel } from './adapters/http';
import { createApp } from './composition';

/**
 * Vercel function source. `pnpm --filter @pronto/api build:vercel` bundles it (with every
 * dependency, Node ESM cannot resolve the extensionless imports of the sources) into
 * `apps/api/api/index.mjs`, the file Vercel serves; vercel.json rewrites every path to it.
 * Environment variables come from the Vercel project; a missing one fails the cold start with
 * its NAME only. TESTNET only. The caller IP comes from the platform header
 * x-vercel-forwarded-for (set by Vercel's edge), never from the raw x-forwarded-for.
 */
const { app } = createApp(process.env, { clientIp: vercel });
const handler = handle(app);

export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const OPTIONS = handler;
// No default export: Vercel would treat it as a Node `(req, res)` handler and never respond.
