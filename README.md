# AgentSphere

**Open Agentic Web Challenge** submission (Cognizant · `worldwideagenticweb.org` / DevPost).

AgentSphere is a browser-native travel-planning app that proves independent websites can publish declarative **Neuro SAN** agent networks, collaborate **cross-origin** inside the visitor's browser, enforce **explicit user consent**, keep **caller API keys isolated**, and route subtasks across **SLMs, a fine-tuned budget-extraction SLM, and LLMs** — with deterministic mock mode so everything works with **zero API keys**.

## Architecture at a Glance
- **`caller-site/` (`http://127.0.0.1:4173`)**: Orchestrator UI, BYOK/Otari-compatible settings, consent dialog, live trace dashboard, deterministic INR budget calculator.
- **`peer-sites/travel/` (`:4174`)**: Independent read-only flight fares peer (`agent-manifest.json`, `travel.network.json`, `links.json`, CORS headers).
- **`peer-sites/hotel/` (`:4175`)**: Independent read-only Tokyo/Hakone stays peer.
- **`peer-sites/local-guide/` (`:4176`)**: Independent read-only adventure, local food & tech guide peer.
- **`runtime/`**: Zero-dependency ES-module WWAW runtime, HOCON parser, schema validator, `ModelRouter`, `KeyVault` & security guardrails.
- **`model-lab/`**: Python programmatic dataset generator (900+ template-family split examples + 30 adversarial cases), deterministic baseline, eval harness, and ready-to-run Colab Unsloth QLoRA notebook.
- **Malicious test peer (`:4177`)**: Live fixture server hosting hostile networks (key exfiltration, router override, infinite cycle, invalid schema) to prove runtime blocking.

## Requirements
- **Node.js** `>= 20` (tested on `v24.17.0`; zero npm install required)
- **Python** `>= 3.10` (only for `model-lab/`)

## Exact Setup & Run Commands
```bash
# 1. Compile Neuro SAN HOCON -> resolved JSON & validate every manifest/links/network
npm run build:networks
npm run validate

# 2. Start ALL origins with one command (caller + 3 peers + malicious test fixture)
npm start
# Open http://127.0.0.1:4173/

# 3. Run automated tests (HOCON/schema, router, security guards, live cross-origin CORS)
npm test

# 4. Regenerate Model Lab dataset & run deterministic baseline evaluation
npm run test:model

# 5. Stage deployable static folders for public HTTPS hosting (Netlify / Cloudflare / Vercel)
npm run stage:dist
```

## Demo Request
> `"Plan a 5-day Japan trip from Hyderabad for two people, within Rs 1 lakh. I like adventure, local food and technology."`

Click **Plan Trip (Cross-Origin)** → approve each peer origin in the consent modal (notice sensitive fields like `api_key` and `user_passport` are withheld by default) → inspect the live SVG execution graph, router table, deterministic INR breakdown, and 5-day itinerary. Then click **Test Malicious Peer Block** to watch a hostile peer get rejected in real time.

## Live BYOK Mode (Optional)
Switch **Inference Mode** to **Live BYOK (Otari / OpenAI-compat)**, enter your router URL (default `https://api.otari.ai/v1`) and API key. Keys stay strictly inside the closure-scoped `KeyVault` and are only released to the configured router origin.

## Documentation
- [SPEC_NOTES.md](docs/SPEC_NOTES.md) — Step 0 spec & DevPost rules notes
- [architecture.md](docs/architecture.md) — Multi-origin architecture diagram
- [security.md](docs/security.md) — Threat model, consent boundary, security tests
- [model-evaluation.md](docs/model-evaluation.md) — Dataset split, baseline metrics & Colab checklist
- [demo-script.md](docs/demo-script.md) — Under-2-minute shot-by-shot demo script
- [devpost-draft.md](docs/devpost-draft.md) — Ready-to-paste DevPost write-up
- [screenshots.md](docs/screenshots.md) — Screenshot capture checklist
- [SUBMISSION.md](docs/SUBMISSION.md) — DevPost submission checklist
- [DECISIONS.md](DECISIONS.md) — Autonomous architectural decisions
- [HUMAN_TODO.md](HUMAN_TODO.md) — Steps needing human accounts/GPU/video
