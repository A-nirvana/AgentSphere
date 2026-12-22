"""
Evaluation harness for AgentSphere INR budget extraction.
Measures:
  - exact-match accuracy
  - per-field accuracy (all 6 fields)
  - JSON validity rate
  - average latency (ms)
  - estimated cost per 1,000 calls (USD)

Supports:
  --mode baseline   Runs deterministic reference parser offline and exports JSON + Markdown
  --merge <file>    Merges GPU Colab eval_results.json (base SLM / fine-tuned SLM / LLM) into metrics
"""

import argparse
import json
import time
from pathlib import Path
from baseline_parser import parse_budget

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(__file__).resolve().parent / "data"
REQUIRED_FIELDS = ["budget", "currency", "travellers", "flight_included", "budget_type", "flexibility_percent"]


def load_jsonl(path: Path) -> list[dict]:
    rows = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                rows.append(json.loads(line))
    return rows


def score_predictions(examples: list[dict], raw_outputs: list[str], latencies_ms: list[float]) -> dict:
    n = len(examples)
    valid_json = 0
    exact_match = 0
    field_hits = {k: 0 for k in REQUIRED_FIELDS}

    for ex, raw, in zip(examples, raw_outputs):
        target = ex["output"]
        try:
            pred = json.loads(raw) if isinstance(raw, str) else raw
            if not isinstance(pred, dict) or set(pred.keys()) != set(REQUIRED_FIELDS):
                continue
            valid_json += 1
        except Exception:
            continue

        all_ok = True
        for k in REQUIRED_FIELDS:
            if pred.get(k) == target.get(k):
                field_hits[k] += 1
            else:
                all_ok = False
        if all_ok:
            exact_match += 1

    return {
        "n": n,
        "json_validity": round(valid_json / n, 4) if n else 0.0,
        "exact_match": round(exact_match / n, 4) if n else 0.0,
        "per_field": {k: round(field_hits[k] / n, 4) if n else 0.0 for k in REQUIRED_FIELDS},
        "avg_latency_ms": round(sum(latencies_ms) / n, 3) if n else 0.0,
    }


def eval_deterministic(examples: list[dict]) -> dict:
    outputs = []
    latencies = []
    for ex in examples:
        t0 = time.perf_counter()
        pred = parse_budget(ex["input"])
        latencies.append((time.perf_counter() - t0) * 1000.0)
        outputs.append(json.dumps(pred))
    return score_predictions(examples, outputs, latencies)


