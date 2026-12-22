/**
 * Live OpenAI-compatible HTTP adapter.
 * Compatible with Mozilla Otari (`https://api.otari.ai/v1`), OpenRouter, OpenAI, or any
 * CORS-enabled OpenAI-compatible router endpoint.
 * API keys are retrieved ONLY through the caller's closure-scoped KeyVault.
 */

export async function callOpenAICompatible({
  baseUrl,
  keyVault,
  model,
  systemPrompt,
  userPrompt,
  timeoutMs = 15000,
  temperature = 0,
  maxTokens = 900,
  fetchImpl = (...args) => globalThis.fetch(...args)
}) {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const apiKey = keyVault.authorizeFetch(endpoint);
  if (!apiKey) {
    throw new Error("Live mode requires an API key configured in the caller's KeyVault.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = Date.now();
  const doFetch = fetchImpl === globalThis.fetch ? (...args) => globalThis.fetch(...args) : fetchImpl;

  try {
    const response = await doFetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ]
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`Router HTTP ${response.status}: ${errText.slice(0, 200)}`);
    }

    const body = await response.json();
    const rawText = body.choices?.[0]?.message?.content ?? "";
    const tokensIn = body.usage?.prompt_tokens ?? Math.ceil((systemPrompt.length + userPrompt.length) / 4);
    const tokensOut = body.usage?.completion_tokens ?? Math.ceil(rawText.length / 4);
    const latencyMs = Date.now() - start;

    // Conservative indicative pricing estimate (USD per 1M tokens)
    const isSmall = /1\.5b|3b|8b|mini|haiku|flash/i.test(model);
    const costUsd = isSmall
      ? (tokensIn * 0.05 + tokensOut * 0.15) / 1_000_000
      : (tokensIn * 0.15 + tokensOut * 0.60) / 1_000_000;

    return { rawText, tokensIn, tokensOut, costUsd, latencyMs, model };
  } finally {
    clearTimeout(timer);
  }
}
