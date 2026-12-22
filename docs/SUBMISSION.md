# DevPost Submission Checklist

Verified against Open Agentic Web Challenge rules (`https://cognizant-agenticweb.devpost.com/rules`). Deadline: **Jan 11, 2027, 8:00 AM PST (16:00 UTC / 21:30 IST)**.

## Technical Conformance (WWAW MVP)
- [x] Public `agent-manifest.json` (plus `/.well-known/agent-manifest.json`) on caller and all 3 peer sites
- [x] Resolved data-only Neuro SAN `.network.json` compiled from `.hocon` and schema-validated
- [x] `links.json` mapping symbolic peer names to distinct origins on every site
- [x] Browser-executed JavaScript runtime (`runtime/agent-runtime.mjs`, zero backend required)
- [x] CORS headers configured on dev server and static hosting templates (`_headers`, `.htaccess`)
- [x] Interactive UI with model/BYOK key selection panel (Otari / OpenAI-compatible) and offline mock mode
- [x] User-consent dialog showing origin, purpose, shared fields, and withheld private fields before cross-origin fetches
- [x] Security guardrails & automated tests passing (including malicious peer blocking)
- [x] Model Lab dataset, baseline eval, metrics JSON, and Colab Unsloth QLoRA notebook ready
- [x] Real GPU fine-tuning metrics merged into `caller-site/data/model-metrics.json` and `docs/model-evaluation.md` (Base SLM `0.0%` → Fine-Tuned SLM `90.6%` exact match, `100.0%` JSON validity, `70.0%` adversarial)

## DevPost Submission Items (Human Action Required — see `HUMAN_TODO.md`)
- [ ] Publicly accessible deployed HTTPS URLs (caller + 3 distinct peer origins)
- [ ] Public open-source GitHub repository link
- [ ] Final DevPost description pasted from `docs/devpost-draft.md`
- [ ] Final screenshots captured per `docs/screenshots.md`
- [ ] Public YouTube demo video **under 2 minutes** per `docs/demo-script.md`