def export_artifacts(metrics: dict):
    (DATA_DIR / "eval_results.json").write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")

    caller_data = ROOT / "caller-site" / "data"
    caller_data.mkdir(parents=True, exist_ok=True)
    (caller_data / "model-metrics.json").write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")

    # Render docs/model-evaluation.md table
    rows_md = []
    for m in metrics["models"]:
        em = "Pending Colab" if m["exact_match"] is None else f"{m['exact_match']*100:.1f}%"
        jv = "—" if m["json_validity"] is None else f"{m['json_validity']*100:.1f}%"
        adv = "—" if m["adversarial_exact_match"] is None else f"{m['adversarial_exact_match']*100:.1f}%"
        lat = "—" if m["avg_latency_ms"] is None else f"{m['avg_latency_ms']} ms"
        cost = "—" if m["cost_per_1k_calls_usd"] is None else f"${m['cost_per_1k_calls_usd']}"
        rows_md.append(f"| {m['name']} | {em} | {jv} | {adv} | {lat} | {cost} | {m.get('notes','')} |")

    baseline = metrics["models"][0]
    pf_rows = "\n".join(
        f"| `{k}` | {baseline['per_field_test'].get(k, 0)*100:.1f}% | {baseline['per_field_adversarial'].get(k, 0)*100:.1f}% |"
        for k in REQUIRED_FIELDS
    )

    md = f"""# Budget Extraction Model Evaluation

Task: parse Indian travel-budget sentences into **exact 6-field JSON**:
`budget` (number, INR total), `currency` (`"INR"`), `travellers` (int), `flight_included` (bool), `budget_type` (`"maximum"` | `"approximate"`), `flexibility_percent` (number).

> Per-person budgets (e.g., `"50k per person for 2 people"`) are converted to **total trip budget** (`100000`, `travellers: 2`) so downstream arithmetic stays exact (see `DECISIONS.md` #9).

## Dataset Split (Template-Family Holdout)
- {metrics['split_summary']}
- All labels are produced programmatically by `model-lab/generate_dataset.py` (exact labels).
- Zero template-family overlap between `train`, `val`, and `test`.
- `adversarial.jsonl` holds **30 hand-crafted adversarial cases** (typos, `₹`/INR/lac, per-person, mixed word order).

## Summary Results Table
| Model | Exact Match (Test) | JSON Validity | Adversarial (30) | Avg Latency | Cost / 1k calls | Notes |
|---|---|---|---|---|---|---|
{chr(10).join(rows_md)}

## Deterministic Baseline — Per-Field Accuracy
| Field | Test (160) | Adversarial (30) |
|---|---|---|
{pf_rows}

## Fine-Tuning Checklist Applied (`model-lab/finetune_unsloth.ipynb`)
- Model: `Qwen/Qwen2.5-1.5B-Instruct` (non-thinking instruct model; runs on free Colab T4 GPU).
- Assistant turn formatted as **JSON ONLY** (no reasoning/chain-of-thought text).
- Prints one fully formatted training example and **asserts** JSON-only target before training.
- Uses `train_on_responses_only` so loss is computed solely on assistant JSON tokens.
- Computes token lengths and **asserts** `max_seq_length` causes zero truncation.
- Sets `lora_alpha = r` (`16 = 16`, never below rank).
- Trains for whole epochs (`num_train_epochs = 3`).
- Evaluates fine-tuned vs. untouched base model on identical held-out sets with greedy decoding (`do_sample=False`).

## How to Run GPU Fine-Tuning
See `HUMAN_TODO.md` #6 and `model-lab/README.md`.
"""
    (ROOT / "docs" / "model-evaluation.md").write_text(md, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", default="baseline", choices=["baseline"])
    parser.add_argument("--merge", default=None, help="Optional JSON file from Colab run to merge into model-metrics.json")
    args = parser.parse_args()

    train = load_jsonl(DATA_DIR / "train.jsonl")
    val = load_jsonl(DATA_DIR / "val.jsonl")
    test = load_jsonl(DATA_DIR / "test.jsonl")
    adv = load_jsonl(DATA_DIR / "adversarial.jsonl")

    base_test = eval_deterministic(test)
    base_adv = eval_deterministic(adv)

    models = [
        {
            "id": "deterministic-baseline",
            "name": "Deterministic Parser (Baseline)",
            "exact_match": base_test["exact_match"],
            "json_validity": base_test["json_validity"],
            "adversarial_exact_match": base_adv["exact_match"],
            "avg_latency_ms": base_test["avg_latency_ms"],
            "cost_per_1k_calls_usd": 0.0,
            "per_field_test": base_test["per_field"],
            "per_field_adversarial": base_adv["per_field"],
            "notes": "Measured locally (Python regex/rule parser)"
        },
        {
            "id": "base-slm",
            "name": "Base SLM (Qwen2.5-1.5B-Instruct)",
            "exact_match": None,
            "json_validity": None,
            "adversarial_exact_match": None,
            "avg_latency_ms": None,
            "cost_per_1k_calls_usd": 0.009,
            "notes": "Run model-lab/finetune_unsloth.ipynb on Colab GPU"
        },
        {
            "id": "finetuned-slm",
            "name": "Fine-Tuned SLM (Unsloth LoRA, alpha=r)",
            "exact_match": None,
            "json_validity": None,
            "adversarial_exact_match": None,
            "avg_latency_ms": None,
            "cost_per_1k_calls_usd": 0.008,
            "notes": "Run model-lab/finetune_unsloth.ipynb on Colab GPU"
        },
        {
            "id": "llm-reference",
            "name": "LLM Reference (GPT-4o-mini)",
            "exact_match": None,
            "json_validity": None,
            "adversarial_exact_match": None,
            "avg_latency_ms": None,
            "cost_per_1k_calls_usd": 0.041,
            "notes": "Optional live eval with API key (HUMAN_TODO #7)"
        }
    ]

    if args.merge:
        merge_data = json.loads(Path(args.merge).read_text(encoding="utf-8"))
        by_id = {m["id"]: m for m in merge_data.get("models", [])}
        models = [by_id.get(m["id"], m) for m in models]

    metrics = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "split_summary": f"train={len(train)} (8 families), val={len(val)} (3 families), test={len(test)} (4 unseen families), adversarial={len(adv)}",
        "models": models
    }
    export_artifacts(metrics)
    print(
        f"[OK] Baseline test exact_match={base_test['exact_match']*100:.1f}%, "
        f"json_validity={base_test['json_validity']*100:.1f}%, "
        f"adversarial_exact_match={base_adv['exact_match']*100:.1f}%, "
        f"avg_latency={base_test['avg_latency_ms']} ms"
    )
    print("[OK] Exported model-lab/data/eval_results.json, caller-site/data/model-metrics.json, docs/model-evaluation.md")


if __name__ == "__main__":
    main()
