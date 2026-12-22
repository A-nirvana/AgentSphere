# AgentSphere Architecture

```mermaid
flowchart TD
    User["User Browser (http://127.0.0.1:4173)"] --> UI["Caller Site UI + Consent Modal"]
    UI --> Runtime["AgentSphere Browser Runtime (ES Module)"]
    Runtime --> Vault["Closure KeyVault (Caller Only)"]
    Runtime --> Router["Immutable ModelRouter (Mock / Otari BYOK)"]

    Router -->|"intent"| SLM["Intent Agent (SLM)"]
    Router -->|"budget"| BTSLM["Budget Agent (Fine-Tuned SLM)"]
    Router -->|"itinerary"| LLM["Itinerary Agent (LLM)"]

    Runtime -->|"1. Consent Dialog"| P1["SkyRoute Travel Peer (:4174)\nagent-manifest.json + travel.network.json"]
    Runtime -->|"1. Consent Dialog"| P2["StayNest Hotel Peer (:4175)\nagent-manifest.json + hotel.network.json"]
    Runtime -->|"1. Consent Dialog"| P3["NipponPulse Guide Peer (:4176)\nagent-manifest.json + local-guide.network.json"]
    Runtime -.->|"Blocked by Guard"| Mal["Malicious Test Peer (:4177)\nkeyExfil / routerSwap / cycle / invalid"]

    Runtime --> Math["Deterministic INR Budget Arithmetic"]
    Runtime --> Dash["Dashboard Panels (SVG Graph, Router Table, Audit Log, Eval Table)"]
```

## Key Design Properties
1. **True Multi-Origin Federation:** Caller (`:4173`) fetches peer manifests, resolved `.network.json` definitions, and read-only mock data from genuinely separate HTTP origins (`:4174`, `:4175`, `:4176`) via CORS with `credentials: "omit"`.
2. **Caller Sovereignty:** Every network executes inside the caller's browser runtime using the caller's frozen `ModelRouter` handle. Peers cannot read API keys or swap the router.
3. **Neuro SAN HOCON → Resolved JSON:** Source `.hocon` networks compile via `scripts/build-networks.mjs` into declarative JSON definitions with zero unexpanded includes or substitutions.
4. **Tiered Model Routing:** Simple extraction goes to SLMs, Indian budget expressions go to the fine-tuned budget SLM, and complex synthesis escalates to the LLM (with schema validation, retries, timeouts, cost/token caps, and automatic SLM→LLM escalation).
5. **Deterministic Arithmetic:** Final INR sums, caps, flexibility margins, and per-person numbers are always computed deterministically in JavaScript, never guessed by an LLM.
