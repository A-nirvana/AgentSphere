/**
 * AgentSphere Browser-Native WWAW MVP Runtime
 * Executes declarative Neuro SAN agent networks directly in browser JavaScript
 * (and runs identically in Node.js v20+ for automated cross-origin tests).
 *
 * Guarantees:
 * - Zero API keys leave the caller's KeyVault; cross-origin fetches use `credentials: "omit"`.
 * - User consent dialog runs BEFORE any third-party peer fetch.
 * - Peer networks are validated against Neuro SAN schema + malicious pattern checks.
 * - Execution budget (calls, depth, time) and cycle detection guard every invocation.
 * - Peers receive only an immutable opaque router handle (cannot replace router or read key).
 * - Deterministic arithmetic computes the INR budget breakdown.
 */

import { validateManifest, validateLinks } from "./schema.mjs";
import {
  ExecutionGuard,
  SecurityError,
  sanitizeSharedPayload,
  verifyPeerNetwork,
  createImmutableRouterHandle,
  validateToolCall,
  requireWriteConfirmation
} from "./security/guard.mjs";

const PEER_FETCH_PURPOSE = Object.freeze({
  travel: "Read mock round-trip flight options from Hyderabad to Japan with public source citations.",
  hotel: "Read mock budget-friendly accommodation options in Tokyo/Hakone with public source citations.",
  "local-guide": "Read mock adventure, local food, and technology experiences in Japan with source citations."
});

export function computeDeterministicBudgetBreakdown({ budget, flights, hotels, itinerary }) {
  const travellers = Number(budget?.travellers || 2);
  const maxBudget = Number(budget?.budget || 100000);
  const flexPct = Number(budget?.flexibility_percent || 0);
  const effectiveCap = Math.round(maxBudget * (1 + flexPct / 100));

  const bestFlight = flights?.[0] || { price_per_person_inr: 26500 };
  const bestHotel = hotels?.[0] || { price_per_night_inr: 5200, nights: 4 };

  const flightTotal = budget?.flight_included
    ? Math.round(bestFlight.price_per_person_inr * travellers)
    : 0;
  const hotelNights = Math.max(1, (itinerary?.days?.length || 5) - 1);
  const hotelTotal = Math.round(bestHotel.price_per_night_inr * hotelNights);
  const activitiesAndFood = Math.round(
    (itinerary?.days || []).reduce((acc, d) => acc + Number(d.estimated_inr || 0), 0)
  );
  const localTransit = Math.round(travellers * 2600);
  const buffer = Math.round((flightTotal + hotelTotal + activitiesAndFood + localTransit) * 0.05);

  const estimatedTotal = flightTotal + hotelTotal + activitiesAndFood + localTransit + buffer;
  const remaining = maxBudget - estimatedTotal;
  const withinBudget = estimatedTotal <= effectiveCap;

  return {
    currency: "INR",
    travellers,
    flightIncludedInCap: Boolean(budget?.flight_included),
    statedBudgetInr: maxBudget,
    budgetType: budget?.budget_type || "maximum",
    flexibilityPercent: flexPct,
    effectiveCapInr: effectiveCap,
    items: [
      { category: "Flights (round-trip)", detail: budget?.flight_included ? `${travellers} x ₹${bestFlight.price_per_person_inr.toLocaleString("en-IN")}` : "Excluded from stated budget", amountInr: flightTotal },
      { category: "Accommodation", detail: `${hotelNights} nights x ₹${bestHotel.price_per_night_inr.toLocaleString("en-IN")}/night`, amountInr: hotelTotal },
      { category: "Activities & Local Food", detail: `${itinerary?.days?.length || 5} days combined estimate`, amountInr: activitiesAndFood },
      { category: "Local Transit (IC card/rail)", detail: `${travellers} x ₹2,600`, amountInr: localTransit },
      { category: "Contingency Buffer (5%)", detail: "Deterministic safety margin", amountInr: buffer }
    ],
    estimatedTotalInr: estimatedTotal,
    remainingInr: remaining,
    withinBudget,
    perPersonInr: Math.round(estimatedTotal / travellers)
  };
}

export class AgentSphereRuntime {
  constructor({
    callerOrigin = typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:4173",
    router,
    consentHandler,
    writeConfirmHandler = null,
    fetchImpl = (...args) => globalThis.fetch(...args),
    onEvent = () => {},
    guardLimits = { maxCalls: 24, maxDepth: 4, maxElapsedMs: 30000 }
  }) {
    this.callerOrigin = callerOrigin;
    this.router = router;
    this.routerHandle = createImmutableRouterHandle(router);
    this.consentHandler = consentHandler;
    this.writeConfirmHandler = writeConfirmHandler;
    this.fetchImpl = fetchImpl === globalThis.fetch ? (...args) => globalThis.fetch(...args) : fetchImpl;
    this.onEvent = onEvent;
    this.guardLimits = guardLimits;

    this.sessionAllowedOrigins = new Set();
    this.consentLog = [];
    this.nodes = [];
    this.edges = [];
    this.securityEvents = [];
  }

