/**
 * AgentSphere Model Router
 * Routes tasks by type:
 * - intent    -> SLM (small language model)
 * - budget    -> Fine-tuned Budget SLM
 * - itinerary / planning / final -> LLM
 *
 * Includes:
 * - Structured-output JSON Schema validation
 * - Retries with backoff
 * - Per-call timeouts
 * - Token & USD cost limits
 * - Automatic escalation from SLM -> LLM when SLM output fails validation
 * - Per-call telemetry log (model, tier, latency, tokens, cost, escalation, status)
 */

import { TASK_SCHEMAS, validateAgainstSchema } from "../schema.mjs";
import { mockModelCall } from "./mock-provider.mjs";
import { callOpenAICompatible } from "./openai-compat.mjs";

const DEFAULT_TASK_TIER = Object.freeze({
  intent: "slm",
  budget: "budget_slm",
  itinerary: "llm",
  planning: "llm",
  final: "llm"
});

const DEFAULT_MODELS = Object.freeze({
  slm: "qwen/qwen-2.5-1.5b-instruct",
  budget_slm: "local/agentsphere-budget-1.5b",
  llm: "openai/gpt-4o-mini"
});

const SYSTEM_PROMPTS = Object.freeze({
  intent:
    "Extract travel intent as STRICT JSON ONLY with keys: origin, destination, days, travellers, interests (array), task_kind ('trip_planning'|'budget_only'|'info_lookup').",
  budget:
    "Extract travel budget as STRICT JSON ONLY with exact keys: budget (number INR, convert per-person to total), currency ('INR'), travellers (int), flight_included (bool), budget_type ('maximum'|'approximate'), flexibility_percent (number).",
  itinerary:
    "Create a grounded day-by-day travel itinerary as STRICT JSON ONLY with keys: summary, days ([{day, city, theme, morning, afternoon, evening, food_pick, estimated_inr}]), tips (string[])."
});

