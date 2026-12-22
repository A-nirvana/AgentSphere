"""
Programmatic dataset generator for AgentSphere INR travel-budget extraction.
Produces 900+ examples with exact ground-truth labels (exact 6-field JSON):
  - budget (number, INR — per-person expressions multiplied to total trip budget)
  - currency ("INR")
  - travellers (int)
  - flight_included (bool)
  - budget_type ("maximum" | "approximate")
  - flexibility_percent (number)

Splits train / val / test BY TEMPLATE FAMILY so the test set evaluates
genuinely unseen phrasing. Also writes 30 hand-crafted adversarial test cases.
"""

import json
import random
from pathlib import Path

OUT_DIR = Path(__file__).parent / "data"
OUT_DIR.mkdir(parents=True, exist_ok=True)

SEED = 20261222
RNG = random.Random(SEED)

# Template families grouped strictly by split (NO family overlap across splits)
TRAIN_FAMILIES = [
    ("T1_basic_max", "{trav_phrase}, budget {max_kw} {amt_str} {flight_phrase}{flex_suffix}."),
    ("T2_plan_trip", "Plan a trip for {trav_phrase} {max_kw} {amt_str} {flight_phrase}{flex_suffix}"),
    ("T3_approx_first", "{approx_kw} {amt_str} {flight_phrase} for {trav_phrase}{flex_suffix}"),
    ("T4_cap_reverse", "{flight_phrase_cap}, {trav_phrase}, keeping total {max_kw} {amt_str}{flex_suffix}."),
    ("T5_typo_casual", "hi need trip {trav_phrase} {bword} {type_kw} {amt_str} {flight_phrase}{flex_suffix}"),
    ("T6_spend_total", "We want to spend {type_kw} {amt_str} total for {trav_phrase}, {flight_phrase}{flex_suffix}."),
    ("T7_per_person_train", "{trav_phrase}, {pp_amt_str} per person {type_kw} {flight_phrase}{flex_suffix}."),
    ("T8_colon_spec", "Travellers: {trav_num}; Budget: {type_kw} {amt_str}; {flight_phrase}{flex_suffix}"),
]

VAL_FAMILIES = [
    ("V1_looking_for", "Looking for a holiday for {trav_phrase}; total cap {type_kw} {amt_str}, {flight_phrase}{flex_suffix}."),
    ("V2_can_afford", "Can afford {type_kw} {amt_str} for {trav_phrase} ({flight_phrase}){flex_suffix}."),
    ("V3_pp_val", "Budgeting {pp_amt_str} each for {trav_phrase}, {type_kw}, {flight_phrase}{flex_suffix}."),
]

TEST_FAMILIES = [
    ("E1_unseen_header", "Trip budget note -> {flight_phrase} | {trav_phrase} | {type_kw} {amt_str}{flex_suffix}"),
    ("E2_unseen_conversational", "Hey! Just {trav_phrase} travelling. Try staying {type_kw} {amt_str}, {flight_phrase}{flex_suffix}."),
    ("E3_unseen_pp_end", "Make it {trav_phrase}, spending {pp_amt_str} pp ({type_kw}), {flight_phrase}{flex_suffix}"),
    ("E4_unseen_suffix_type", "{amt_str} ({type_kw}) for {trav_phrase}, {flight_phrase}{flex_suffix}"),
]

TYPO_BWORD = ["budget", "budget", "bduget", "budjet", "buget"]
MAX_KWS = ["under", "within", "up to", "max", "at most", "no more than", "less than", "capped at"]
APPROX_KWS = ["around", "approx", "approximately", "about", "roughly", "near", "aprox"]
FLIGHT_INCL = [
    "flights included", "including flights", "incl. flights", "with flights",
    "flihgts included", "flights incl", "airfare included", "with airfare"
]
FLIGHT_EXCL = [
    "excluding flights", "excl. flights", "without flights", "no flights",
    "minus flights", "exclding flights", "flights excluded", "excluding airfare"
]
FLEX_PHRASES = [
    (0, ""),
    (0, ""),
    (0, ""),
    (5, ", can stretch by 5%"),
    (10, ", can stretch by 10%"),
    (10, ", flexible up to 10%"),
    (12, ", 12% buffer allowed"),
    (15, ", stretch up by 15%"),
    (20, ", can go up 20%"),
    (8, ", plus 8% flex"),
]

AMOUNTS_INR = [
    25000, 30000, 40000, 45000, 50000, 60000, 65000, 75000, 80000,
    85000, 90000, 100000, 110000, 120000, 125000, 150000, 175000, 200000,
    250000, 300000, 350000, 400000, 500000
]

TRAV_FORMS = {
    1: ["1 person", "solo", "one traveller", "1 adult"],
    2: ["2 people", "two people", "a couple", "2 travellers", "two adults", "2 pax"],
    3: ["3 people", "three people", "3 friends", "3 travellers"],
    4: ["4 people", "four people", "4 adults", "4 pax"],
    5: ["5 people", "five travellers", "5 pax"],
    6: ["6 people", "six people", "6 adults"],
}


