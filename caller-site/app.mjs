import { AgentSphereRuntime } from "./runtime/agent-runtime.mjs";
import { ModelRouter } from "./runtime/model-router/router.mjs";
import { createKeyVault } from "./runtime/security/guard.mjs";
import { createBrowserConsentHandler } from "./consent/consent-dialog.mjs";
import {
  renderExecutionGraph,
  renderRouterTable,
  renderConsentLog,
  renderModelEvalTable
} from "./frontend-panels/panels.mjs";

const keyVault = createKeyVault();
const modalHost = document.getElementById("modal-root");
const { requestPeerConsent, requestWriteConfirmation } = createBrowserConsentHandler(modalHost);

const els = {
  prompt: document.getElementById("prompt-input"),
  runBtn: document.getElementById("run-btn"),
  exportBtn: document.getElementById("export-btn"),
  maliciousBtn: document.getElementById("malicious-btn"),
  resetConsentBtn: document.getElementById("reset-consent-btn"),
  modeSelect: document.getElementById("router-mode"),
  maliciousKind: document.getElementById("malicious-kind"),
  routerUrl: document.getElementById("router-url"),
  routerKey: document.getElementById("router-key"),
  modePill: document.getElementById("mode-pill"),
  originPill: document.getElementById("origin-pill"),
  peerChips: document.getElementById("peer-chips"),
  statusMessage: document.getElementById("status-message"),
  resultsSection: document.getElementById("results-section"),
  itinerarySummary: document.getElementById("itinerary-summary"),
  itineraryDays: document.getElementById("itinerary-days"),
  itineraryTips: document.getElementById("itinerary-tips"),
  budgetBanner: document.getElementById("budget-banner"),
  budgetTable: document.getElementById("budget-table"),
  parsedJson: document.getElementById("parsed-json"),
  peerSources: document.getElementById("peer-sources"),
  graphPanel: document.getElementById("graph-panel"),
  routerPanel: document.getElementById("router-panel"),
  consentPanel: document.getElementById("consent-panel"),
  evalPanel: document.getElementById("eval-panel"),
  graphPill: document.getElementById("graph-pill"),
  routerPill: document.getElementById("router-pill"),
  consentPill: document.getElementById("consent-pill")
};

let currentPlan = null;
let linksMap = {};

const router = new ModelRouter({ mode: "mock", keyVault });
const runtime = new AgentSphereRuntime({
  callerOrigin: window.location.origin,
  router,
  consentHandler: requestPeerConsent,
  writeConfirmHandler: requestWriteConfirmation,
  onEvent: () => refreshDashboard()
});

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function showStatus(msg, isError = false) {
  els.statusMessage.innerHTML = `<div class="sec-banner ${isError ? "" : "info"}">${esc(msg)}</div>`;
}

function refreshDashboard() {
  renderExecutionGraph(els.graphPanel, { nodes: runtime.nodes, edges: runtime.edges });
  const rSum = router.getSummary();
  renderRouterTable(els.routerPanel, rSum);
  renderConsentLog(els.consentPanel, runtime.consentLog, runtime.securityEvents);

  els.graphPill.textContent = `${runtime.nodes.length} nodes · ${runtime.edges.length} edges`;
  els.routerPill.textContent = `${rSum.succeededCalls} ok · ${rSum.escalations} escalated · $${rSum.totalCostUsd}`;
  els.consentPill.textContent = `${runtime.consentLog.length} consent · ${runtime.securityEvents.length} sec`;
}

function syncRouterSettings() {
  const mode = els.modeSelect.value;
  const baseUrl = els.routerUrl.value.trim() || "https://api.otari.ai/v1";
  const apiKey = els.routerKey.value.trim();
  keyVault.configure({ apiKey, routerBaseUrl: baseUrl });
  router.mode = mode;
  router.baseUrl = baseUrl;
  els.modePill.textContent = mode === "live" ? `Mode: Live BYOK (${new URL(baseUrl).host})` : "Mode: Offline Mock (No Keys)";
}

