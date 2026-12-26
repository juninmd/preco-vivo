import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

const SLOTS = 'const BUILD = "dev";\nconst ASSETS = [];';

/** Fills the two slots of sw.js. `BUILD` changes with the file list, so each deploy gets its own cache. */
export function stampServiceWorker(source: string, files: string[]): string {
  if (!source.includes(SLOTS)) throw new Error("sw.js lost its BUILD/ASSETS slots");
  const assets = files.map((f) => `/${f}`).sort();
  const build = createHash("sha256").update(assets.join("\n")).digest("hex").slice(0, 12);
  return source.replace(SLOTS, `const BUILD = "${build}";\nconst ASSETS = ${JSON.stringify(assets)};`);
}

/** Writes the hashed files of this build into dist/sw.js so the app opens offline after one visit. */
export function serviceWorkerAssets(): Plugin {
  return {
    name: "preco-vivo:sw-assets",
    apply: "build",
    writeBundle({ dir = "dist" }, bundle) {
      const path = join(dir, "sw.js");
      const files = Object.keys(bundle).filter((f) => f.startsWith("assets/") && !f.endsWith(".map"));
      writeFileSync(path, stampServiceWorker(readFileSync(path, "utf8"), files));
    },
  };
}
