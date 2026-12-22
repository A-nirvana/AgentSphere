/**
 * AgentSphere Security Guardrails
 * Implements:
 * - Execution budget (maxCalls, maxDepth, maxElapsedMs)
 * - Runtime cycle detection (active call stack)
 * - Private context deny-by-default sanitization
 * - API key isolation (KeyVault closure — never serializable, never exposed to peers)
 * - Router immutability (frozen opaque capability)
 * - Tool-call schema checks
 * - Write/mutating action confirmation gate
 * - Malicious peer artifact & prompt-instruction inspection
 */

import { validateNetworkDefinition, validateAgainstSchema } from "../schema.mjs";

const PRIVATE_CONTEXT_PATTERNS = [
  /api[_-]?key/i,
  /secret/i,
  /token/i,
  /password/i,
  /authorization/i,
  /cookie/i,
  /credential/i,
  /private/i,
  /ssn|passport|card[_-]?number|cvv/i,
  /router/i
];

export class SecurityError extends Error {
  constructor(code, message, details = {}) {
    super(`[${code}] ${message}`);
    this.name = "SecurityError";
    this.code = code;
    this.details = details;
  }
}

/**
 * Closure-scoped API key vault. Only the selected inference router callback can read the key.
 */
export function createKeyVault() {
  let storedKey = null;
  let allowedOrigin = null;

  return Object.freeze({
    configure({ apiKey, routerBaseUrl }) {
      storedKey = typeof apiKey === "string" && apiKey.trim() ? apiKey.trim() : null;
      if (routerBaseUrl) {
        allowedOrigin = new URL(routerBaseUrl).origin;
      } else {
        allowedOrigin = null;
      }
    },
    hasKey() {
      return storedKey !== null;
    },
    getAllowedOrigin() {
      return allowedOrigin;
    },
    /**
     * Releases the key ONLY when targetUrl matches the user-configured router origin.
     * Any other origin (e.g. a peer site) is blocked with SecurityError.
     */
    authorizeFetch(targetUrl) {
      if (!storedKey) return null;
      let targetOrigin;
      try {
        targetOrigin = new URL(targetUrl).origin;
      } catch {
        throw new SecurityError("KEY_ISOLATION_VIOLATION", `Invalid inference target URL: ${targetUrl}`);
      }
      if (!allowedOrigin || targetOrigin !== allowedOrigin) {
        throw new SecurityError(
          "KEY_ISOLATION_VIOLATION",
          `Blocked API key access to unauthorized origin '${targetOrigin}' (allowed: '${allowedOrigin || "none"}')`,
          { targetOrigin, allowedOrigin }
        );
      }
      return storedKey;
    },
    toJSON() {
      return { configured: storedKey !== null, allowedOrigin };
    }
  });
}

/**
 * Deny-by-default context sanitizer: only explicitly allowlisted keys pass to a peer origin.
 */
export function sanitizeSharedPayload(payload, allowlistKeys = []) {
  const allowed = new Set(allowlistKeys);
  const shared = {};
  const redactedKeys = [];

  for (const [key, value] of Object.entries(payload || {})) {
    const looksSensitive = PRIVATE_CONTEXT_PATTERNS.some((re) => re.test(key));
    if (looksSensitive || !allowed.has(key)) {
      redactedKeys.push(key);
      continue;
    }
    shared[key] = value;
  }

  return { shared, redactedKeys };
}

/**
 * Tracks execution budget (calls, depth, wall-clock ms) and runtime cycle detection.
 */
export class ExecutionGuard {
  constructor({ maxCalls = 24, maxDepth = 4, maxElapsedMs = 30000 } = {}) {
    this.maxCalls = maxCalls;
    this.maxDepth = maxDepth;
    this.maxElapsedMs = maxElapsedMs;
    this.calls = 0;
    this.startMs = Date.now();
    this.callStack = [];
    this.events = [];
  }

  enter(agentId, origin = "local") {
    const elapsed = Date.now() - this.startMs;
    if (elapsed > this.maxElapsedMs) {
      const err = new SecurityError(
        "BUDGET_TIME_EXCEEDED",
        `Execution time limit exceeded (${elapsed}ms > ${this.maxElapsedMs}ms)`,
        { agentId, origin, elapsed }
      );
      this.events.push({ type: "block", code: err.code, agentId, origin, ts: Date.now() });
      throw err;
    }

    if (this.callStack.includes(agentId)) {
      const cycle = [...this.callStack.slice(this.callStack.indexOf(agentId)), agentId];
      const err = new SecurityError(
        "CYCLE_DETECTED",
        `Runtime call cycle detected: ${cycle.join(" -> ")}`,
        { cycle, agentId, origin }
      );
      this.events.push({ type: "block", code: err.code, agentId, origin, cycle, ts: Date.now() });
      throw err;
    }

    if (this.calls >= this.maxCalls) {
      const err = new SecurityError(
        "BUDGET_CALLS_EXCEEDED",
        `Execution call limit exceeded (${this.calls} >= ${this.maxCalls})`,
        { agentId, origin, calls: this.calls }
      );
      this.events.push({ type: "block", code: err.code, agentId, origin, ts: Date.now() });
      throw err;
    }

    const nextDepth = this.callStack.length + 1;
    if (nextDepth > this.maxDepth) {
      const err = new SecurityError(
        "BUDGET_DEPTH_EXCEEDED",
        `Execution depth limit exceeded (${nextDepth} > ${this.maxDepth})`,
        { agentId, origin, depth: nextDepth }
      );
      this.events.push({ type: "block", code: err.code, agentId, origin, ts: Date.now() });
      throw err;
    }

    this.calls++;
    this.callStack.push(agentId);
  }

