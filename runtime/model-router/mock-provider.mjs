/**
 * Deterministic offline mock provider for AgentSphere.
 * Runs with ZERO API keys and produces realistic, reproducible SLM/LLM outputs
 * for the demo query and general travel-budget prompts.
 */

export function parseBudgetDeterministic(text) {
  const s = String(text || "").toLowerCase();

  // Travellers
  let travellers = 1;
  const wordNums = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, couple: 2, solo: 1 };
  const travMatch = s.match(/\b(\d+|one|two|three|four|five|six|couple|solo)\s*(?:people|persons?|travellers?|travelers?|adults?|pax|friends?)\b/);
  if (travMatch) {
    travellers = Number(travMatch[1]) || wordNums[travMatch[1]] || 1;
  } else if (/\bfor\s+(?:two|2|us\s+both|a\s+couple)\b/.test(s)) {
    travellers = 2;
  } else if (/\bfor\s+(one|two|three|four|five|six)\b/.test(s)) {
    const m = s.match(/\bfor\s+(one|two|three|four|five|six)\b/);
    travellers = wordNums[m[1]] || 1;
  }

  // Amount extraction
  let amount = 100000;
  const lakhMatch = s.match(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs)\b/);
  const kMatch = s.match(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*k\b/);
  const rawMatch = s.match(/(?:₹|rs\.?|inr)\s*(\d[\d,]*)/);
  if (lakhMatch) {
    amount = Math.round(parseFloat(lakhMatch[1]) * 100000);
  } else if (kMatch) {
    amount = Math.round(parseFloat(kMatch[1]) * 1000);
  } else if (rawMatch) {
    amount = Math.round(parseFloat(rawMatch[1].replace(/,/g, "")));
  }

  // Per-person conversion -> total trip budget (matches DECISIONS.md #9)
  const isPerPerson = /\b(per\s*person|each|pp|a\s*head)\b/.test(s);
  if (isPerPerson && travellers > 1) {
    amount = amount * travellers;
  }

  // Flight inclusion
  let flight_included = true;
  if (/\b(excluding|excl\.?|without|no|minus|excluding\s+the)\s+flights?\b/.test(s)) {
    flight_included = false;
  } else if (/\b(including|incl\.?|with)\s+flights?\b/.test(s)) {
    flight_included = true;
  }

  // Budget type
  const budget_type = /\b(around|approx(?:imately)?|about|roughly|near)\b/.test(s) ? "approximate" : "maximum";

  // Flexibility %
  let flexibility_percent = 0;
  const flexMatch = s.match(/(?:stretch|flex(?:ible)?|buffer|extra|plus|up\s+by|can\s+go\s+up)\s*(?:by|up\s+to)?\s*(\d+(?:\.\d+)?)\s*%/);
  if (flexMatch) {
    flexibility_percent = Number(flexMatch[1]);
  }

  return {
    budget: amount,
    currency: "INR",
    travellers,
    flight_included,
    budget_type,
    flexibility_percent
  };
}

export function parseIntentDeterministic(text) {
  const s = String(text || "").toLowerCase();

  const daysMatch = s.match(/(\d+)\s*[-\s]?\s*day/);
  const days = daysMatch ? Math.min(30, Math.max(1, parseInt(daysMatch[1], 10))) : 5;

  const fromMatch = String(text || "").match(/\bfrom\s+([A-Z][a-zA-Z\s]{1,20}?)(?=\s+(?:for|within|under|to|in|budget|\d|,|\.)|$)/);
  const toMatch = String(text || "").match(/(?:plan\s+(?:a|an)?\s*(?:\d+[-\s]*day\s*)?)([A-Z][a-zA-Z]+)(?=\s+(?:trip|itinerary|holiday|vacation|from))/);

  const origin = fromMatch ? fromMatch[1].trim() : "Hyderabad";
  const destination = toMatch ? toMatch[1].trim() : (/japan/i.test(s) ? "Japan" : "Japan");

  const budget = parseBudgetDeterministic(text);

  const interests = [];
  if (/adventure|hike|mountain|outdoor|thrill|fuji/i.test(s)) interests.push("adventure");
  if (/food|ramen|sushi|street\s*food|culinary|local\s*food|izakaya/i.test(s)) interests.push("local food");
  if (/tech|robot|akihabara|gaming|ai|teamlab|gadget/i.test(s)) interests.push("technology");
  if (/culture|temple|shrine|history|kyoto/i.test(s)) interests.push("culture");
  if (/nature|park|garden|cherry/i.test(s)) interests.push("nature");
  if (interests.length === 0) interests.push("local food", "culture");

  return {
    origin,
    destination,
    days,
    travellers: budget.travellers,
    interests,
    task_kind: "trip_planning"
  };
}

