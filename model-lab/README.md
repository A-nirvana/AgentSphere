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

## Fine-Tuning on Free Kaggle / Colab GPU
### Kaggle
1. Import `model-lab/finetune_unsloth.ipynb`.
2. Right sidebar → **Session options** → **Accelerator** → **`GPU T4 x2`** (or `GPU P100`).
3. Right sidebar → **+ Add Input** → **Upload** → **New Dataset** → upload all 4 `.jsonl` files from `model-lab/data/` (`train.jsonl`, `val.jsonl`, `test.jsonl`, `adversarial.jsonl`).
   The notebook automatically finds them under `/kaggle/input/`.
4. Click **Save Version → Save & Run All** (or run cells interactively).
5. Download `colab_eval_results.json` from the **Output** tab.

### Google Colab
1. Open `model-lab/finetune_unsloth.ipynb` and select **Runtime → Change runtime type → T4 GPU**.
2. Upload the 4 `.jsonl` files from `model-lab/data/` to the Files pane (`/content/`).
3. Press **Run All** and download `colab_eval_results.json`.

### Merge Results Into AgentSphere
```bash
python model-lab/evaluate.py --mode baseline --merge colab_eval_results.json
```
