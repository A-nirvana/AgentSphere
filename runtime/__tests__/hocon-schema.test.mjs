import test from "node:test";
import assert from "node:assert/strict";
import { parseHocon } from "../hocon-parser.mjs";
import { validateNetworkDefinition, validateManifest, validateLinks } from "../schema.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("HOCON parser parses comments, triple-quoted strings, and trailing commas", () => {
  const sample = `{
    # comment
    llm_config: { model_name: "gpt-4o-mini", }
    max_steps = 8
    // line comment
    tools: [
      {
        name: "front"
        function: { description: "Entry agent" }
        instructions: """
Line 1
Line 2
"""
        tools: []
      },
    ]
  }`;
  const out = parseHocon(sample);
  assert.equal(out.max_steps, 8);
  assert.equal(out.tools[0].name, "front");
  assert.ok(out.tools[0].instructions.includes("Line 1"));
  const res = validateNetworkDefinition(out);
  assert.equal(res.valid, true, res.errors.join("; "));
});

test("HOCON parser rejects runtime include directives", () => {
  assert.throws(() => parseHocon('{ include "secret.hocon" }'), /include/i);
});

test("HOCON parser rejects unresolved substitutions", () => {
  assert.throws(() => parseHocon('{ llm_config: { model_name: "${MISSING_VAR}" } }'), /unresolved/i);
});

test("All site manifests, links, and resolved networks pass schema validation", () => {
  for (const site of ["caller-site", "peer-sites/travel", "peer-sites/hotel", "peer-sites/local-guide"]) {
    const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, site, "agent-manifest.json"), "utf8"));
    const links = JSON.parse(fs.readFileSync(path.join(rootDir, site, "links.json"), "utf8"));
    assert.equal(validateManifest(manifest).valid, true, `${site} manifest`);
    assert.equal(validateLinks(links).valid, true, `${site} links`);
    for (const net of manifest.networks) {
      const def = JSON.parse(fs.readFileSync(path.join(rootDir, site, net.network_file), "utf8"));
      const check = validateNetworkDefinition(def);
      assert.equal(check.valid, true, `${site}/${net.network_file}: ${check.errors.join("; ")}`);
    }
  }
});

test("links.json validator blocks javascript: URLs", () => {
  const res = validateLinks({ links: { evil: "javascript:alert(1)" } });
  assert.equal(res.valid, false);
});
