/**
 * AgentSphere Dashboard & Trace View Panels
 * Plain, fast, dependency-free renderers for:
 * 1. Agent execution graph (SVG, cross-origin nodes + blocked malicious nodes)
 * 2. Per-task model-router telemetry table
 * 3. Consent & origin audit log
 * 4. Model-evaluation table loaded from model-metrics.json
 */

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const ROLE_COLORS = {
  orchestrator: { fill: "#1d4ed8", stroke: "#60a5fa" },
  slm: { fill: "#0f766e", stroke: "#2dd4bf" },
  budget_slm: { fill: "#7c3aed", stroke: "#c4b5fd" },
  llm: { fill: "#0369a1", stroke: "#38bdf8" },
  peer: { fill: "#15803d", stroke: "#4ade80" },
  blocked: { fill: "#991b1b", stroke: "#f87171" }
};

export function renderExecutionGraph(container, { nodes = [], edges = [] } = {}) {
  if (!nodes.length) {
    container.innerHTML = `<p class="panel-empty">Run a trip plan to inspect the cross-origin agent execution graph.</p>`;
    return;
  }

  const width = 860;
  const centerX = width / 2;
  const orchY = 62;
  const row2Y = 195;

  const orch = nodes.find((n) => n.id === "orchestrator") || nodes[0];
  const others = nodes.filter((n) => n.id !== orch.id);
  const gap = others.length > 0 ? Math.max(122, (width - 80) / others.length) : 140;
  const startX = centerX - ((others.length - 1) * gap) / 2;

  const coords = new Map();
  coords.set(orch.id, { x: centerX, y: orchY });
  others.forEach((n, idx) => coords.set(n.id, { x: startX + idx * gap, y: row2Y }));

  const edgeSvg = edges
    .map((e) => {
      const a = coords.get(e.from);
      const b = coords.get(e.to);
      if (!a || !b) return "";
      const isBlocked = e.status === "blocked";
      const color = isBlocked ? "#ef4444" : "#475569";
      const dash = isBlocked ? 'stroke-dasharray="6,4"' : "";
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2 - 4;
      return `
        <g>
          <line x1="${a.x}" y1="${a.y + 24}" x2="${b.x}" y2="${b.y - 24}" stroke="${color}" stroke-width="2" ${dash} marker-end="url(#${isBlocked ? "arrow-red" : "arrow-slate"})" />
          <rect x="${midX - 46}" y="${midY - 9}" width="92" height="16" rx="4" fill="#0b1120" opacity="0.92" />
          <text x="${midX}" y="${midY + 3}" text-anchor="middle" fill="${isBlocked ? "#fca5a5" : "#94a3b8"}" font-size="9.5" font-family="ui-monospace, monospace">${esc(e.label)}</text>
        </g>
      `;
    })
    .join("");

  const nodeSvg = nodes
    .map((n) => {
      const c = coords.get(n.id);
      const palette = ROLE_COLORS[n.role] || ROLE_COLORS.slm;
      const shortOrigin = String(n.origin || "").replace(/^https?:\/\//, "");
      const w = 114;
      return `
        <g transform="translate(${c.x - w / 2}, ${c.y - 24})">
          <rect width="${w}" height="48" rx="8" fill="${palette.fill}" fill-opacity="0.28" stroke="${palette.stroke}" stroke-width="1.6" />
          <text x="${w / 2}" y="17" text-anchor="middle" fill="#f8fafc" font-size="10.2" font-weight="600" font-family="system-ui, sans-serif">${esc(n.label.slice(0, 18))}</text>
          <text x="${w / 2}" y="31" text-anchor="middle" fill="#cbd5e1" font-size="8.6" font-family="ui-monospace, monospace">${esc(shortOrigin)}</text>
          <text x="${w / 2}" y="42" text-anchor="middle" fill="#93c5fd" font-size="8" font-family="ui-monospace, monospace">${esc(String(n.model || "").split("/").pop().slice(0, 19))}</text>
        </g>
      `;
    })
    .join("");

  container.innerHTML = `
    <div class="graph-wrap">
      <svg viewBox="0 0 ${width} 265" role="img" aria-label="Agent execution graph">
        <defs>
          <marker id="arrow-slate" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
            <path d="M0,0 L0,6 L7,3 z" fill="#64748b" />
          </marker>
          <marker id="arrow-red" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
            <path d="M0,0 L0,6 L7,3 z" fill="#ef4444" />
          </marker>
        </defs>
        ${edgeSvg}
        ${nodeSvg}
      </svg>
    </div>
    <div class="legend-row">
      <span><i class="legend-dot" style="background:#60a5fa"></i>Orchestrator (LLM)</span>
      <span><i class="legend-dot" style="background:#2dd4bf"></i>Intent (SLM)</span>
      <span><i class="legend-dot" style="background:#c4b5fd"></i>Budget (Fine-tuned SLM)</span>
      <span><i class="legend-dot" style="background:#4ade80"></i>Cross-Origin Peer</span>
      <span><i class="legend-dot" style="background:#f87171"></i>Blocked Malicious Peer</span>
    </div>
  `;
}

export function renderRouterTable(container, routerSummary) {
  const rows = routerSummary?.rows || [];
  if (!rows.length) {
    container.innerHTML = `<p class="panel-empty">No inference calls yet.</p>`;
    return;
  }
  const body = rows
    .map(
      (r) => `
      <tr>
        <td><code>${esc(r.taskType)}</code></td>
        <td><code>${esc(r.callerAgent)}</code></td>
        <td><code>${esc(r.usedTier)}</code></td>
        <td><code>${esc(r.model)}</code></td>
        <td>${esc(r.latencyMs)} ms</td>
        <td>${esc(r.tokensIn)} / ${esc(r.tokensOut)}</td>
        <td>$${Number(r.costUsd || 0).toFixed(6)}</td>
        <td>${r.escalated ? '<span class="panel-pill warn">ESCALATED</span>' : r.status === "ok" ? '<span class="panel-pill ok">OK</span>' : '<span class="panel-pill bad">ERR</span>'}</td>
      </tr>`
    )
    .join("");

  container.innerHTML = `
    <div class="panel-table-wrap">
      <table class="panel-table">
        <thead>
          <tr><th>Task</th><th>Agent</th><th>Tier</th><th>Model</th><th>Latency</th><th>Tokens (in/out)</th><th>Cost</th><th>Status</th></tr>
        </thead>
        <tbody>${body}</tbody>
      </table>
    </div>
  `;
}

export function renderConsentLog(container, consentLog = [], securityEvents = []) {
  if (!consentLog.length && !securityEvents.length) {
    container.innerHTML = `<p class="panel-empty">No cross-origin consent requests or security events recorded yet.</p>`;
    return;
  }
  const consentRows = consentLog
    .map(
      (c) => `
      <tr>
        <td><code>${esc(c.peerAlias)}</code></td>
        <td><code>${esc(c.origin)}</code></td>
        <td><span class="panel-pill ${c.decision.startsWith("allow") ? "ok" : "bad"}">${esc(c.decision)}</span></td>
        <td>${esc((c.sharedKeys || []).join(", ") || "none")}</td>
        <td>${esc((c.redactedKeys || []).join(", ") || "none")}</td>
      </tr>`
    )
    .join("");

  const secRows = securityEvents
    .map(
      (s) => `
      <tr>
        <td><span class="panel-pill ${s.severity === "block" ? "bad" : "warn"}">${esc(s.code)}</span></td>
        <td><code>${esc(s.origin || "local")}</code></td>
        <td colspan="3">${esc(s.message)}</td>
      </tr>`
    )
    .join("");

  container.innerHTML = `
    <div class="panel-table-wrap">
      <table class="panel-table">
        <thead>
          <tr><th>Peer / Code</th><th>Origin</th><th>Decision</th><th>Shared Keys</th><th>Withheld / Detail</th></tr>
        </thead>
        <tbody>${consentRows}${secRows}</tbody>
      </table>
    </div>
  `;
}

export function renderModelEvalTable(container, metrics) {
  const models = metrics?.models || [];
  if (!models.length) {
    container.innerHTML = `<p class="panel-empty">No model-evaluation metrics JSON loaded yet. Run <code>npm run test:model</code>.</p>`;
    return;
  }
  const rows = models
    .map(
      (m) => `
      <tr>
        <td><strong>${esc(m.name)}</strong><br/><span style="color:#64748b;font-size:0.72rem">${esc(m.notes || "")}</span></td>
        <td>${m.exact_match === null ? "<em>Pending Colab</em>" : `${(m.exact_match * 100).toFixed(1)}%`}</td>
        <td>${m.json_validity === null ? "—" : `${(m.json_validity * 100).toFixed(1)}%`}</td>
        <td>${m.adversarial_exact_match === null ? "—" : `${(m.adversarial_exact_match * 100).toFixed(1)}%`}</td>
        <td>${m.avg_latency_ms === null ? "—" : `${m.avg_latency_ms} ms`}</td>
        <td>${m.cost_per_1k_calls_usd === null ? "—" : `$${m.cost_per_1k_calls_usd}`}</td>
      </tr>`
    )
    .join("");

  container.innerHTML = `
    <p style="font-size:0.78rem;color:#94a3b8;margin:0 0 8px 0">
      Split: <code>${esc(metrics.split_summary || "")}</code> · Fields: exact 6-field INR budget schema.
    </p>
    <div class="panel-table-wrap">
      <table class="panel-table">
        <thead>
          <tr><th>Model</th><th>Exact Match (Test)</th><th>JSON Validity</th><th>Adversarial (30)</th><th>Avg Latency</th><th>Cost / 1k calls</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}
