# HUMAN_TODO.md

Items requiring a human account, credentials, GPU, video capture, or external deployment. Ordered by urgency.

---

## P0 — Required Before DevPost Submission (Deadline: Jan 11, 2027, 8:00 AM PST)

### 1. Push repository to a public GitHub repo
- Open-source code is required by DevPost rules.
- Steps:
  1. Create a new public repo on GitHub (e.g., `agentsphere`).
  2. Run: `git remote add origin https://github.com/<you>/agentsphere.git`
  3. Merge `agent/auto-build` into `main` if desired, then `git push -u origin main agent/auto-build`.
  4. Verify `.env` is NOT committed (only `.env.example`).

### 2. Deploy the 4 static sites to public HTTPS hosts (genuine distinct origins)
- DevPost requires a **publicly accessible** Open Agentic Website.
- Recommended: deploy each folder as a separate free static site (Netlify, Cloudflare Pages, or Vercel) so CORS headers in `_headers` work automatically:
  - `caller-site/` → e.g. `https://agentsphere-app.netlify.app`
    *(Note: make sure `runtime/`, `consent/`, and `frontend-panels/` are served alongside it — run `npm run stage:dist` or copy them into the deploy bundle as documented in `README.md`.)*
  - `peer-sites/travel/` → e.g. `https://agentsphere-travel.netlify.app`
  - `peer-sites/hotel/` → e.g. `https://agentsphere-hotel.netlify.app`
  - `peer-sites/local-guide/` → e.g. `https://agentsphere-guide.netlify.app`
- Update `caller-site/links.json` with the three deployed peer HTTPS URLs and redeploy `caller-site/`.
- Verify CORS headers in browser DevTools (or `curl -I https://<peer>/agent-manifest.json` shows `access-control-allow-origin: *`).

### 3. Record & upload demo video (< 2 minutes, public YouTube)
- Follow `docs/demo-script.md` shot-by-shot (total runtime ~1:45).
- Upload to YouTube as Public (or Unlisted if rules permit; Public is safest per rules).

### 4. Capture final screenshots
- Follow `docs/screenshots.md` (landing page, consent modal, cross-origin trace graph, model router table, malicious-peer block, final itinerary + budget breakdown, model evaluation table).

### 5. Submit on DevPost
- Go to `https://cognizant-agenticweb.devpost.com/`.
- Paste copy from `docs/devpost-draft.md`, attach screenshots, public GitHub URL, public website URL, and YouTube demo URL.
- Confirm every item in `docs/SUBMISSION.md` is ticked.

---

## P1 — Strongly Recommended for Judging Impact

### 6. [DONE] Run GPU Fine-Tuning on Colab/Kaggle
- Completed on Kaggle GPU and merged via `python model-lab/evaluate.py --mode baseline --merge colab_eval_results.json`.
- Real results now live in `caller-site/data/model-metrics.json` and `docs/model-evaluation.md`:
  - Base `Qwen/Qwen2.5-1.5B-Instruct`: **0.0%** exact match, **0.0%** strict JSON validity, **0.0%** adversarial, **953.8 ms** avg latency
  - Fine-Tuned SLM (Unsloth QLoRA `r=16, alpha=16`, 3 epochs, JSON-only): **90.6%** exact match, **100.0%** strict JSON validity, **70.0%** adversarial, **784.1 ms** avg latency

### 7. Optional: Add Live API Key to test Live BYOK Mode
- Obtain a free/credit API key from **Mozilla Otari** (`https://otari.ai`), OpenRouter, or OpenAI.
- Never commit it. Test locally via the UI's **Live BYOK** toggle (or copy `.env.example` → `.env` for local LLM evaluation in `model-lab`).
- Verify CORS works from your public origin to your chosen router endpoint.

---

## P2 — Nice-to-Have / Double-Check
- Confirm eligibility against DevPost `/rules` (country of residence, age of majority, team registration).
- Add a custom domain if desired.
- Replace mock travel datasets in `peer-sites/*/data/*.json` with live read-only public feeds (only if CORS-enabled and no secrets required).
