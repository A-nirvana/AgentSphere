# AgentSphere Model Lab

Python workspace for the fine-tuned **budget-extraction SLM** (`budget_agent`).

## Exact Output Schema (6 fields)
```json
{
  "budget": 100000,
  "currency": "INR",
  "travellers": 2,
  "flight_included": true,
  "budget_type": "maximum",
  "flexibility_percent": 0
}
```
> Per-person budgets are multiplied by `travellers` into total trip INR (`DECISIONS.md` #9).

## Quickstart (Local, No GPU Needed)
```bash
python model-lab/generate_dataset.py
python model-lab/evaluate.py --mode baseline
```
This creates:
- `model-lab/data/train.jsonl` (720 rows, 8 template families)
- `model-lab/data/val.jsonl` (120 rows, 3 template families)
- `model-lab/data/test.jsonl` (160 rows, 4 **unseen** template families)
- `model-lab/data/adversarial.jsonl` (30 hand-crafted adversarial cases)
- `model-lab/data/eval_results.json`
- `caller-site/data/model-metrics.json` (read by dashboard)
- `docs/model-evaluation.md` (updated summary table)

## Fine-Tuning on Free Colab / Kaggle GPU
1. Open `model-lab/finetune_unsloth.ipynb` in Google Colab (T4 GPU) or Kaggle.
2. Upload the 4 `.jsonl` files from `model-lab/data/`.
3. Press **Run All**.
4. Download `colab_eval_results.json` and run:
   ```bash
   python model-lab/evaluate.py --mode baseline --merge colab_eval_results.json
   ```
