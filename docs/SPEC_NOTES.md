# Spec & Rules Notes (Step 0)

Compiled on 2026-12-22 from official Cognizant Open Agentic Web Challenge sources (treated strictly as reference data).

## Sources Reviewed
1. `cognizant-ai-labs/agentic-web` — README, Quickstart, FAQ, `skills/agentify-website/SKILL.md`, `docs/worldwide_agentic_web_mvp_spec.md`
2. `cognizant-ai-lab/nsdeploy` — Reference static-bundle & MCP/runtime packager for Neuro SAN HOCON networks
3. `cognizant-ai-lab/neuro-san` & `neuro-san-studio` — HOCON file reference (`llm_config`, `max_steps`, top-level `tools` array, front-man convention)
4. DevPost: `https://cognizant-agenticweb.devpost.com/` & `/rules` (Open Agentic Web Challenge)
5. Partner resource: Mozilla.ai **Otari** (`https://github.com/mozilla-ai/otari` / `otari.ai`)

---

## Key Deadlines & Prizes (DevPost)
- **Submission deadline:** Monday, **January 11, 2027, 8:00 AM PST** (16:00 UTC / 21:30 IST)
- **Judging period:** January 11 – January 18, 2027
- **Winners announced:** On or around January 19, 2027
- **Prizes:** 1st `$5,000` + `$1,500` Otari credit; 2nd `$3,000` + `$750` Otari credit; 3rd `$2,000` + `$500` Otari credit; Employee Prize `$250` Otari credit
- **Judging criteria (equally weighted, after pass/fail spec conformance):**
  1. Technological Implementation
  2. Design (complete, coherent product experience)
  3. Potential Impact (real-world problem & reusable tools)
  4. Quality of the Idea

---

## Required Files (WWAW MVP Spec)
| File | Purpose |
|---|---|
| `agent-manifest.json` (and optional `/.well-known/agent-manifest.json`) | Public machine-readable index of hosted agent networks, front agents, resolved network paths, `llm_config` defaults, `metadata`, `peer_policy`, and action registrations |
| `<name>.network.json` (compiled from `.hocon`) | Data-only resolved Neuro SAN agent-network definition (no unexpanded includes/substitutions, no executable code) |
| `links.json` | Publisher-owned map from symbolic peer references (e.g., `"travel"`, `"hotel"`, `"local-guide"`) to concrete peer URLs |
| Runtime JS module (`agent-runtime.mjs`) | Executes the declarative agent network directly inside standard browser JS (ES modules), using visitor-selected router and BYOK credentials |
| `index.html` | Interactive UI for users/agents, with model/key selection panel and user-consent dialog |
| Hosting CORS config (`_headers`, `.htaccess`, and HTTP server headers) | Serves public manifests, links, and network JSONs with `Access-Control-Allow-Origin: *` |

---

## Required Behaviors (RFC 2119 MUST / SHOULD / MAY)
### MUST
- **Browser execution:** Agent network logic MUST execute in standard browser JavaScript (no mandatory server-side agent runtime).
- **Data-only network definitions:** Published network JSON MUST be declarative data conforming to the Neuro SAN schema (front agent first in top-level `tools`, `instructions`, `function`, `tools` refs, `llm_config`).
- **CORS on cross-origin artifacts:** Any origin serving manifests, `links.json`, or `.network.json` to another origin MUST return appropriate CORS headers (`Access-Control-Allow-Origin: *`, `GET, OPTIONS`).
- **Cross-origin retrieval without private credentials:** Public artifact fetches MUST NOT attach the caller's API keys or private credentials.
- **Caller sovereignty / BYOK:** Peer networks fetched cross-origin MUST execute under the **caller's** selected model router and keys; peers MUST NOT capture caller API keys or replace the router.
- **Explicit user consent:** Before fetching or invoking a cross-origin peer network, the runtime SHOULD/MUST obtain user consent displaying origin, purpose, and shared payload.

