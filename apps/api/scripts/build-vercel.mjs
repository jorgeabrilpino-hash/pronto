// Bundles the Vercel entry (src/vercel-entry.ts) and every dependency into api/index.mjs.
// Needed because Node ESM cannot resolve the extensionless relative imports of the sources.
// Run from apps/api: `pnpm build:vercel`, then deploy from the repository root with `vercel deploy`.
import { spawnSync } from 'node:child_process';

const banner = "import{createRequire as __cr}from'node:module';var require=__cr(import.meta.url);";
const command = [
  'pnpm dlx esbuild@0.28.2 src/vercel-entry.ts',
  '--bundle --platform=node --format=esm --target=node22',
  '--outfile=api/index.mjs --external:pg-native --log-level=warning',
  `--banner:js="${banner}"`,
].join(' ');

const r = spawnSync(command, { shell: true, stdio: 'inherit' });
process.exit(r.status ?? 1);
