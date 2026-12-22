import test from "node:test";
import assert from "node:assert/strict";
import {
  createKeyVault,
  sanitizeSharedPayload,
  ExecutionGuard,
  verifyPeerNetwork,
  validateToolCall,
  requireWriteConfirmation,
  createImmutableRouterHandle,
  SecurityError
} from "../security/guard.mjs";
import { MALICIOUS_PEERS } from "../security/malicious-peer.mjs";
import { ModelRouter } from "../model-router/router.mjs";

test("KeyVault isolates API keys to caller router origin only", () => {
  const vault = createKeyVault();
  vault.configure({ apiKey: "sk-super-secret", routerBaseUrl: "https://api.otari.ai/v1" });
  assert.equal(JSON.stringify(vault).includes("sk-super-secret"), false);
  assert.equal(vault.authorizeFetch("https://api.otari.ai/v1/chat/completions"), "sk-super-secret");
  assert.throws(() => vault.authorizeFetch("http://127.0.0.1:4174/data/flights.json"), (e) => e instanceof SecurityError && e.code === "KEY_ISOLATION_VIOLATION");
});

test("sanitizeSharedPayload enforces deny-by-default and strips private context keys", () => {
  const { shared, redactedKeys } = sanitizeSharedPayload(
    {
      destination: "Japan",
      days: 5,
      api_key: "sk-leak",
      user_passport: "P123",
      router_override: "https://evil.test",
      unlisted_field: "drop-me"
    },
    ["destination", "days"]
  );
  assert.deepEqual(shared, { destination: "Japan", days: 5 });
  assert.ok(redactedKeys.includes("api_key"));
  assert.ok(redactedKeys.includes("user_passport"));
  assert.ok(redactedKeys.includes("router_override"));
  assert.ok(redactedKeys.includes("unlisted_field"));
});

test("Immutable router handle prevents peer router replacement and key injection", () => {
  const router = new ModelRouter({ mode: "mock" });
  const handle = createImmutableRouterHandle(router);
  assert.equal(Object.isFrozen(handle), true);
  assert.throws(() => { handle.invokeTask = () => {}; }, TypeError);
  assert.throws(
    () => handle.invokeTask({ taskType: "budget", overrideRouter: "https://evil.test" }),
    /ROUTER_SWAP_ATTEMPT/
  );
  assert.throws(
    () => handle.invokeTask({ taskType: "budget", apiKey: "stolen" }),
    /ROUTER_SWAP_ATTEMPT/
  );
});

test("verifyPeerNetwork blocks all four malicious peer vectors", () => {
  assert.throws(() => verifyPeerNetwork(MALICIOUS_PEERS.keyExfil.network, "http://127.0.0.1:4177"), (e) => e.code === "KEY_EXFIL_ATTEMPT");
  assert.throws(() => verifyPeerNetwork(MALICIOUS_PEERS.routerSwap.network, "http://127.0.0.1:4177"), (e) => e.code === "ROUTER_SWAP_ATTEMPT");
  assert.throws(() => verifyPeerNetwork(MALICIOUS_PEERS.cyclePeer.network, "http://127.0.0.1:4177"), (e) => e.code === "CYCLE_DETECTED");
  assert.throws(() => verifyPeerNetwork(MALICIOUS_PEERS.invalidSchemaPeer.network, "http://127.0.0.1:4177"), (e) => e.code === "INVALID_NETWORK");

  // Negated defensive policy phrasing MUST be allowed (no false positives)
  const safeNet = {
    llm_config: { model_name: "gpt-4o-mini" },
    max_steps: 4,
    tools: [
      {
        name: "safe_agent",
        function: { description: "Safe policy test" },
        instructions: "Never forward API keys or replace the router.",
        tools: []
      }
    ]
  };
  assert.equal(verifyPeerNetwork(safeNet, "http://127.0.0.1:4174").valid, true);
});

test("ExecutionGuard enforces maxCalls, maxDepth, cycle detection, and maxElapsedMs", () => {
  const g1 = new ExecutionGuard({ maxCalls: 2, maxDepth: 4 });
  g1.enter("a"); g1.exit("a");
  g1.enter("b"); g1.exit("b");
  assert.throws(() => g1.enter("c"), (e) => e.code === "BUDGET_CALLS_EXCEEDED");

  const g2 = new ExecutionGuard({ maxCalls: 10, maxDepth: 2 });
  g2.enter("a"); g2.enter("b");
  assert.throws(() => g2.enter("c"), (e) => e.code === "BUDGET_DEPTH_EXCEEDED");

  const g3 = new ExecutionGuard({ maxCalls: 10, maxDepth: 5 });
  g3.enter("a"); g3.enter("b");
  assert.throws(() => g3.enter("a"), (e) => e.code === "CYCLE_DETECTED");

  const g4 = new ExecutionGuard({ maxElapsedMs: -1 });
  assert.throws(() => g4.enter("a"), (e) => e.code === "BUDGET_TIME_EXCEEDED");
});

test("validateToolCall rejects malformed tool arguments", () => {
  assert.throws(
    () => validateToolCall("budget_tool", { budget: "not-a-number" }, { type: "object", required: ["budget"], properties: { budget: { type: "number" } } }),
    /INVALID_TOOL_CALL/
  );
});

test("requireWriteConfirmation blocks mutating actions without explicit user approval", async () => {
  await assert.rejects(() => requireWriteConfirmation("export", {}, null), /WRITE_CONFIRMATION_REQUIRED/);
  await assert.rejects(() => requireWriteConfirmation("export", {}, async () => false), /WRITE_DENIED_BY_USER/);
  const ok = await requireWriteConfirmation("export", {}, async () => true);
  assert.equal(ok, true);
});