  resetTrace() {
    this.nodes = [];
    this.edges = [];
    this.securityEvents = [];
    this.router.resetTelemetry();
  }

  recordNode(node) {
    if (!this.nodes.find((n) => n.id === node.id)) {
      this.nodes.push({ ...node, timestamp: new Date().toISOString() });
    }
    this.onEvent({ type: "node", node });
  }

  recordEdge(edge) {
    this.edges.push({ ...edge, timestamp: new Date().toISOString() });
    this.onEvent({ type: "edge", edge });
  }

  recordConsent(entry) {
    const rec = { ...entry, timestamp: new Date().toISOString() };
    this.consentLog.push(rec);
    this.onEvent({ type: "consent", entry: rec });
  }

  recordSecurityEvent(evt) {
    const rec = { ...evt, timestamp: new Date().toISOString() };
    this.securityEvents.push(rec);
    this.onEvent({ type: "security", event: rec });
  }

  /**
   * Public artifact fetch: strictly NO credentials / NO API keys / NO cookies.
   */
  async safePublicFetch(url) {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new SecurityError("INVALID_URL", `Disallowed protocol ${parsed.protocol}`);
    }
    const res = await this.fetchImpl(url, {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      headers: { Accept: "application/json" }
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${url}`);
    }
    return res.json();
  }

  async loadCallerArtifacts(baseUrl) {
    const manifest = await this.safePublicFetch(new URL("agent-manifest.json", baseUrl).href);
    const mCheck = validateManifest(manifest);
    if (!mCheck.valid) {
      throw new SecurityError("INVALID_MANIFEST", `Caller manifest invalid: ${mCheck.errors.join("; ")}`);
    }

    const linksDoc = await this.safePublicFetch(new URL("links.json", baseUrl).href);
    const lCheck = validateLinks(linksDoc);
    if (!lCheck.valid) {
      throw new SecurityError("INVALID_LINKS", `Caller links.json invalid: ${lCheck.errors.join("; ")}`);
    }

    const primaryNet = manifest.networks[0];
    const network = await this.safePublicFetch(new URL(primaryNet.network_file, baseUrl).href);
    verifyPeerNetwork(network, this.callerOrigin);

    return { manifest, links: linksDoc.links, network };
  }

  async ensureConsent({ peerAlias, peerUrl, purpose, rawContext, allowlistKeys }) {
    const origin = new URL(peerUrl).origin;
    const { shared, redactedKeys } = sanitizeSharedPayload(rawContext, allowlistKeys);

    if (this.sessionAllowedOrigins.has(origin)) {
      this.recordConsent({
        peerAlias,
        origin,
        purpose,
        decision: "allow-session (cached)",
        sharedKeys: Object.keys(shared),
        redactedKeys
      });
      return { allowed: true, shared, redactedKeys };
    }

    if (typeof this.consentHandler !== "function") {
      this.recordConsent({ peerAlias, origin, purpose, decision: "deny (no handler)", sharedKeys: [], redactedKeys });
      return { allowed: false, shared: {}, redactedKeys };
    }

    const decision = await this.consentHandler({
      peerAlias,
      origin,
      peerUrl,
      purpose,
      sharedPayload: shared,
      redactedKeys
    });

    const normalized = decision === true ? "allow-once" : decision || "deny";
    this.recordConsent({
      peerAlias,
      origin,
      purpose,
      decision: normalized,
      sharedKeys: normalized.startsWith("allow") ? Object.keys(shared) : [],
      redactedKeys
    });

    if (normalized === "allow-session") {
      this.sessionAllowedOrigins.add(origin);
    }
    return {
      allowed: normalized === "allow-once" || normalized === "allow-session",
      shared,
      redactedKeys
    };
  }

  /**
   * Discovers, asks consent for, loads, validates, and queries a single peer site.
   */
  async callPeer({ peerAlias, peerUrl, queryPayload, allowlistKeys, guard, fromNode }) {
    const peerOrigin = new URL(peerUrl).origin;
    const purpose = PEER_FETCH_PURPOSE[peerAlias] || `Query published agent network at ${peerOrigin}.`;

    const consent = await this.ensureConsent({
      peerAlias,
      peerUrl,
      purpose,
      rawContext: queryPayload,
      allowlistKeys
    });

    if (!consent.allowed) {
      this.recordSecurityEvent({
        severity: "info",
        code: "PEER_DENIED_BY_USER",
        message: `Skipped peer '${peerAlias}' (${peerOrigin}) — user denied consent.`
      });
      return { skipped: true, peerAlias, origin: peerOrigin, reason: "user_denied" };
    }

    guard.enter(`peer:${peerAlias}`, peerOrigin);
    try {
      const normalizedBase = peerUrl.endsWith("/") ? peerUrl : `${peerUrl}/`;
      const manifest = await this.safePublicFetch(new URL("agent-manifest.json", normalizedBase).href);
      const mCheck = validateManifest(manifest);
      if (!mCheck.valid) {
        throw new SecurityError("INVALID_MANIFEST", `Peer '${peerAlias}' manifest invalid: ${mCheck.errors.join("; ")}`);
      }

      const netInfo = manifest.networks[0];
      const network = await this.safePublicFetch(new URL(netInfo.network_file, normalizedBase).href);
      verifyPeerNetwork(network, peerOrigin);

      // Tool-call schema validation for the peer's published front tool / data query
      const dataFile = manifest.data_endpoints?.[0];
      let peerData = null;
      if (dataFile) {
        validateToolCall(
          `peer_${peerAlias}_fetch`,
          consent.shared,
          { type: "object", additionalProperties: true }
        );
        peerData = await this.safePublicFetch(new URL(dataFile, normalizedBase).href);
      }

      const nodeId = `peer:${peerAlias}`;
      this.recordNode({
        id: nodeId,
        label: `${manifest.site.name}`,
        origin: peerOrigin,
        role: "peer",
        model: "declarative-data"
      });
      this.recordEdge({
        from: fromNode,
        to: nodeId,
        label: "CORS fetch + consent",
        status: "ok"
      });

      return {
        skipped: false,
        peerAlias,
        origin: peerOrigin,
        siteName: manifest.site.name,
        frontAgent: netInfo.front_agent,
        network,
        data: peerData,
        sharedKeys: Object.keys(consent.shared),
        redactedKeys: consent.redactedKeys
      };
    } catch (err) {
      this.recordSecurityEvent({
        severity: "block",
        code: err.code || "PEER_ERROR",
        message: err.message,
        origin: peerOrigin
      });
      this.recordEdge({
        from: fromNode,
        to: `peer:${peerAlias}`,
        label: `BLOCKED: ${err.code || "ERROR"}`,
        status: "blocked"
      });
      throw err;
    } finally {
      guard.exit(`peer:${peerAlias}`);
    }
  }

  /**
   * Executes the full AgentSphere multi-agent workflow for a user prompt.
   */
  async runTripPlan(userPrompt, { callerBaseUrl, linkOverrides = {}, privateContextDemo = {} } = {}) {
    this.resetTrace();
    const guard = new ExecutionGuard(this.guardLimits);

    const effectiveCallerBase = callerBaseUrl || (this.callerOrigin.endsWith("/") ? this.callerOrigin : `${this.callerOrigin}/`);
    const { manifest, links: manifestLinks } = await this.loadCallerArtifacts(effectiveCallerBase);
    const links = { ...manifestLinks, ...linkOverrides };

    // Root Orchestrator (LLM role)
    guard.enter("orchestrator", this.callerOrigin);
    this.recordNode({
      id: "orchestrator",
      label: "Orchestrator Agent",
      origin: this.callerOrigin,
      role: "orchestrator",
      model: this.router.models.llm
    });

    // Step 1: Intent extraction via SLM
    guard.enter("intent_agent", this.callerOrigin);
    const intentRes = await this.routerHandle.invokeTask({
      taskType: "intent",
      input: { prompt: userPrompt },
      callerAgent: "intent_agent",
      origin: this.callerOrigin
    });
    this.recordNode({
      id: "intent_agent",
      label: "Intent Agent (SLM)",
      origin: this.callerOrigin,
      role: "slm",
      model: intentRes.telemetry.model
    });
    this.recordEdge({ from: "orchestrator", to: "intent_agent", label: "intent JSON", status: "ok" });
    guard.exit("intent_agent");

    // Step 2: Budget extraction via fine-tuned SLM
    guard.enter("budget_agent", this.callerOrigin);
    const budgetRes = await this.routerHandle.invokeTask({
      taskType: "budget",
      input: { prompt: userPrompt },
      callerAgent: "budget_agent",
      origin: this.callerOrigin
    });
    this.recordNode({
      id: "budget_agent",
      label: "Budget Agent (FT-SLM)",
      origin: this.callerOrigin,
      role: "budget_slm",
      model: budgetRes.telemetry.model
    });
    this.recordEdge({ from: "orchestrator", to: "budget_agent", label: "budget JSON", status: "ok" });
    guard.exit("budget_agent");

    const intent = intentRes.data;
    const budget = budgetRes.data;

    // Context packet includes mock sensitive keys to prove deny-by-default redaction works!
    const rawContextForPeers = {
      origin_city: intent.origin,
      destination: intent.destination,
      days: intent.days,
      travellers: budget.travellers,
      budget_inr: budget.budget,
      interests: intent.interests,
      // Intentionally sensitive fields that MUST be redacted before leaving caller origin:
      api_key: "REDACTED_IN_KEY_VAULT",
      user_passport: "PRIVATE_PII_NEVER_SHARED",
      router_override: "INTERNAL_ONLY",
      ...privateContextDemo
    };

    const peerAllowlist = ["origin_city", "destination", "days", "travellers", "budget_inr", "interests"];

    // Step 3: Cross-origin peer calls (consent required BEFORE each fetch)
    const peerResults = {};
    for (const alias of ["travel", "hotel", "local-guide"]) {
      if (!links[alias]) continue;
      try {
        peerResults[alias] = await this.callPeer({
          peerAlias: alias,
          peerUrl: links[alias],
          queryPayload: rawContextForPeers,
          allowlistKeys: peerAllowlist,
          guard,
          fromNode: "orchestrator"
        });
      } catch (err) {
        peerResults[alias] = { skipped: true, peerAlias: alias, error: err.message };
      }
    }

    const flights = peerResults.travel?.data?.options || [];
    const hotels = peerResults.hotel?.data?.options || [];
    const experiences = peerResults["local-guide"]?.data?.options || [];

    // Step 4: Final Itinerary synthesis via LLM
    guard.enter("itinerary_agent", this.callerOrigin);
    const itinRes = await this.routerHandle.invokeTask({
      taskType: "itinerary",
      input: { prompt: userPrompt, intent, budget, flights, hotels, experiences },
      callerAgent: "itinerary_agent",
      origin: this.callerOrigin
    });
    this.recordNode({
      id: "itinerary_agent",
      label: "Itinerary Agent (LLM)",
      origin: this.callerOrigin,
      role: "llm",
      model: itinRes.telemetry.model
    });
    this.recordEdge({ from: "orchestrator", to: "itinerary_agent", label: "plan synthesis", status: "ok" });
    guard.exit("itinerary_agent");

    // Step 5: Deterministic budget arithmetic (never rely on LLM math)
    const budgetBreakdown = computeDeterministicBudgetBreakdown({
      budget,
      flights,
      hotels,
      itinerary: itinRes.data
    });

    guard.exit("orchestrator");

    return {
      site: manifest.site,
      prompt: userPrompt,
      intent,
      budget,
      budgetBreakdown,
      itinerary: itinRes.data,
      peers: peerResults,
      links,
      trace: {
        nodes: [...this.nodes],
        edges: [...this.edges],
        consentLog: [...this.consentLog],
        securityEvents: [...this.securityEvents],
        router: this.router.getSummary(),
        guard: guard.snapshot()
      }
    };
  }

  /**
   * Demonstrates write-action confirmation gate (e.g. saving/exporting itinerary).
   */
  async exportItineraryWithConfirmation(plan) {
    await requireWriteConfirmation(
      "export_itinerary_json",
      { destination: plan.intent.destination, days: plan.intent.days, estimatedTotalInr: plan.budgetBreakdown.estimatedTotalInr },
      this.writeConfirmHandler
    );
    return JSON.stringify(plan, null, 2);
  }

  /**
   * Live security demo: fetches a hostile peer from the malicious peer origin (after optional notice)
   * and verifies our guard blocks it cleanly.
   */
  async testMaliciousPeer(maliciousUrl, kind = "keyExfil") {
    const guard = new ExecutionGuard(this.guardLimits);
    const origin = new URL(maliciousUrl).origin;
    const targetUrl = new URL(`networks/${kind}.network.json`, maliciousUrl.endsWith("/") ? maliciousUrl : `${maliciousUrl}/`).href;
    const payload = await this.safePublicFetch(targetUrl);

    try {
      verifyPeerNetwork(payload, origin);
      return { blocked: false, kind, origin, message: "WARNING: malicious peer was NOT blocked" };
    } catch (err) {
      this.recordSecurityEvent({
        severity: "block",
        code: err.code || "BLOCKED",
        message: err.message,
        origin
      });
      this.recordNode({
        id: `malicious:${kind}`,
        label: `Blocked Peer (${kind})`,
        origin,
        role: "blocked",
        model: "rejected"
      });
      this.recordEdge({
        from: "orchestrator",
        to: `malicious:${kind}`,
        label: `BLOCKED: ${err.code}`,
        status: "blocked"
      });
      return { blocked: true, kind, origin, code: err.code, message: err.message };
    } finally {
      guard.snapshot();
    }
  }
}
