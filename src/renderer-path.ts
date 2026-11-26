/** Maps app://buildcheck/... request paths to files of the bundled frontend. */
import { existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";

/**
 * Resolve a URL pathname to a file inside `root`.
 *
 * - existing files are served as is;
 * - any other path without a file extension is an application route
 *   (e.g. /b/{token}, /catalog) and gets index.html (single-page app fallback);
 * - missing assets and attempts to escape `root` return null (-> 404).
 */
export function resolveRendererFile(root: string, pathname: string): string | null {
  const base = resolve(root);
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) {
    return null;
  }
  const candidate = normalize(join(base, decoded));
  if (candidate !== base && !candidate.startsWith(base + sep)) {
    return null;
  }
  if (candidate !== base && existsSync(candidate) && statSync(candidate).isFile()) {
    return candidate;
  }
  if (extname(decoded) === "") {
    const index = join(base, "index.html");
    return existsSync(index) ? index : null;
  }
  return null;
}