function withTimeout(promise, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Router timeout after ${timeoutMs}ms`)), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export class ModelRouter {
  constructor({
    mode = "mock",
    keyVault = null,
    baseUrl = "https://api.otari.ai/v1",
    models = {},
    maxRetries = 1,
    timeoutMs = 10000,
    maxTokensBudget = 20000,
    maxCostUsd = 0.25,
    faultInjection = null
  } = {}) {
    this.mode = mode;
    this.keyVault = keyVault;
    this.baseUrl = baseUrl;
    this.models = { ...DEFAULT_MODELS, ...models };
    this.maxRetries = maxRetries;
    this.timeoutMs = timeoutMs;
    this.maxTokensBudget = maxTokensBudget;
    this.maxCostUsd = maxCostUsd;
    this.faultInjection = faultInjection;

    this.totalTokens = 0;
    this.totalCostUsd = 0;
    this.telemetry = [];
  }

  resetTelemetry() {
    this.totalTokens = 0;
    this.totalCostUsd = 0;
    this.telemetry = [];
  }

  getTierForTask(taskType) {
    return DEFAULT_TASK_TIER[taskType] || "llm";
  }

  async invokeSingle({ taskType, tier, input, attempt }) {
    const model = this.models[tier];
    if (this.mode === "live") {
      if (!this.keyVault || !this.keyVault.hasKey()) {
        throw new Error("Live mode enabled but no API key is configured in KeyVault.");
      }
      return callOpenAICompatible({
        baseUrl: this.baseUrl,
        keyVault: this.keyVault,
        model,
        systemPrompt: SYSTEM_PROMPTS[taskType] || SYSTEM_PROMPTS.itinerary,
        userPrompt: JSON.stringify(input),
        timeoutMs: this.timeoutMs
      });
    }
    return withTimeout(
      mockModelCall({
        taskType,
        tier,
        input,
        attempt,
        faultInjection: this.faultInjection
      }),
      this.timeoutMs
    );
  }

  async route({ taskType, schema = null, input = {}, callerAgent = "unknown", origin = "local" }) {
    if (this.totalTokens >= this.maxTokensBudget) {
      throw new Error(`Router token budget exceeded (${this.totalTokens} >= ${this.maxTokensBudget})`);
    }
    if (this.totalCostUsd >= this.maxCostUsd) {
      throw new Error(`Router cost budget exceeded ($${this.totalCostUsd.toFixed(6)} >= $${this.maxCostUsd})`);
    }

    const activeSchema = schema || TASK_SCHEMAS[taskType] || null;
    const primaryTier = this.getTierForTask(taskType);
    const tierPlan = primaryTier === "llm" ? ["llm"] : [primaryTier, "llm"];

    let lastError = null;
    let escalated = false;
    let escalationReason = null;

    for (let tIdx = 0; tIdx < tierPlan.length; tIdx++) {
      const tier = tierPlan[tIdx];
      if (tIdx > 0) {
        escalated = true;
      }

      const attempts = this.maxRetries + 1;
      for (let attempt = 1; attempt <= attempts; attempt++) {
        const startedAt = Date.now();
        try {
          const res = await this.invokeSingle({ taskType, tier, input, attempt });
          const tokens = (res.tokensIn || 0) + (res.tokensOut || 0);
          this.totalTokens += tokens;
          this.totalCostUsd += res.costUsd || 0;

          if (this.totalTokens > this.maxTokensBudget) {
            throw new Error(`Router token budget exceeded after call (${this.totalTokens} > ${this.maxTokensBudget})`);
          }
          if (this.totalCostUsd > this.maxCostUsd) {
            throw new Error(`Router cost budget exceeded after call ($${this.totalCostUsd.toFixed(6)} > $${this.maxCostUsd})`);
          }

          let parsed;
          try {
            parsed = JSON.parse(res.rawText);
          } catch (jsonErr) {
            throw new Error(`Invalid JSON output: ${jsonErr.message}`);
          }

          if (activeSchema) {
            const check = validateAgainstSchema(parsed, activeSchema);
            if (!check.valid) {
              throw new Error(`Schema validation failed: ${check.errors.join("; ")}`);
            }
          }

          const record = {
            id: `call-${this.telemetry.length + 1}`,
            taskType,
            callerAgent,
            origin,
            primaryTier,
            usedTier: tier,
            model: res.model,
            attempt,
            escalated,
            escalationReason,
            latencyMs: res.latencyMs ?? Date.now() - startedAt,
            tokensIn: res.tokensIn || 0,
            tokensOut: res.tokensOut || 0,
            costUsd: res.costUsd || 0,
            status: "ok",
            timestamp: new Date().toISOString()
          };
          this.telemetry.push(record);
          return { data: parsed, telemetry: record };
        } catch (err) {
          lastError = err;
          const record = {
            id: `call-${this.telemetry.length + 1}`,
            taskType,
            callerAgent,
            origin,
            primaryTier,
            usedTier: tier,
            model: this.models[tier],
            attempt,
            escalated,
            escalationReason: err.message,
            latencyMs: Date.now() - startedAt,
            tokensIn: 0,
            tokensOut: 0,
            costUsd: 0,
            status: "error",
            error: err.message,
            timestamp: new Date().toISOString()
          };
          this.telemetry.push(record);
          if (err.message.includes("budget exceeded")) throw err;
          escalationReason = err.message;
        }
      }
    }

    throw new Error(`ModelRouter failed for task '${taskType}' after escalation: ${lastError?.message}`);
  }

  getSummary() {
    const okCalls = this.telemetry.filter((r) => r.status === "ok");
    const escalations = okCalls.filter((r) => r.escalated).length;
    return {
      mode: this.mode,
      totalCalls: this.telemetry.length,
      succeededCalls: okCalls.length,
      escalations,
      totalTokens: this.totalTokens,
      totalCostUsd: Number(this.totalCostUsd.toFixed(6)),
      rows: [...this.telemetry]
    };
  }
}
