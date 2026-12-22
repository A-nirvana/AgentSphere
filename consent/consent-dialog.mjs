/**
 * AgentSphere Consent Dialog & Write Confirmation Modal
 * Shows:
 * - Target peer origin
 * - Stated purpose
 * - Exact allowlisted payload fields to be shared
 * - Private/sensitive fields REDACTED by default
 * Actions: Allow Once, Allow for Session, Deny.
 */

function escapeHtml(val) {
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function createBrowserConsentHandler(mountEl) {
  const host = mountEl || document.body;

  function renderModal(html) {
    const overlay = document.createElement("div");
    overlay.className = "consent-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML = `<div class="consent-card">${html}</div>`;
    host.appendChild(overlay);
    return overlay;
  }

  function requestPeerConsent({ peerAlias, origin, purpose, sharedPayload, redactedKeys }) {
    return new Promise((resolve) => {
      const overlay = renderModal(`
        <div class="consent-badge">Cross-Origin Peer Consent Required</div>
        <h2>Allow access to <code>${escapeHtml(peerAlias)}</code>?</h2>
        <dl class="consent-meta">
          <dt>Origin</dt>
          <dd><code>${escapeHtml(origin)}</code></dd>
          <dt>Purpose</dt>
          <dd>${escapeHtml(purpose)}</dd>
          <dt>Credentials</dt>
          <dd><strong>None sent.</strong> Your API key stays in your caller router (<code>credentials: "omit"</code>).</dd>
        </dl>
        <div class="consent-grid">
          <div class="consent-box shared">
            <h3>Data shared (allowlisted)</h3>
            <pre>${escapeHtml(JSON.stringify(sharedPayload, null, 2))}</pre>
          </div>
          <div class="consent-box redacted">
            <h3>Withheld by default (blocked)</h3>
            <ul>
              ${(redactedKeys || []).map((k) => `<li><code>${escapeHtml(k)}</code></li>`).join("") || "<li><em>None</em></li>"}
            </ul>
          </div>
        </div>
        <div class="consent-actions">
          <button type="button" class="btn btn-danger" data-decision="deny">Deny</button>
          <button type="button" class="btn btn-secondary" data-decision="allow-once">Allow Once</button>
          <button type="button" class="btn btn-primary" data-decision="allow-session">Allow for Session</button>
        </div>
      `);

      const cleanup = (decision) => {
        overlay.remove();
        resolve(decision);
      };

      overlay.querySelectorAll("[data-decision]").forEach((btn) => {
        btn.addEventListener("click", () => cleanup(btn.getAttribute("data-decision")));
      });
    });
  }

  function requestWriteConfirmation({ action, details }) {
    return new Promise((resolve) => {
      const overlay = renderModal(`
        <div class="consent-badge warn">Write Action Confirmation</div>
        <h2>Confirm action: <code>${escapeHtml(action)}</code></h2>
        <p class="consent-sub">This action modifies local state or exports data. Explicit approval is required.</p>
        <div class="consent-box shared">
          <h3>Action details</h3>
          <pre>${escapeHtml(JSON.stringify(details, null, 2))}</pre>
        </div>
        <div class="consent-actions">
          <button type="button" class="btn btn-danger" data-ok="no">Cancel</button>
          <button type="button" class="btn btn-primary" data-ok="yes">Approve Action</button>
        </div>
      `);

      overlay.querySelector('[data-ok="no"]').addEventListener("click", () => {
        overlay.remove();
        resolve(false);
      });
      overlay.querySelector('[data-ok="yes"]').addEventListener("click", () => {
        overlay.remove();
        resolve(true);
      });
    });
  }

  return { requestPeerConsent, requestWriteConfirmation };
}
