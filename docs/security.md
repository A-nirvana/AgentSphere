# AgentSphere Security Model

| Threat | Mitigation | Verified By |
|---|---|---|
| **API key exfiltration** | Keys live inside a closure-scoped `KeyVault` (`runtime/security/guard.mjs`). Only fetches matching the user-configured router origin receive the key; public peer fetches use `credentials: "omit"`. Prompt-level exfil instructions in peer networks are rejected. | `security.test.mjs`, `cross-origin.test.mjs` |
| **Router hijacking / replacement** | Peers receive only an `Object.freeze`d opaque handle exposing `invokeTask()`. Attempts to include `override_router` in peer JSON or inject `apiKey`/`overrideRouter` at call time throw `ROUTER_SWAP_ATTEMPT`. | `security.test.mjs`, `cross-origin.test.mjs` |
| **Private context leakage** | `sanitizeSharedPayload()` enforces deny-by-default allowlisting and regex-blocks sensitive keys (`api_key`, `passport`, `token`, `cookie`, `router`, etc.). The consent modal shows BOTH exact shared JSON and withheld keys. | `security.test.mjs`, `cross-origin.test.mjs` |
| **Unconsented cross-origin fetch** | Every third-party peer call blocks on the consent dialog (`Allow Once`, `Allow for Session`, `Deny`). Denying skips the network fetch completely. | `cross-origin.test.mjs`, browser E2E |
| **Invalid / malformed peer network** | `validateNetworkDefinition()` checks Neuro SAN schema, forbidden keys, unresolved `${...}` placeholders, dangling tool refs, and static cycles before execution. | `hocon-schema.test.mjs`, `security.test.mjs` |
| **Infinite loops / DoS** | Static cycle detection rejects cyclic graphs at load time; `ExecutionGuard` enforces `maxCalls`, `maxDepth`, `maxElapsedMs`, and active call-stack cycle checks at runtime. | `security.test.mjs`, `cross-origin.test.mjs` |
| **Bad tool-call arguments** | `validateToolCall()` validates tool arguments against declared JSON Schema before invoking tools. | `security.test.mjs` |
| **Unconfirmed writes** | `requireWriteConfirmation()` gates mutating/export actions behind explicit user confirmation. | `security.test.mjs` |
