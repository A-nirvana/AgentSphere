/**
 * Stages a self-contained static deploy bundle in ./dist/ for easy drag-and-drop
 * deployment to Netlify, Cloudflare Pages, or Vercel (4 separate origin folders).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");

fs.rmSync(distDir, { recursive: true, force: true });
fs.cpSync(path.join(rootDir, "caller-site"), path.join(distDir, "caller-site"), { recursive: true });
fs.cpSync(path.join(rootDir, "runtime"), path.join(distDir, "caller-site/runtime"), {
  recursive: true,
  filter: (src) => !src.includes("__tests__")
});
fs.cpSync(path.join(rootDir, "consent"), path.join(distDir, "caller-site/consent"), { recursive: true });
fs.cpSync(path.join(rootDir, "frontend-panels"), path.join(distDir, "caller-site/frontend-panels"), { recursive: true });

for (const peer of ["travel", "hotel", "local-guide"]) {
  fs.cpSync(path.join(rootDir, `peer-sites/${peer}`), path.join(distDir, `peer-${peer}`), { recursive: true });
}

console.log("[OK] Staged deployable static bundles in ./dist/:");
console.log("  - dist/caller-site");
console.log("  - dist/peer-travel");
console.log("  - dist/peer-hotel");
console.log("  - dist/peer-local-guide");