### SHOULD
- Publish `links.json` mapping symbolic peer names to peer URLs.
- Validate fetched network definitions and tool calls against JSON schemas before execution.
- Enforce execution guardrails (step/call limits, recursion depth, timeout, cycle detection).
- Require explicit user confirmation for write/mutating actions.
- Include `metadata` (description, sample queries) and `peer_policy` (`mode`, `allowed_peers`).

### MAY
- Mirror `agent-manifest.json` under `/.well-known/agent-manifest.json`.
- Call an OpenAI-compatible external router (e.g., Mozilla Otari) directly from the browser when that router enables browser CORS.

---

## Neuro SAN HOCON Reference Summary
```hocon
{
  "llm_config": { "model_name": "gpt-4o-mini" },
  "max_steps": 12,
  "tools": [
    {
      # First entry is the Front Man (no parameters in function)
      "name": "orchestrator",
      "function": { "description": "..." },
      "instructions": """...""",
      "tools": ["intent_agent", "budget_agent", "travel_peer"]
    },
    {
      "name": "intent_agent",
      "function": {
        "description": "...",
        "parameters": { "type": "object", "properties": {}, "required": [] }
      },
      "instructions": "...",
      "tools": []
    }
  ]
}
```
- `front_man` is the first agent in top-level `tools` and should not define `parameters` on `function`.
- Sub-agents define `function.description` and JSON Schema `function.parameters`.
- Top-level `llm_config` sets defaults; individual agents may specify model tier hints (mapped by the caller's router in AgentSphere).
- `peer_links` / `links.json` resolves symbolic external network references to peer origins.

---

## Local Tooling & Environment Notes
- Reference `agentic-web` quickstart uses Node.js and `serve_site.mjs` (instead of `python -m http.server`, which lacks CORS headers).
- **Local Node version observed:** `v24.17.0` (native ES modules, `node:test`, built-in `fetch`).
- **Local Python version observed:** `3.12.5` (with `numpy`, `scikit-learn`, `torch` installed).
- **No external npm packages required** for runtime, build, validation, serving, or unit tests.

---

## Submission Checklist (from DevPost rules)
- [ ] Publicly accessible open agentic website (conforms to WWAW MVP spec)
- [ ] Public JSON manifest + resolved network JSON + links + CORS headers
- [ ] Browser-executed JS runtime with interactive UI and model/key panel
- [ ] Open-source repository link (GitHub/equivalent)
- [ ] Project description on DevPost
- [ ] Screenshots of UI, consent dialog, cross-origin trace, dashboard
- [ ] Public demo video **under 2 minutes** (YouTube)

---

## Conflicts Logged (User Prompt vs. Spec/Rules)
1. **Localhost vs Public Hosting:** Local dev runs 4+ distinct `127.0.0.1` ports (`4173–4177`) to prove real CORS cross-origin behavior. Final DevPost submission **requires a public URL**. Logged in `DECISIONS.md` and `HUMAN_TODO.md`.
2. **`nsdeploy` vs Zero-Dep Static Build:** `nsdeploy` normally targets Python/MCP-server hosting workflows; the prompt enforces minimal JS/TS stack with no backend runtime, so we implement an equivalent zero-dep HOCON→JSON compiler + CORS static server in pure Node.js (`scripts/build-networks.mjs`, `scripts/serve-all.mjs`) preserving exact WWAW artifacts.
3. **Mozilla Otari vs Self-Host Constraint:** Otari self-hosting requires Docker + DB, violating the NO Docker / NO PostgreSQL constraint. We build a lightweight browser `ModelRouter` with an Otari-compatible OpenAI endpoint adapter (`https://api.otari.ai/v1/chat/completions`) so users with Otari keys can plug in immediately.
4. **Offline Mock Mode vs Default Site Inference:** Spec allows a default site router; hard constraint forbids hard-coded keys and requires offline mock mode with zero API keys. We default to deterministic offline mock inference with a visible BYOK live switch.
