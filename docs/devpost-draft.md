# AgentSphere — DevPost Description Draft

## Inspiration
Today's AI agents live in walled gardens. Cognizant's **Open Agentic Web** turns the browser into an open runtime where independent websites publish declarative agent networks — just like HTML pages. We built **AgentSphere** to demonstrate that vision end-to-end: real cross-origin agent collaboration, strict user consent, caller-sovereign API keys, and cost-smart SLM/LLM routing.

## What It Does
Given a request like *"Plan a 5-day Japan trip from Hyderabad for two people, within Rs 1 lakh. I like adventure, local food and technology."*:
1. **Intent Agent (SLM)** extracts origin, destination, days, travellers, and interests into strict JSON.
2. **Budget Agent (Fine-Tuned SLM + Deterministic Arithmetic)** parses Indian budget phrasing (`lakh`, `k`, `Rs`, `₹`, per-person, stretch %, typos) into an exact 6-field JSON schema, then verifies all sums deterministically in JavaScript.
3. **Consent-Gated Peer Discovery** fetches independent Neuro SAN networks from **3 separate CORS-enabled origins** (`SkyRoute Travel`, `StayNest Hotel`, `NipponPulse Local Guide`) — **only after** the user inspects the exact shared payload and approves.
4. **Itinerary Agent (LLM)** synthesizes a grounded 5-day plan citing peer data sources.
5. **Security & Live Dashboard** blocks hostile peers (key exfiltration, router swap, cyclic loop, invalid schema), isolates BYOK keys (Otari / OpenAI-compatible) inside a closure `KeyVault`, and renders a live SVG call graph, router telemetry table, consent audit log, and model-evaluation table.

## How We Built It
- **Browser Runtime (`runtime/`)**: Zero-dependency ES modules executing declarative Neuro SAN `.network.json` files compiled from `.hocon`.
- **Multi-Origin Sites**: Caller site (`:4173`) + 3 independent peer sites (`:4174–4176`) + malicious test peer (`:4177`), all with `_headers` and `.htaccess` CORS configs for static hosting.
- **Model Router**: Task-tier routing, JSON Schema validation, retries, timeouts, token/cost caps, SLM→LLM escalation, deterministic offline mock mode, and live **Mozilla Otari / OpenAI-compatible** BYOK adapter.
- **Model Lab (`model-lab/`)**: Programmatic generator producing 1,000 labeled examples split by template family + 30 adversarial cases, deterministic baseline (100% exact match), eval harness, and Unsloth QLoRA fine-tuning on Kaggle GPU (`Qwen/Qwen2.5-1.5B-Instruct`, JSON-only assistant turn, `lora_alpha = r = 16`, response-only loss, 3 epochs, greedy eval):
  - **Base SLM:** `0.0%` exact match · `0.0%` strict JSON validity · `0.0%` adversarial · `953.8 ms`
  - **Fine-Tuned SLM:** **`90.6%` exact match** · **`100.0%` strict JSON validity** · **`70.0%` adversarial** · **`784.1 ms`**

## Try It Locally
```bash
npm run build:networks
npm run validate
npm start
# Open http://127.0.0.1:4173/
npm test
```

## What's Next
- Deploy the 4 static origins publicly (HTTPS + CORS) and optionally benchmark a live LLM reference (e.g., via Mozilla Otari) in the evaluation table.
- Connect optional read-only CORS-enabled travel feeds.
