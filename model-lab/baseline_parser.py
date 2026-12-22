"""
Deterministic reference baseline parser for AgentSphere INR budget extraction.
Outputs the exact 6-field schema:
  budget (int INR, total trip), currency ("INR"), travellers (int),
  flight_included (bool), budget_type ("maximum"|"approximate"), flexibility_percent (number).
"""

import re

WORD_NUMS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
    "couple": 2, "solo": 1
}


def parse_budget(text: str) -> dict:
    s = (text or "").lower()

    # 1. Travellers
    travellers = 1
    m_trav = re.search(
        r"\b(\d+|one|two|three|four|five|six|couple|solo)\s*(?:people|persons?|travellers?|travelers?|adults?|pax|friends?|holiday|trip)?\b",
        s,
    )
    m_explicit = re.search(
        r"\b(\d+|one|two|three|four|five|six)\s*(?:people|persons?|travellers?|travelers?|adults?|pax|friends?)\b",
        s,
    )
    if m_explicit:
        tok = m_explicit.group(1)
        travellers = int(tok) if tok.isdigit() else WORD_NUMS.get(tok, 1)
    elif re.search(r"\b(a\s+couple|couple)\b", s):
        travellers = 2
    elif re.search(r"\bsolo\b", s):
        travellers = 1
    elif re.search(r"\bfor\s+(two|2)\b", s):
        travellers = 2
    elif re.search(r"\bfor\s+(one|three|four|five|six)\b", s):
        tok = re.search(r"\bfor\s+(one|three|four|five|six)\b", s).group(1)
        travellers = WORD_NUMS[tok]
    elif m_trav and m_trav.group(1) in ("couple", "solo"):
        travellers = WORD_NUMS[m_trav.group(1)]

    # 2. Amount in INR (supports lakh/lac/lak, k, Rs/INR/₹ with Indian or Western commas)
    amount = 0
    m_lakh = re.search(r"(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?|lak)\b", s)
    m_k = re.search(r"(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*k\b", s)
    m_raw = re.search(r"(?:₹|rs\.?|inr)\s*(\d[\d,]*)", s)
    if m_lakh:
        amount = round(float(m_lakh.group(1)) * 100000)
    elif m_k:
        amount = round(float(m_k.group(1)) * 1000)
    elif m_raw:
        amount = int(round(float(m_raw.group(1).replace(",", ""))))

    # Per-person -> total trip budget (see DECISIONS.md #9)
    if re.search(r"\b(per\s*person|each|pp|a\s*head)\b", s) and travellers > 1:
        amount *= travellers

    # 3. Flight inclusion (handles common typos like flihgts / exclding)
    flight_included = True
    if re.search(
        r"\b(excluding|excl\.?|exclding|without|no|minus)\s+(?:flights?|airfare)\b|\b(?:flights?|airfare)\s+(?:excluded|excl\.?)\b",
        s,
    ):
        flight_included = False
    elif re.search(
        r"\b(including|incl\.?|with)\s+(?:flih?ghts?|airfare)\b|\b(?:flih?ghts?|airfare)\s+(?:included|incl\.?)\b",
        s,
    ):
        flight_included = True

    # 4. Budget type (handles aprox typo)
    if re.search(r"\b(around|approx(?:imately)?|aprox|about|roughly|near)\b", s):
        budget_type = "approximate"
    else:
        budget_type = "maximum"

    # 5. Flexibility %
    flex = 0
    m_flex = re.search(
        r"(?:stretch|flex(?:ible)?|buffer|extra|plus|can\s+go\s+up)\s*(?:by|up\s+to|up\s+by)?\s*(\d+(?:\.\d+)?)\s*%|\b(\d+(?:\.\d+)?)\s*%\s*(?:buffer|flex|extra)\b",
        s,
    )
    if m_flex:
        val = float(m_flex.group(1) or m_flex.group(2))
        flex = int(val) if val.is_integer() else val

    return {
        "budget": int(amount),
        "currency": "INR",
        "travellers": int(travellers),
        "flight_included": bool(flight_included),
        "budget_type": budget_type,
        "flexibility_percent": flex,
    }
