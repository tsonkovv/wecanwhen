import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** All files under dir, sorted, with POSIX-style relative paths. */
export function listFiles(dir) {
  const files = [];
  (function walk(d) {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else files.push({ rel: relative(dir, p).split("\\").join("/"), size: st.size, path: p });
    }
  })(dir);
  return files;
}
