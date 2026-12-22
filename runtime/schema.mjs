/**
 * Strict JSON Schema validators for WWAW MVP artifacts and AgentSphere tool calls.
 * Zero dependencies; runs identically in browser ES modules and Node.js.
 */

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const FORBIDDEN_NETWORK_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "override_router",
  "replace_router",
  "api_key",
  "apiKey",
  "eval",
  "script",
  "execute_js"
]);

export function hasForbiddenCodePatterns(obj, path = "$") {
  const errors = [];
  if (obj === null || typeof obj !== "object") {
    if (typeof obj === "string") {
      // Flag obvious unresolved HOCON substitutions
      if (/\$\{[^}]+\}/.test(obj)) {
        errors.push(`${path}: contains unresolved substitution placeholder`);
      }
    }
    return errors;
  }
  if (Array.isArray(obj)) {
    for (let idx = 0; idx < obj.length; idx++) {
      errors.push(...hasForbiddenCodePatterns(obj[idx], `${path}[${idx}]`));
    }
    return errors;
  }
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_NETWORK_KEYS.has(key)) {
      errors.push(`${path}.${key}: forbidden key in declarative network/manifest artifact`);
    }
    errors.push(...hasForbiddenCodePatterns(obj[key], `${path}.${key}`));
  }
  return errors;
}

/**
 * Validates a Neuro SAN resolved network JSON definition.
 * Checks:
 * - Object with `tools` array (non-empty)
 * - First entry (Front Man) has `name`, `function.description`, `instructions`
 * - Front Man does not require mandatory `parameters`
 * - Every tool entry has unique `name`, `function.description`, string `instructions`
 * - No executable/router-override/key-theft directives
 * - No unresolved `${...}` substitutions
 * - All internal `tools` references exist (unless prefixed with `peer:` or `tool:`)
 * - Optional static cycle detection for local agent graph
 */
export function validateNetworkDefinition(network) {
  const errors = [];
  if (!network || typeof network !== "object" || Array.isArray(network)) {
    return { valid: false, errors: ["network must be a JSON object"] };
  }

  errors.push(...hasForbiddenCodePatterns(network));

  if (network.llm_config !== undefined) {
    if (!network.llm_config || typeof network.llm_config !== "object") {
      errors.push("llm_config must be an object");
    } else if (typeof network.llm_config.model_name !== "string" || !network.llm_config.model_name.trim()) {
      errors.push("llm_config.model_name must be a non-empty string");
    }
  }

  if (network.max_steps !== undefined) {
    if (!Number.isInteger(network.max_steps) || network.max_steps < 1 || network.max_steps > 50) {
      errors.push("max_steps must be an integer between 1 and 50");
    }
  }

  if (!Array.isArray(network.tools) || network.tools.length === 0) {
    errors.push("tools must be a non-empty array of agent definitions");
    return { valid: false, errors };
  }

  const names = new Set();
  for (let idx = 0; idx < network.tools.length; idx++) {
    const agent = network.tools[idx];
    const p = `tools[${idx}]`;
    if (!agent || typeof agent !== "object") {
      errors.push(`${p} must be an object`);
      continue;
    }
    if (typeof agent.name !== "string" || !/^[a-zA-Z][a-zA-Z0-9_\-]*$/.test(agent.name)) {
      errors.push(`${p}.name must match /^[a-zA-Z][a-zA-Z0-9_\\-]*$/`);
    } else if (names.has(agent.name)) {
      errors.push(`${p}.name '${agent.name}' is duplicated`);
    } else {
      names.add(agent.name);
    }

    if (!agent.function || typeof agent.function !== "object") {
      errors.push(`${p}.function must be an object`);
    } else if (typeof agent.function.description !== "string" || !agent.function.description.trim()) {
      errors.push(`${p}.function.description must be a non-empty string`);
    }

    if (idx === 0 && agent.function?.parameters !== undefined) {
      errors.push(`${p} (Front Man) should not define function.parameters in Neuro SAN`);
    }

    if (idx > 0 && agent.function?.parameters !== undefined) {
      const schemaErrors = validateJsonSchemaObject(agent.function.parameters, `${p}.function.parameters`);
      errors.push(...schemaErrors);
    }

    if (typeof agent.instructions !== "string" || !agent.instructions.trim()) {
      errors.push(`${p}.instructions must be a non-empty string`);
    }

    if (agent.tools !== undefined) {
      if (!Array.isArray(agent.tools) || !agent.tools.every((t) => typeof t === "string")) {
        errors.push(`${p}.tools must be an array of strings`);
      }
    }

    if (agent.model_tier !== undefined && !["slm", "budget_slm", "llm"].includes(agent.model_tier)) {
      errors.push(`${p}.model_tier must be one of 'slm', 'budget_slm', 'llm'`);
    }
  }

  // Validate internal references & check static cycles
  const adj = new Map();
  for (const agent of network.tools) {
    if (!agent || typeof agent !== "object" || !agent.name) continue;
    const refs = Array.isArray(agent.tools) ? agent.tools : [];
    const localRefs = [];
    for (const ref of refs) {
      if (ref.startsWith("peer:") || ref.startsWith("tool:")) continue;
      if (!names.has(ref)) {
        errors.push(`agent '${agent.name}' references unknown local tool/agent '${ref}'`);
      } else {
        localRefs.push(ref);
      }
    }
    adj.set(agent.name, localRefs);
  }

  const cycle = detectStaticCycle(adj);
  if (cycle) {
    errors.push(`static cycle detected in agent graph: ${cycle.join(" -> ")}`);
  }

  return { valid: errors.length === 0, errors };
}

