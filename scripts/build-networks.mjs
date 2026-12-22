/**
 * Compiles all Neuro SAN .hocon source networks into resolved data-only .network.json
 * artifacts and validates them against the WWAW MVP schema.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseHocon } from "../runtime/hocon-parser.mjs";
import { validateNetworkDefinition } from "../runtime/schema.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const TARGETS = [
  { hocon: "caller-site/networks/agentsphere.hocon", out: "caller-site/networks/agentsphere.network.json" },
  { hocon: "peer-sites/travel/networks/travel.hocon", out: "peer-sites/travel/networks/travel.network.json" },
  { hocon: "peer-sites/hotel/networks/hotel.hocon", out: "peer-sites/hotel/networks/hotel.network.json" },
  { hocon: "peer-sites/local-guide/networks/local-guide.hocon", out: "peer-sites/local-guide/networks/local-guide.network.json" }
];

let failed = false;

for (const target of TARGETS) {
  const srcPath = path.join(rootDir, target.hocon);
  const outPath = path.join(rootDir, target.out);
  if (!fs.existsSync(srcPath)) {
    console.error(`[FAIL] Missing HOCON source: ${target.hocon}`);
    failed = true;
    continue;
  }

  try {
    const raw = fs.readFileSync(srcPath, "utf8");
    const parsed = parseHocon(raw);
    const check = validateNetworkDefinition(parsed);
    if (!check.valid) {
      console.error(`[FAIL] Schema invalid for ${target.hocon}:`);
      for (const e of check.errors) console.error(`  - ${e}`);
      failed = true;
      continue;
    }
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(parsed, null, 2) + "\n", "utf8");
    console.log(`[OK] ${target.hocon} -> ${target.out} (${parsed.tools.length} agents)`);
  } catch (err) {
    console.error(`[FAIL] ${target.hocon}: ${err.message}`);
    failed = true;
  }
}

if (failed) process.exit(1);