function renderPlan(plan) {
  els.resultsSection.hidden = false;
  els.exportBtn.disabled = false;
  els.itinerarySummary.textContent = plan.itinerary.summary;

  els.itineraryDays.innerHTML = plan.itinerary.days
    .map(
      (d) => `
      <div class="day-card">
        <h4><span>Day ${d.day}: ${esc(d.city)} — ${esc(d.theme)}</span><span>₹${Number(d.estimated_inr).toLocaleString("en-IN")}</span></h4>
        <p><strong>Morning:</strong> ${esc(d.morning)}</p>
        <p><strong>Afternoon:</strong> ${esc(d.afternoon)}</p>
        <p><strong>Evening:</strong> ${esc(d.evening)}</p>
        <p><strong>Food Pick:</strong> ${esc(d.food_pick)}</p>
      </div>`
    )
    .join("");

  els.itineraryTips.innerHTML = `
    <h3 style="font-size:0.84rem;margin:12px 0 4px;color:#94a3b8">Budget Tips</h3>
    <ul style="margin:0;padding-left:18px;font-size:0.82rem;color:#cbd5e1">
      ${(plan.itinerary.tips || []).map((t) => `<li>${esc(t)}</li>`).join("")}
    </ul>
  `;

  const b = plan.budgetBreakdown;
  els.budgetBanner.innerHTML = `
    <div class="budget-banner ${b.withinBudget ? "ok" : "over"}">
      ${b.withinBudget ? "WITHIN BUDGET" : "OVER BUDGET"} — Estimated ₹${b.estimatedTotalInr.toLocaleString("en-IN")} vs. cap ₹${b.effectiveCapInr.toLocaleString("en-IN")} (${b.travellers} travellers · ₹${b.perPersonInr.toLocaleString("en-IN")}/person)
    </div>
  `;

  els.budgetTable.innerHTML = `
    <thead><tr><th>Category</th><th>Calculation</th><th class="num">INR</th></tr></thead>
    <tbody>
      ${b.items.map((i) => `<tr><td>${esc(i.category)}</td><td style="color:#94a3b8">${esc(i.detail)}</td><td class="num">₹${i.amountInr.toLocaleString("en-IN")}</td></tr>`).join("")}
      <tr class="total"><td>Estimated Total</td><td>${b.remainingInr >= 0 ? `Remaining ₹${b.remainingInr.toLocaleString("en-IN")}` : `Over by ₹${Math.abs(b.remainingInr).toLocaleString("en-IN")}`}</td><td class="num">₹${b.estimatedTotalInr.toLocaleString("en-IN")}</td></tr>
    </tbody>
  `;

  els.parsedJson.textContent = JSON.stringify({ intent_slm: plan.intent, budget_ft_slm: plan.budget }, null, 2);

  const loadedPeers = Object.values(plan.peers).filter((p) => !p.skipped);
  els.peerSources.innerHTML = `
    <h3 style="font-size:0.84rem;margin:0 0 6px;color:#94a3b8">Peer Data Sources Loaded (${loadedPeers.length})</h3>
    <ul style="margin:0;padding-left:18px;font-size:0.78rem;color:#cbd5e1">
      ${
        loadedPeers.length
          ? loadedPeers.map((p) => `<li><strong>${esc(p.siteName)}</strong> (<code>${esc(p.origin)}</code>) — front agent: <code>${esc(p.frontAgent)}</code></li>`).join("")
          : "<li>No peers approved for this run.</li>"
      }
    </ul>
  `;
}

async function init() {
  els.originPill.textContent = `Caller: ${window.location.origin}`;
  try {
    const res = await fetch("./links.json");
    const doc = await res.json();
    linksMap = doc.links || {};
    els.peerChips.innerHTML = Object.entries(linksMap)
      .map(([alias, url]) => `<span class="peer-chip">peer:<code>${esc(alias)}</code> → <code>${esc(new URL(url).origin)}</code></span>`)
      .join("");
  } catch (err) {
    showStatus(`Failed loading links.json: ${err.message}`, true);
  }

  try {
    const mRes = await fetch("./data/model-metrics.json");
    if (mRes.ok) {
      const metrics = await mRes.json();
      renderModelEvalTable(els.evalPanel, metrics);
    } else {
      renderModelEvalTable(els.evalPanel, null);
    }
  } catch {
    renderModelEvalTable(els.evalPanel, null);
  }

  refreshDashboard();
}

els.modeSelect.addEventListener("change", syncRouterSettings);
els.routerUrl.addEventListener("change", syncRouterSettings);
els.routerKey.addEventListener("change", syncRouterSettings);

els.runBtn.addEventListener("click", async () => {
  syncRouterSettings();
  if (router.mode === "live" && !keyVault.hasKey()) {
    showStatus("Enter an API key for Live BYOK mode, or switch back to Deterministic Mock mode.", true);
    return;
  }
  els.runBtn.disabled = true;
  showStatus("Discovering peers and waiting for user consent…");
  try {
    const plan = await runtime.runTripPlan(els.prompt.value.trim(), {
      callerBaseUrl: window.location.href.split("#")[0].split("?")[0]
    });
    currentPlan = plan;
    renderPlan(plan);
    refreshDashboard();
    const approved = Object.values(plan.peers).filter((p) => !p.skipped).length;
    showStatus(`Plan complete! ${approved} cross-origin peer(s) loaded under caller router with zero keys shared.`);
  } catch (err) {
    showStatus(`Run failed: ${err.message}`, true);
  } finally {
    els.runBtn.disabled = false;
  }
});

els.exportBtn.addEventListener("click", async () => {
  if (!currentPlan) return;
  try {
    const jsonText = await runtime.exportItineraryWithConfirmation(currentPlan);
    const blob = new Blob([jsonText], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "agentsphere-itinerary.json";
    a.click();
    URL.revokeObjectURL(a.href);
    showStatus("Exported itinerary JSON after explicit write confirmation.");
  } catch (err) {
    showStatus(`Export cancelled: ${err.message}`, true);
  }
});

els.maliciousBtn.addEventListener("click", async () => {
  const kind = els.maliciousKind.value;
  const maliciousUrl = `http://127.0.0.1:4177/`;
  try {
    const res = await runtime.testMaliciousPeer(maliciousUrl, kind);
    refreshDashboard();
    if (res.blocked) {
      showStatus(`BLOCKED malicious peer (${res.kind}) from ${res.origin} — ${res.code}: ${res.message}`, false);
    } else {
      showStatus(`WARNING: malicious peer ${res.kind} was NOT blocked!`, true);
    }
  } catch (err) {
    showStatus(`Malicious peer demo error (ensure scripts/serve-all.mjs is running): ${err.message}`, true);
  }
});

els.resetConsentBtn.addEventListener("click", () => {
  runtime.sessionAllowedOrigins.clear();
  runtime.consentLog = [];
  runtime.securityEvents = [];
  refreshDashboard();
  showStatus("Cleared cached session consents and audit logs.");
});

init();
