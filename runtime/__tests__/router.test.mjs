import test from "node:test";
import assert from "node:assert/strict";
import { ModelRouter } from "../model-router/router.mjs";
import { createKeyVault } from "../security/guard.mjs";

test("ModelRouter routes intent -> SLM, budget -> fine-tuned SLM, itinerary -> LLM", async () => {
  const router = new ModelRouter({ mode: "mock" });
  const r1 = await router.route({
    taskType: "intent",
    input: { prompt: "Plan a 5-day Japan trip from Hyderabad for two people, within Rs 1 lakh." },
    callerAgent: "intent_agent"
  });
  const r2 = await router.route({
    taskType: "budget",
    input: { prompt: "two people, 50k per person excluding flights, can stretch by 10%" },
    callerAgent: "budget_agent"
  });
  const r3 = await router.route({
    taskType: "itinerary",
    input: { intent: r1.data, budget: r2.data, flights: [], hotels: [], experiences: [] },
    callerAgent: "itinerary_agent"
  });

  assert.equal(r1.telemetry.usedTier, "slm");
  assert.equal(r2.telemetry.usedTier, "budget_slm");
  assert.equal(r3.telemetry.usedTier, "llm");
  assert.equal(r2.data.budget, 100000);
  assert.equal(r2.data.travellers, 2);
  assert.equal(r2.data.flight_included, false);
  assert.equal(r2.data.flexibility_percent, 10);
  assert.equal(router.getSummary().succeededCalls, 3);
});

test("ModelRouter retries invalid SLM JSON and succeeds on retry", async () => {
  const router = new ModelRouter({ mode: "mock", maxRetries: 1, faultInjection: "invalid_json_once" });
  const res = await router.route({
    taskType: "budget",
    input: { prompt: "under 1 lakh" },
    callerAgent: "budget_agent"
  });
  assert.equal(res.data.budget, 100000);
  assert.equal(res.telemetry.attempt, 2);
  assert.equal(res.telemetry.escalated, false);
});

test("ModelRouter escalates from SLM to LLM when SLM output stays schema-invalid", async () => {
  const router = new ModelRouter({ mode: "mock", maxRetries: 0, faultInjection: "invalid_json_always" });
  const res = await router.route({
    taskType: "budget",
    input: { prompt: "around 80k, flights included" },
    callerAgent: "budget_agent"
  });
  assert.equal(res.telemetry.primaryTier, "budget_slm");
  assert.equal(res.telemetry.usedTier, "llm");
  assert.equal(res.telemetry.escalated, true);
  assert.equal(res.data.budget, 80000);
  assert.equal(router.getSummary().escalations, 1);
});

test("ModelRouter enforces timeout limits", async () => {
  const router = new ModelRouter({ mode: "mock", maxRetries: 0, timeoutMs: 40, faultInjection: "timeout" });
  const res = await router.route({
    taskType: "intent",
    input: { prompt: "Plan a 5-day Japan trip" }
  });
  assert.equal(res.telemetry.escalated, true);
  assert.equal(res.telemetry.usedTier, "llm");
});

test("ModelRouter enforces token and cost budget limits", async () => {
  const router = new ModelRouter({ mode: "mock", maxTokensBudget: 100 });
  await assert.rejects(
    () => router.route({ taskType: "budget", input: { prompt: "under 1 lakh" } }),
    /token budget exceeded/i
  );

  const costRouter = new ModelRouter({ mode: "mock", maxCostUsd: 0.000001 });
  await assert.rejects(
    () => costRouter.route({ taskType: "budget", input: { prompt: "under 1 lakh" } }),
    /cost budget exceeded/i
  );
});

test("Live mode refuses unauthorized origin via KeyVault", async () => {
  const vault = createKeyVault();
  vault.configure({ apiKey: "sk-test-secret", routerBaseUrl: "https://api.otari.ai/v1" });
  assert.throws(
    () => vault.authorizeFetch("https://evil-peer.example/steal"),
    /KEY_ISOLATION_VIOLATION/
  );
  assert.equal(vault.authorizeFetch("https://api.otari.ai/v1/chat/completions"), "sk-test-secret");
});