export function buildItineraryDeterministic({ intent, budget, flights, hotels, experiences }) {
  const daysCount = intent?.days || 5;
  const interests = intent?.interests || ["adventure", "local food", "technology"];
  const selectedFlight = flights?.[0];
  const selectedHotel = hotels?.[0];
  const perDayPool = experiences || [];

  const dayPlans = [
    {
      day: 1,
      city: "Tokyo",
      theme: "Arrival, Neon Streets & Izakaya Kickoff",
      morning: `Land at ${selectedFlight?.destination_airport || "NRT/HND"}, pick up Suica IC card, and take airport rail to ${selectedHotel?.area || "Asakusa"}.`,
      afternoon: "Check in / drop bags, stroll Senso-ji & Nakamise-dori for matcha snacks and heritage streets.",
      evening: "Shibuya Scramble Crossing & Omoide Yokocho alleyways for yakitori and ramen.",
      food_pick: "Ichiran or local Asakusa tonkotsu ramen + taiyaki street dessert",
      estimated_inr: 4200
    },
    {
      day: 2,
      city: "Tokyo",
      theme: "Future Tech, Digital Art & Akihabara",
      morning: perDayPool[0]?.title || "teamLab Borderless digital art museum (Azabudai Hills)",
      afternoon: "Miraikan National Museum of Emerging Science & Innovation (Odaiba robotics & space exhibits).",
      evening: "Akihabara Electric Town retro arcades, gadget alleys & themed maid/robot cafe photo walk.",
      food_pick: "Conveyor-belt sushi (Kura Sushi) & Akihabara curry rice",
      estimated_inr: 5800
    },
    {
      day: 3,
      city: "Hakone / Mt. Fuji Area",
      theme: "Adventure Day Trip: Ropeway, Volcano Valley & Lake Ashi",
      morning: "Early Odakyu romance/local train to Hakone using day pass; hike scenic Old Tokaido cedar trail.",
      afternoon: "Owakudani volcanic valley ropeway & Lake Ashi sightseeing boat with Mt. Fuji views (weather permitting).",
      evening: "Budget foot-bath / onsen stop and return to Tokyo; relaxed dinner near Shinjuku.",
      food_pick: "Kuro-tamago (black volcanic eggs) & Hakone soba noodles",
      estimated_inr: 6500
    },
    {
      day: 4,
      city: "Kamakura & Enoshima",
      theme: "Coastal Hike, Shrines & Local Street Food",
      morning: "Take JR train to Kamakura; hike the Daibutsu Trail from Kita-Kamakura to the Great Buddha.",
      afternoon: "Enoshima island sea caves, cliff walkways & coastal lighthouse lookout.",
      evening: "Return via Yokohama Chinatown or Shimokitazawa indie lanes for local street bites.",
      food_pick: "Shirasu-don (fresh coastal whitebait bowl) & takoyaki",
      estimated_inr: 4600
    },
    {
      day: 5,
      city: "Tokyo",
      theme: "Tsukiji Market, Souvenirs & Departure",
      morning: "Tsukiji Outer Market street-food walk (tamagoyaki, matcha latte, grilled skewers).",
      afternoon: "Ueno Park & Ameyoko market for last-minute tech/snack souvenirs (Don Quijote tax-free).",
      evening: `Airport rail back to ${selectedFlight?.destination_airport || "NRT/HND"} for return flight to ${intent?.origin || "Hyderabad"}.`,
      food_pick: "Tsukiji tamagoyaki, wagyu skewers & airport bento",
      estimated_inr: 3900
    }
  ];

  // Adjust if user asked for more/fewer than 5 days
  const days = dayPlans.slice(0, daysCount);
  while (days.length < daysCount) {
    const n = days.length + 1;
    days.push({
      day: n,
      city: n % 2 === 0 ? "Tokyo" : "Nikko",
      theme: "Bonus Exploration Day",
      morning: "Guided heritage walk and scenic viewpoint hike.",
      afternoon: "Local craft workshop and neighbourhood cafe hopping.",
      evening: "Night market exploration and casual izakaya dinner.",
      food_pick: "Regional set meal (teishoku) & seasonal sweets",
      estimated_inr: 4500
    });
  }

  return {
    summary: `${daysCount}-day ${intent?.destination || "Japan"} itinerary from ${intent?.origin || "Hyderabad"} for ${intent?.travellers || 2} travellers focused on ${interests.join(", ")}. Grounded in cross-origin Travel, Hotel, and Local Guide peer data within ₹${Number(budget?.budget || 100000).toLocaleString("en-IN")} (${budget?.budget_type || "maximum"}).`,
    days,
    tips: [
      "Book low-cost connecting flights (e.g., Scoot/AirAsia via SIN or KUL) 6–8 weeks early to stay within ₹1 lakh total for two.",
      "Use a shared Suica/Pasmo mobile IC card for metro rides instead of taxis to save ~₹8,000+.",
      "Convenience stores (7-Eleven, Lawson, FamilyMart) provide great ₹300–₹450 breakfasts on adventure days."
    ]
  };
}

