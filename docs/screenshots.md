# Screenshot Capture Checklist

Capture crisp 1280×720 or 1440×900 PNGs for DevPost submission:

1. `01-landing.png` — Caller site landing page (`http://127.0.0.1:4173/`) showing prompt, peer origin chips, BYOK/Otari router panel, and model-eval table.
2. `02-consent-modal.png` — Cross-origin consent dialog for `travel` (`http://127.0.0.1:4174`) showing origin, purpose, allowlisted shared JSON, and red withheld fields (`api_key`, `user_passport`, `router_override`).
3. `03-itinerary-budget.png` — Generated 5-day Japan itinerary alongside the deterministic INR budget breakdown table and parsed 6-field JSON.
4. `04-trace-graph.png` — Live SVG execution graph showing Orchestrator, Intent SLM, Budget FT-SLM, Itinerary LLM, 3 green cross-origin peers, and red blocked malicious peer node.
5. `05-router-audit.png` — Per-task Model Router table + Consent & Origin Security Audit Log showing blocked `KEY_EXFIL_ATTEMPT` / `ROUTER_SWAP_ATTEMPT` / `CYCLE_DETECTED`.
6. `06-peer-site.png` — One independent peer origin page (`http://127.0.0.1:4174/`) showing published WWAW artifacts (`agent-manifest.json`, `travel.network.json`, `links.json`).
