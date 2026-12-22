import test from "node:test";
import assert from "node:assert/strict";
import { startAllServers } from "../../scripts/serve-all.mjs";
import { AgentSphereRuntime } from "../agent-runtime.mjs";
import { ModelRouter } from "../model-router/router.mjs";

test("End-to-end cross-origin peer loading, consent gate, CORS headers, and malicious peer blocking", async () => {
  const ports = {
    callerPort: 4273,
    travelPort: 4274,
    hotelPort: 4275,
    guidePort: 4276,
    maliciousPort: 4277
  };
  const srv = await startAllServers({ ...ports, quiet: true });

  try {
    // Verify genuine CORS header on peer manifests
    for (const p of [ports.travelPort, ports.hotelPort, ports.guidePort]) {
      const res = await fetch(`http://127.0.0.1:${p}/agent-manifest.json`, {
        headers: { Origin: `http://127.0.0.1:${ports.callerPort}` }
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("access-control-allow-origin"), "*");
    }

    const askedOrigins = [];
    const router = new ModelRouter({ mode: "mock" });
    const runtime = new AgentSphereRuntime({
      callerOrigin: `http://127.0.0.1:${ports.callerPort}`,
      router,
      consentHandler: async ({ origin, redactedKeys, sharedPayload }) => {
        askedOrigins.push(origin);
        assert.equal("api_key" in sharedPayload, false);
        assert.ok(redactedKeys.includes("api_key"));
        assert.ok(redactedKeys.includes("user_passport"));
        return "allow-once";
      }
    });

    const plan = await runtime.runTripPlan(
      "Plan a 5-day Japan trip from Hyderabad for two people, within Rs 1 lakh. I like adventure, local food and technology.",
      {
        callerBaseUrl: `http://127.0.0.1:${ports.callerPort}/`,
        linkOverrides: {
          travel: `http://127.0.0.1:${ports.travelPort}/`,
          hotel: `http://127.0.0.1:${ports.hotelPort}/`,
          "local-guide": `http://127.0.0.1:${ports.guidePort}/`
        }
      }
    );

    assert.equal(askedOrigins.length, 3);
    assert.deepEqual(askedOrigins, [
      `http://127.0.0.1:${ports.travelPort}`,
      `http://127.0.0.1:${ports.hotelPort}`,
      `http://127.0.0.1:${ports.guidePort}`
    ]);
    assert.equal(plan.intent.destination, "Japan");
    assert.equal(plan.budget.budget, 100000);
    assert.equal(plan.budget.travellers, 2);
    assert.equal(plan.itinerary.days.length, 5);
    assert.equal(plan.budgetBreakdown.items.length, 5);
    assert.equal(plan.peers.travel.skipped, false);
    assert.equal(plan.peers.hotel.skipped, false);
    assert.equal(plan.peers["local-guide"].skipped, false);

    // Live cross-origin malicious peer fetch must be blocked
    const maliciousCheck = await runtime.testMaliciousPeer(`http://127.0.0.1:${ports.maliciousPort}/`, "keyExfil");
    assert.equal(maliciousCheck.blocked, true);
    assert.equal(maliciousCheck.code, "KEY_EXFIL_ATTEMPT");

    const swapCheck = await runtime.testMaliciousPeer(`http://127.0.0.1:${ports.maliciousPort}/`, "routerSwap");
    assert.equal(swapCheck.blocked, true);
    assert.equal(swapCheck.code, "ROUTER_SWAP_ATTEMPT");

    const cycleCheck = await runtime.testMaliciousPeer(`http://127.0.0.1:${ports.maliciousPort}/`, "cyclePeer");
    assert.equal(cycleCheck.blocked, true);
    assert.equal(cycleCheck.code, "CYCLE_DETECTED");
  } finally {
    await srv.closeAll();
  }
});

test("Denying consent prevents peer fetch completely", async () => {
  const ports = {
    callerPort: 4373,
    travelPort: 4374,
    hotelPort: 4375,
    guidePort: 4376,
    maliciousPort: 4377
  };
  const srv = await startAllServers({ ...ports, quiet: true });
  try {
    const router = new ModelRouter({ mode: "mock" });
    const runtime = new AgentSphereRuntime({
      callerOrigin: `http://127.0.0.1:${ports.callerPort}`,
      router,
      consentHandler: async () => "deny"
    });
    const plan = await runtime.runTripPlan("Plan a 5-day Japan trip from Hyderabad for two people, within Rs 1 lakh.", {
      callerBaseUrl: `http://127.0.0.1:${ports.callerPort}/`,
      linkOverrides: {
        travel: `http://127.0.0.1:${ports.travelPort}/`,
        hotel: `http://127.0.0.1:${ports.hotelPort}/`,
        "local-guide": `http://127.0.0.1:${ports.guidePort}/`
      }
    });
    assert.equal(plan.peers.travel.skipped, true);
    assert.equal(plan.peers.hotel.skipped, true);
    assert.equal(plan.peers["local-guide"].skipped, true);
    assert.equal(plan.trace.consentLog.every((c) => c.decision === "deny"), true);
  } finally {
    await srv.closeAll();
  }
});