/**
 * Simulates SLM/LLM response with realistic latency, token estimates, and cost.
 * Can optionally inject malformed output on the first attempt to test escalation/retry logic.
 */
export async function mockModelCall({ taskType, tier, input, attempt = 1, faultInjection = null }) {
  const latencyMap = { slm: 42, budget_slm: 38, llm: 165 };
  const latencyMs = latencyMap[tier] || 60;
  await new Promise((r) => setTimeout(r, Math.min(25, latencyMs / 5)));

  if (faultInjection === "timeout" && tier !== "llm" && attempt === 1) {
    await new Promise((r) => setTimeout(r, 200));
    throw new Error("Mock timeout");
  }
  if (faultInjection === "invalid_json_once" && tier !== "llm" && attempt === 1) {
    return {
      rawText: "{ broken json output from slm",
      tokensIn: 84,
      tokensOut: 19,
      costUsd: 0.000012,
      latencyMs,
      model: tier === "budget_slm" ? "mock/agentsphere-budget-1.5b" : "mock/qwen2.5-1.5b-instruct"
    };
  }
  if (faultInjection === "invalid_json_always" && tier !== "llm") {
    return {
      rawText: '{"bad_field": "missing required schema fields"}',
      tokensIn: 90,
      tokensOut: 22,
      costUsd: 0.000014,
      latencyMs,
      model: tier === "budget_slm" ? "mock/agentsphere-budget-1.5b" : "mock/qwen2.5-1.5b-instruct"
    };
  }

  let data;
  let model;
  let tokensIn;
  let tokensOut;
  let costUsd;

  if (taskType === "intent") {
    data = parseIntentDeterministic(input.prompt || input.text || "");
    model = tier === "llm" ? "mock/gpt-4o-mini" : "mock/qwen2.5-1.5b-instruct";
    tokensIn = 112;
    tokensOut = 58;
    costUsd = tier === "llm" ? 0.000052 : 0.000011;
  } else if (taskType === "budget") {
    data = parseBudgetDeterministic(input.prompt || input.text || "");
    model = tier === "llm" ? "mock/gpt-4o-mini" : "mock/agentsphere-budget-1.5b";
    tokensIn = 96;
    tokensOut = 44;
    costUsd = tier === "llm" ? 0.000041 : 0.000008;
  } else {
    data = buildItineraryDeterministic(input);
    model = "mock/gpt-4o-mini";
    tokensIn = 640;
    tokensOut = 480;
    costUsd = 0.000384;
  }

  return {
    rawText: JSON.stringify(data),
    tokensIn,
    tokensOut,
    costUsd,
    latencyMs,
    model
  };
}