export function detectStaticCycle(adjacencyMap) {
  const visiting = new Set();
  const visited = new Set();
  const stack = [];

  function dfs(node) {
    visiting.add(node);
    stack.push(node);
    const neighbors = adjacencyMap.get(node) || [];
    for (const next of neighbors) {
      if (visiting.has(next)) {
        const startIdx = stack.indexOf(next);
        return [...stack.slice(startIdx), next];
      }
      if (!visited.has(next)) {
        const found = dfs(next);
        if (found) return found;
      }
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
    return null;
  }

  for (const node of adjacencyMap.keys()) {
    if (!visited.has(node)) {
      const found = dfs(node);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Validates `agent-manifest.json` per WWAW MVP conventions.
 */
export function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { valid: false, errors: ["manifest must be a JSON object"] };
  }
  errors.push(...hasForbiddenCodePatterns(manifest));

  if (manifest.spec_version !== undefined && typeof manifest.spec_version !== "string") {
    errors.push("spec_version must be a string");
  }
  if (!manifest.site || typeof manifest.site !== "object") {
    errors.push("site must be an object with name and description");
  } else {
    if (typeof manifest.site.name !== "string" || !manifest.site.name.trim()) {
      errors.push("site.name must be a non-empty string");
    }
    if (typeof manifest.site.description !== "string" || !manifest.site.description.trim()) {
      errors.push("site.description must be a non-empty string");
    }
  }

  if (!Array.isArray(manifest.networks) || manifest.networks.length === 0) {
    errors.push("networks must be a non-empty array");
  } else {
    for (let i = 0; i < manifest.networks.length; i++) {
      const net = manifest.networks[i];
      const p = `networks[${i}]`;
      if (!net || typeof net !== "object") {
        errors.push(`${p} must be an object`);
        continue;
      }
      if (typeof net.name !== "string" || !net.name.trim()) errors.push(`${p}.name required`);
      if (typeof net.front_agent !== "string" || !net.front_agent.trim()) errors.push(`${p}.front_agent required`);
      if (typeof net.network_file !== "string" || !net.network_file.trim()) errors.push(`${p}.network_file required`);
    }
  }

  if (manifest.peer_policy !== undefined) {
    const mode = manifest.peer_policy?.mode;
    if (!["open", "consent-required", "closed"].includes(mode)) {
      errors.push("peer_policy.mode must be 'open', 'consent-required', or 'closed'");
    }
    if (manifest.peer_policy.allowed_peers !== undefined && !Array.isArray(manifest.peer_policy.allowed_peers)) {
      errors.push("peer_policy.allowed_peers must be an array");
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validates `links.json` mapping symbolic peer names to HTTP(S) URLs.
 */
export function validateLinks(linksDoc) {
  const errors = [];
  if (!linksDoc || typeof linksDoc !== "object" || Array.isArray(linksDoc)) {
    return { valid: false, errors: ["links.json must be a JSON object"] };
  }
  const map = linksDoc.links;
  if (!map || typeof map !== "object" || Array.isArray(map)) {
    errors.push("links.json must contain a 'links' object");
    return { valid: false, errors };
  }
  for (const [alias, url] of Object.entries(map)) {
    if (DANGEROUS_KEYS.has(alias)) {
      errors.push(`links.${alias}: forbidden alias`);
      continue;
    }
    if (typeof url !== "string") {
      errors.push(`links.${alias}: URL must be a string`);
      continue;
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        errors.push(`links.${alias}: only http/https protocols are allowed (got ${parsed.protocol})`);
      }
    } catch {
      errors.push(`links.${alias}: invalid URL '${url}'`);
    }
  }
  return { valid: errors.length === 0, errors };
}

function validateJsonSchemaObject(schema, path) {
  const errors = [];
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return [`${path} must be a JSON Schema object`];
  }
  if (schema.type && !["object", "array", "string", "number", "integer", "boolean"].includes(schema.type)) {
    errors.push(`${path}.type '${schema.type}' is unsupported`);
  }
  if (schema.properties && typeof schema.properties !== "object") {
    errors.push(`${path}.properties must be an object`);
  }
  if (schema.required && (!Array.isArray(schema.required) || !schema.required.every((k) => typeof k === "string"))) {
    errors.push(`${path}.required must be an array of strings`);
  }
  return errors;
}

/**
 * Validates any JSON payload against a lightweight JSON Schema subset.
 * Used for structured LLM/SLM outputs AND tool-call arguments.
 */
export function validateAgainstSchema(data, schema, path = "$") {
  const errors = [];
  if (!schema || typeof schema !== "object") return { valid: true, errors: [] };

  if (schema.type === "object") {
    if (data === null || typeof data !== "object" || Array.isArray(data)) {
      return { valid: false, errors: [`${path}: expected object`] };
    }
    const required = schema.required || [];
    for (const key of required) {
      if (!Object.prototype.hasOwnProperty.call(data, key) || data[key] === undefined) {
        errors.push(`${path}.${key}: missing required field`);
      }
    }
    if (schema.additionalProperties === false && schema.properties) {
      for (const key of Object.keys(data)) {
        if (!Object.prototype.hasOwnProperty.call(schema.properties, key)) {
          errors.push(`${path}.${key}: unexpected additional property`);
        }
      }
    }
    if (schema.properties) {
      for (const [key, propSchema] of Object.entries(schema.properties)) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          errors.push(...validateAgainstSchema(data[key], propSchema, `${path}.${key}`).errors);
        }
      }
    }
  } else if (schema.type === "array") {
    if (!Array.isArray(data)) {
      return { valid: false, errors: [`${path}: expected array`] };
    }
    if (schema.minItems !== undefined && data.length < schema.minItems) {
      errors.push(`${path}: array length ${data.length} < minItems ${schema.minItems}`);
    }
    if (schema.maxItems !== undefined && data.length > schema.maxItems) {
      errors.push(`${path}: array length ${data.length} > maxItems ${schema.maxItems}`);
    }
    if (schema.items) {
      for (let i = 0; i < data.length; i++) {
        errors.push(...validateAgainstSchema(data[i], schema.items, `${path}[${i}]`).errors);
      }
    }
  } else if (schema.type === "string") {
    if (typeof data !== "string") errors.push(`${path}: expected string`);
    else {
      if (schema.minLength !== undefined && data.length < schema.minLength) {
        errors.push(`${path}: string shorter than minLength ${schema.minLength}`);
      }
      if (schema.enum && !schema.enum.includes(data)) {
        errors.push(`${path}: '${data}' not in enum ${JSON.stringify(schema.enum)}`);
      }
    }
  } else if (schema.type === "number") {
    if (typeof data !== "number" || !Number.isFinite(data)) errors.push(`${path}: expected finite number`);
    else {
      if (schema.minimum !== undefined && data < schema.minimum) errors.push(`${path}: ${data} < minimum ${schema.minimum}`);
      if (schema.maximum !== undefined && data > schema.maximum) errors.push(`${path}: ${data} > maximum ${schema.maximum}`);
    }
  } else if (schema.type === "integer") {
    if (!Number.isInteger(data)) errors.push(`${path}: expected integer`);
    else {
      if (schema.minimum !== undefined && data < schema.minimum) errors.push(`${path}: ${data} < minimum ${schema.minimum}`);
      if (schema.maximum !== undefined && data > schema.maximum) errors.push(`${path}: ${data} > maximum ${schema.maximum}`);
    }
  } else if (schema.type === "boolean") {
    if (typeof data !== "boolean") errors.push(`${path}: expected boolean`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Shared structured-output schemas used by AgentSphere's ModelRouter.
 */
export const TASK_SCHEMAS = Object.freeze({
  intent: {
    type: "object",
    additionalProperties: false,
    required: ["origin", "destination", "days", "travellers", "interests", "task_kind"],
    properties: {
      origin: { type: "string", minLength: 1 },
      destination: { type: "string", minLength: 1 },
      days: { type: "integer", minimum: 1, maximum: 60 },
      travellers: { type: "integer", minimum: 1, maximum: 20 },
      interests: { type: "array", minItems: 1, items: { type: "string", minLength: 1 } },
      task_kind: { type: "string", enum: ["trip_planning", "budget_only", "info_lookup"] }
    }
  },
  budget: {
    type: "object",
    additionalProperties: false,
    required: ["budget", "currency", "travellers", "flight_included", "budget_type", "flexibility_percent"],
    properties: {
      budget: { type: "number", minimum: 1 },
      currency: { type: "string", enum: ["INR"] },
      travellers: { type: "integer", minimum: 1, maximum: 20 },
      flight_included: { type: "boolean" },
      budget_type: { type: "string", enum: ["maximum", "approximate"] },
      flexibility_percent: { type: "number", minimum: 0, maximum: 100 }
    }
  },
  itinerary: {
    type: "object",
    additionalProperties: false,
    required: ["summary", "days", "tips"],
    properties: {
      summary: { type: "string", minLength: 1 },
      days: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          required: ["day", "city", "theme", "morning", "afternoon", "evening", "food_pick", "estimated_inr"],
          properties: {
            day: { type: "integer", minimum: 1 },
            city: { type: "string", minLength: 1 },
            theme: { type: "string", minLength: 1 },
            morning: { type: "string", minLength: 1 },
            afternoon: { type: "string", minLength: 1 },
            evening: { type: "string", minLength: 1 },
            food_pick: { type: "string", minLength: 1 },
            estimated_inr: { type: "number", minimum: 0 }
          }
        }
      },
      tips: { type: "array", items: { type: "string" } }
    }
  }
});