def format_amount(inr: int) -> str:
    style = RNG.choice(["lakh", "k", "rs_comma", "inr_plain", "rupee_symbol", "lac"])
    if style in ("lakh", "lac") and inr % 5000 == 0 and inr >= 50000:
        val = inr / 100000
        val_str = f"{int(val)}" if val.is_integer() else f"{val:.2f}".rstrip("0").rstrip(".")
        unit = "lakh" if style == "lakh" else RNG.choice(["lac", "lak"])
        prefix = RNG.choice(["Rs ", "Rs. ", "INR ", "₹", ""])
        return f"{prefix}{val_str} {unit}"
    if style == "k" and inr % 1000 == 0:
        k_val = inr // 1000
        prefix = RNG.choice(["Rs ", "INR ", "₹", ""])
        return f"{prefix}{k_val}k"
    if style == "rs_comma":
        return f"Rs {inr:,}"
    if style == "inr_plain":
        return f"INR {inr}"
    return f"₹{inr:,}"


def make_example(family_name: str, template: str, split: str) -> dict:
    is_pp = "pp_" in family_name or "per_person" in family_name
    trav = RNG.choice([2, 3, 4, 5, 6] if is_pp else [1, 2, 2, 3, 4, 5, 6])
    raw_inr = RNG.choice([15000, 20000, 25000, 30000, 40000, 50000, 60000, 75000] if is_pp else AMOUNTS_INR)
    total_inr = raw_inr * trav if is_pp else raw_inr

    budget_type = "approximate" if ("approx" in family_name or RNG.random() < 0.4) else "maximum"
    type_kw = RNG.choice(APPROX_KWS if budget_type == "approximate" else MAX_KWS)
    max_kw = RNG.choice(MAX_KWS) if "max" in family_name or "plan" in family_name or "cap" in family_name else type_kw
    if "max" in family_name or "plan" in family_name or "cap" in family_name:
        budget_type = "maximum"
    if "approx" in family_name:
        budget_type = "approximate"

    flight_included = RNG.random() < 0.55
    flight_phrase = RNG.choice(FLIGHT_INCL if flight_included else FLIGHT_EXCL)
    flex_pct, flex_suffix = RNG.choice(FLEX_PHRASES)

    text = template.format(
        trav_phrase=RNG.choice(TRAV_FORMS[trav]),
        trav_num=trav,
        max_kw=max_kw,
        approx_kw=RNG.choice(APPROX_KWS),
        type_kw=type_kw,
        amt_str=format_amount(raw_inr),
        pp_amt_str=format_amount(raw_inr),
        flight_phrase=flight_phrase,
        flight_phrase_cap=flight_phrase.capitalize(),
        flex_suffix=flex_suffix,
        bword=RNG.choice(TYPO_BWORD),
    ).strip()

    label = {
        "budget": int(total_inr),
        "currency": "INR",
        "travellers": int(trav),
        "flight_included": bool(flight_included),
        "budget_type": budget_type,
        "flexibility_percent": float(flex_pct) if flex_pct % 1 else int(flex_pct),
    }

    return {
        "family": family_name,
        "split": split,
        "input": text,
        "output": label,
    }


