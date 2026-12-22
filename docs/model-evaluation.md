# Budget Extraction Model Evaluation

Task: parse Indian travel-budget sentences into **exact 6-field JSON**:
`budget` (number, INR total), `currency` (`"INR"`), `travellers` (int), `flight_included` (bool), `budget_type` (`"maximum"` | `"approximate"`), `flexibility_percent` (number).

> Per-person budgets (e.g., `"50k per person for 2 people"`) are converted to **total trip budget** (`100000`, `travellers: 2`) so downstream arithmetic stays exact (see `DECISIONS.md` #9).

## Dataset Split (Template-Family Holdout)
- train=720 (8 families), val=120 (3 families), test=160 (4 unseen families), adversarial=30
- All labels are produced programmatically by `model-lab/generate_dataset.py` (exact labels).
- Zero template-family overlap between `train`, `val`, and `test`.
- `adversarial.jsonl` holds **30 hand-crafted adversarial cases** (typos, `₹`/INR/lac, per-person, mixed word order).

## Summary Results Table
| Model | Exact Match (Test) | JSON Validity | Adversarial (30) | Avg Latency | Cost / 1k calls | Notes |
|---|---|---|---|---|---|---|
| Deterministic Parser (Baseline) | 100.0% | 100.0% | 100.0% | 0.046 ms | $0.0 | Measured locally (Python regex/rule parser) |
| Base SLM (Qwen2.5-1.5B-Instruct) | Pending Colab | — | — | — | $0.009 | Run model-lab/finetune_unsloth.ipynb on Colab GPU |
| Fine-Tuned SLM (Unsloth LoRA, alpha=r) | Pending Colab | — | — | — | $0.008 | Run model-lab/finetune_unsloth.ipynb on Colab GPU |
| LLM Reference (GPT-4o-mini) | Pending Colab | — | — | — | $0.041 | Optional live eval with API key (HUMAN_TODO #7) |

## Deterministic Baseline — Per-Field Accuracy
| Field | Test (160) | Adversarial (30) |
|---|---|---|
| `budget` | 100.0% | 100.0% |
| `currency` | 100.0% | 100.0% |
| `travellers` | 100.0% | 100.0% |
| `flight_included` | 100.0% | 100.0% |
| `budget_type` | 100.0% | 100.0% |
| `flexibility_percent` | 100.0% | 100.0% |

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
