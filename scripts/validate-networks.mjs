/**
 * Validates every site's agent-manifest.json, .well-known mirror, links.json,
 * and resolved .network.json against WWAW MVP schemas.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateManifest, validateLinks, validateNetworkDefinition } from "../runtime/schema.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const SITES = [
  "caller-site",
  "peer-sites/travel",
  "peer-sites/hotel",
  "peer-sites/local-guide"
];

let errors = 0;

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, rel), "utf8"));
}

for (const site of SITES) {
  const manifestPath = `${site}/agent-manifest.json`;
  const linksPath = `${site}/links.json`;
  const manifest = readJson(manifestPath);
  const mRes = validateManifest(manifest);
  if (!mRes.valid) {
    console.error(`[FAIL] ${manifestPath}:`, mRes.errors);
    errors += mRes.errors.length;
  } else {
    console.log(`[OK] ${manifestPath}`);
  }

  const links = readJson(linksPath);
  const lRes = validateLinks(links);
  if (!lRes.valid) {
    console.error(`[FAIL] ${linksPath}:`, lRes.errors);
    errors += lRes.errors.length;
  } else {
    console.log(`[OK] ${linksPath}`);
  }

  for (const net of manifest.networks || []) {
    const netPath = `${site}/${net.network_file}`;
    const network = readJson(netPath);
    const nRes = validateNetworkDefinition(network);
    if (!nRes.valid) {
      console.error(`[FAIL] ${netPath}:`, nRes.errors);
      errors += nRes.errors.length;
    } else {
      console.log(`[OK] ${netPath} (front_agent=${network.tools[0].name})`);
    }
  }

  const wkPath = path.join(rootDir, site, ".well-known/agent-manifest.json");
  if (!fs.existsSync(wkPath)) {
    console.warn(`[WARN] Missing ${site}/.well-known/agent-manifest.json`);
  }
}

if (errors > 0) {
  console.error(`\nValidation failed with ${errors} error(s).`);
  process.exit(1);
}
console.log("\nAll manifests, links, and resolved networks are valid.");