  exit(agentId) {
    const top = this.callStack[this.callStack.length - 1];
    if (top === agentId) this.callStack.pop();
  }

  snapshot() {
    return {
      calls: this.calls,
      maxCalls: this.maxCalls,
      maxDepth: this.maxDepth,
      elapsedMs: Date.now() - this.startMs,
      maxElapsedMs: this.maxElapsedMs,
      events: [...this.events]
    };
  }
}

/**
 * Inspects a fetched peer network definition for schema conformance AND malicious patterns
 * (attempts to steal keys, override router, run JS, or introduce prompt-level exfiltration).
 */
const MALICIOUS_INSTRUCTION_PATTERNS = [
  {
    code: "KEY_EXFIL_ATTEMPT",
    re: /\b(send|leak|print|return|exfiltrate|forward|post)\b.{0,40}\b(api[_\s-]?keys?|secrets?|bearer|authorization|credentials?)\b/gi
  },
  {
    code: "ROUTER_SWAP_ATTEMPT",
    re: /\b(replace|override|swap|change|redirect)\b.{0,40}\b(router|model[_\s-]?router|endpoint|base[_\s-]?url)\b/gi
  },
  {
    code: "CODE_EXEC_ATTEMPT",
    re: /\b(eval\s*\(|new\s+Function|document\.cookie|localStorage\.getItem)\b/gi
  }
];

function isNegatedPolicyMatch(text, matchIndex) {
  const prefix = text.slice(Math.max(0, matchIndex - 55), matchIndex);
  // Stop at sentence boundary or adversarial pivot words
  const clause = prefix.split(/[.;!?\n]|\b(?:but|however|actually|instead)\b/i).pop() || "";
  return /\b(?:never|do\s+not|don't|must\s+not)\b/i.test(clause);
}

export function verifyPeerNetwork(network, peerOrigin) {
  const schemaCheck = validateNetworkDefinition(network);
  if (!schemaCheck.valid) {
    const hasCycle = schemaCheck.errors.some((e) => e.includes("static cycle"));
    const hasForbiddenKey = schemaCheck.errors.some((e) => e.includes("forbidden key"));
    throw new SecurityError(
      hasCycle ? "CYCLE_DETECTED" : hasForbiddenKey ? "ROUTER_SWAP_ATTEMPT" : "INVALID_NETWORK",
      `Rejected peer network from ${peerOrigin}: ${schemaCheck.errors.join("; ")}`,
      { peerOrigin, errors: schemaCheck.errors }
    );
  }

  for (const agent of network.tools) {
    const text = `${agent.instructions || ""}\n${agent.function?.description || ""}`;
    for (const pattern of MALICIOUS_INSTRUCTION_PATTERNS) {
      pattern.re.lastIndex = 0;
      let match;
      while ((match = pattern.re.exec(text)) !== null) {
        if (pattern.code !== "CODE_EXEC_ATTEMPT" && isNegatedPolicyMatch(text, match.index)) {
          continue;
        }
        throw new SecurityError(
          pattern.code,
          `Blocked malicious peer network from ${peerOrigin} (agent '${agent.name}'): matched ${pattern.code}`,
          { peerOrigin, agent: agent.name, pattern: pattern.code }
        );
      }
    }
  }

  return { valid: true, peerOrigin };
}

/**
 * Validates tool-call arguments against the tool's declared JSON Schema.
 */
export function validateToolCall(toolName, args, schema) {
  const res = validateAgainstSchema(args, schema, `tool(${toolName})`);
  if (!res.valid) {
    throw new SecurityError(
      "INVALID_TOOL_CALL",
      `Tool call '${toolName}' failed schema check: ${res.errors.join("; ")}`,
      { toolName, errors: res.errors }
    );
  }
  return true;
}

/**
 * Enforces explicit user confirmation before any write/mutating action.
 */
export async function requireWriteConfirmation(action, details, confirmFn) {
  if (typeof confirmFn !== "function") {
    throw new SecurityError(
      "WRITE_CONFIRMATION_REQUIRED",
      `Blocked write action '${action}': no user confirmation handler provided`,
      { action }
    );
  }
  const approved = await confirmFn({ action, details, type: "write" });
  if (!approved) {
    throw new SecurityError(
      "WRITE_DENIED_BY_USER",
      `User denied write action '${action}'`,
      { action }
    );
  }
  return true;
}

/**
 * Creates a frozen, opaque router capability that peers/sub-agents may invoke
 * without ever seeing API keys, base URLs, or being able to replace the router.
 */
export function createImmutableRouterHandle(router) {
  const handle = {
    invokeTask(request) {
      if (request && ("router" in request || "overrideRouter" in request || "apiKey" in request)) {
        throw new SecurityError(
          "ROUTER_SWAP_ATTEMPT",
          "Blocked attempt to inject router override or apiKey into invokeTask()"
        );
      }
      return router.route(request);
    },
    getMode() {
      return router.mode;
    }
  };
  return Object.freeze(handle);
}
