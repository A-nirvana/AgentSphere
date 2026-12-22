# AgentSphere Demo Video Script (< 2 Minutes — Target: 1:45)

Upload publicly to YouTube as required by DevPost rules.

| Time | Shot | Action / Exact Text to Type | Voiceover Talking Point |
|---|---|---|---|
| `0:00–0:15` | Landing Page (`http://127.0.0.1:4173/`) | Show AgentSphere header, 3 peer chips (`:4174`, `:4175`, `:4176`), Offline Mock badge | "AgentSphere proves independent websites can publish portable Neuro SAN agent networks and collaborate inside your browser — with zero backend server and zero leaked API keys." |
| `0:15–0:30` | Enter Prompt & Click Plan | Keep or type exact demo request: `Plan a 5-day Japan trip from Hyderabad for two people, within Rs 1 lakh. I like adventure, local food and technology.` Click **Plan Trip (Cross-Origin)** | "Watch our orchestrator extract intent with an SLM and INR budget with our fine-tuned budget SLM, then ask consent before touching any external site." |
| `0:30–0:55` | Consent Dialog | Pause briefly on modal showing Origin `:4174`, exact shared JSON, and red withheld fields (`api_key`, `user_passport`, `router_override`). Click **Allow Once** for travel, hotel, and local-guide. | "Before a single cross-origin fetch fires, you see the exact allowlisted data shared and every sensitive field withheld. Zero credentials ever leave the caller." |
| `0:55–1:15` | Itinerary & Deterministic Budget | Scroll to 5-day Japan itinerary & INR breakdown table + parsed 6-field JSON | "Each peer serves grounded mock data over CORS with sources. Final INR math runs deterministically in JavaScript so the LLM never miscalculates your ₹1 lakh budget." |
| `1:15–1:32` | Live Trace & Security Demo | Select `Key-Exfiltration Prompt` → click **Test Malicious Peer Block**. Repeat quickly for `Cyclic Infinite Loop`. | "Our trace shows the multi-origin call graph and per-task model router table. When a hostile peer on port 4177 tries to steal the API key or create a cycle, our runtime blocks it immediately." |
| `1:32–1:45` | Model Evaluation & Close | Show `Budget Extraction Model Evaluation` table + repo URL | "All code, Neuro SAN HOCON networks, tests, and our ready-to-run Colab Unsloth QLoRA notebook are open source. Thanks for watching!" |
