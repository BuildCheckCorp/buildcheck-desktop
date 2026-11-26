// Copies the built web frontend into ./renderer so that it gets packaged.
// Source: $FRONTEND_DIST, default ../buildcheck-frontend/dist.
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, process.env.FRONTEND_DIST || "../buildcheck-frontend/dist");
const target = resolve(root, "renderer");

if (!existsSync(resolve(source, "index.html"))) {
  console.error(
    `Frontend build not found in ${source}\n` +
      "Build it first (cd ../buildcheck-frontend && npm ci && npm run build) " +
      "or point FRONTEND_DIST to a folder with index.html.",
  );
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
console.log(`Frontend copied: ${source} -> ${target}`);