ADVERSARIAL_CASES = [
    ("under 1 lakh", {"budget": 100000, "currency": "INR", "travellers": 1, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 0}),
    ("around 80k, flights included", {"budget": 80000, "currency": "INR", "travellers": 1, "flight_included": True, "budget_type": "approximate", "flexibility_percent": 0}),
    ("90k excluding flights", {"budget": 90000, "currency": "INR", "travellers": 1, "flight_included": False, "budget_type": "maximum", "flexibility_percent": 0}),
    ("two people, 1 lakh total, can stretch by 10%", {"budget": 100000, "currency": "INR", "travellers": 2, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 10}),
    ("50k per person for 2 people, flights included", {"budget": 100000, "currency": "INR", "travellers": 2, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 0}),
    ("couple trip, ₹1.5 lakh max, without flights", {"budget": 150000, "currency": "INR", "travellers": 2, "flight_included": False, "budget_type": "maximum", "flexibility_percent": 0}),
    ("aprox 1.2 lac for 3 adults incl. flights, flex 15%", {"budget": 120000, "currency": "INR", "travellers": 3, "flight_included": True, "budget_type": "approximate", "flexibility_percent": 15}),
    ("solo japan bduget under Rs 75,000 no flights", {"budget": 75000, "currency": "INR", "travellers": 1, "flight_included": False, "budget_type": "maximum", "flexibility_percent": 0}),
    ("4 friends, 25k each, excluding airfare", {"budget": 100000, "currency": "INR", "travellers": 4, "flight_included": False, "budget_type": "maximum", "flexibility_percent": 0}),
    ("Plan a 5-day Japan trip from Hyderabad for two people, within Rs 1 lakh.", {"budget": 100000, "currency": "INR", "travellers": 2, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 0}),
    ("roughly INR 2,40,000 for 4 pax with airfare, buffer 5%", {"budget": 240000, "currency": "INR", "travellers": 4, "flight_included": True, "budget_type": "approximate", "flexibility_percent": 5}),
    ("max 60k pp for two adults, minus flights, stretch by 12%", {"budget": 120000, "currency": "INR", "travellers": 2, "flight_included": False, "budget_type": "maximum", "flexibility_percent": 12}),
    ("capped at 1.25 lakh for a couple, flihgts included", {"budget": 125000, "currency": "INR", "travellers": 2, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 0}),
    ("about ₹85k, solo trip, excl. flights, can go up 10%", {"budget": 85000, "currency": "INR", "travellers": 1, "flight_included": False, "budget_type": "approximate", "flexibility_percent": 10}),
    ("3 travellers: Rs. 1.8 lakhs total, airfare included", {"budget": 180000, "currency": "INR", "travellers": 3, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 0}),
    ("within 45k a head for 2 people, flights included", {"budget": 90000, "currency": "INR", "travellers": 2, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 0}),
    ("no more than 2.5 lac, 5 travellers, excluding flights", {"budget": 250000, "currency": "INR", "travellers": 5, "flight_included": False, "budget_type": "maximum", "flexibility_percent": 0}),
    ("near Rs 95000 for 2 pax, with flights, plus 7% flex", {"budget": 95000, "currency": "INR", "travellers": 2, "flight_included": True, "budget_type": "approximate", "flexibility_percent": 7}),
    ("30k each for 3 people, roughly, flights excluded", {"budget": 90000, "currency": "INR", "travellers": 3, "flight_included": False, "budget_type": "approximate", "flexibility_percent": 0}),
    ("at most 1 lak for one traveller incl. flights", {"budget": 100000, "currency": "INR", "travellers": 1, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 0}),
    ("two people, budget around ₹1,10,000 excluding flights", {"budget": 110000, "currency": "INR", "travellers": 2, "flight_included": False, "budget_type": "approximate", "flexibility_percent": 0}),
    ("6 adults, INR 3 lakh capped, can stretch by 8%", {"budget": 300000, "currency": "INR", "travellers": 6, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 8}),
    ("budget 55k exclding flights, 1 adult, stretch up by 20%", {"budget": 55000, "currency": "INR", "travellers": 1, "flight_included": False, "budget_type": "maximum", "flexibility_percent": 20}),
    ("approx 40k per person for 3 friends with flights", {"budget": 120000, "currency": "INR", "travellers": 3, "flight_included": True, "budget_type": "approximate", "flexibility_percent": 0}),
    ("keeping it under ₹1.6 lakh for two, flights included", {"budget": 160000, "currency": "INR", "travellers": 2, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 0}),
    ("for 2 people: about 70k total without flights", {"budget": 70000, "currency": "INR", "travellers": 2, "flight_included": False, "budget_type": "approximate", "flexibility_percent": 0}),
    ("solo, up to Rs 1.05 lakh, flights incl, flexible up to 5%", {"budget": 105000, "currency": "INR", "travellers": 1, "flight_included": True, "budget_type": "maximum", "flexibility_percent": 5}),
    ("4 people spending around 35k pp including airfare", {"budget": 140000, "currency": "INR", "travellers": 4, "flight_included": True, "budget_type": "approximate", "flexibility_percent": 0}),
    ("couple holiday: less than Rs 2,00,000, no flights, extra 10%", {"budget": 200000, "currency": "INR", "travellers": 2, "flight_included": False, "budget_type": "maximum", "flexibility_percent": 10}),
    ("five people, roughly 2.5 lakhs total, excluding flights", {"budget": 250000, "currency": "INR", "travellers": 5, "flight_included": False, "budget_type": "approximate", "flexibility_percent": 0}),
]


def write_jsonl(path: Path, rows: list[dict]) -> None:
    with path.open("w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def main():
    train = [make_example(*RNG.choice(TRAIN_FAMILIES), "train") for _ in range(720)]
    val = [make_example(*RNG.choice(VAL_FAMILIES), "val") for _ in range(120)]
    test = [make_example(*RNG.choice(TEST_FAMILIES), "test") for _ in range(160)]
    adversarial = [
        {"family": "adversarial", "split": "adversarial", "input": text, "output": label}
        for text, label in ADVERSARIAL_CASES
    ]

    write_jsonl(OUT_DIR / "train.jsonl", train)
    write_jsonl(OUT_DIR / "val.jsonl", val)
    write_jsonl(OUT_DIR / "test.jsonl", test)
    write_jsonl(OUT_DIR / "adversarial.jsonl", adversarial)

    print(
        f"[OK] Generated dataset: train={len(train)}, val={len(val)}, "
        f"test={len(test)} (unseen families), adversarial={len(adversarial)} -> {OUT_DIR}"
    )


if __name__ == "__main__":
    main()
