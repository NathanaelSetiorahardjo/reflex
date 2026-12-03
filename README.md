# REFLEX: smartphone concussion screening (Deep Learning final project, COMP6826001)

REFLEX measures the **pupillary light reflex (PLR)** from a short phone video and a
**reaction-time game**, and compares them with the athlete's own healthy baseline.
It is a screening aid, **not a diagnostic device**.

## Layout
| Path | What |
|---|---|
| `ml/model.py` | U-Net from scratch (`unet_small`) and pretrained-encoder U-Net (`smp_<encoder>`) |
| `ml/dataset.py` | Zenodo NIR pupil dataset loader, our phone dataset loader, augmentation |
| `ml/train.py` | training / fine-tuning with Dice+BCE, reports Dice and IoU |
| `ml/plr.py` | video -> pupil diameter curve -> PLR features (latency, amplitude, velocities, T75) |
| `ml/export.py` | ONNX export (for a future native app) |
| `ml/classical.py` | non-DL pupil detector: placeholder model and report baseline |
| `backend/main.py` | FastAPI backend, also serves the web app |
| `app/` | the phone web app (installable as a PWA) |
| `notebooks/train_pupil_seg.ipynb` | Colab/Kaggle notebook running all experiments + report figures |
| `tests/test_plr.py` | synthetic check of the PLR feature extraction |
| `tests/test_api.py` | API tests with a synthetic eye video (`python -m pytest -q`) |
| `Dockerfile` | container for deployment (Hugging Face Spaces) |

## Run the app locally
```bash
pip install -r requirements.txt
uvicorn backend.main:app --port 8000        # from this folder
# open http://localhost:8000  (phone on the same Wi-Fi: http://<laptop-ip>:8000, camera needs HTTPS though)
```
- Put the trained checkpoint at `models/best.pt` (or set `REFLEX_MODEL=path/to/best.pt`).
  Without it the backend uses `ml/classical.py`, a non-deep-learning pupil detector, as a placeholder.
- Opening `app/index.html` directly (no server) runs an offline demo with a simulated pupil curve.

## App structure (for design changes)
| File | Edit it to change |
|---|---|
| `app/css/theme.css` | **colors, fonts, radius, spacing** (all design tokens) |
| `app/css/app.css` | layout and components (uses only theme variables) |
| `app/index.html` | screens and text |
| `app/js/config.js` | API URL, recording/flash timing, game rules, reference values |
| `app/js/game.js` · `camera.js` · `scoring.js` · `api.js` | reflex game · camera + flash · CLEAR/MONITOR/REMOVE rules · backend calls |
| `app/js/app.js` | navigation and the assessment flow |

## API
- `GET /api/health` → loaded model
- `POST /api/analyze` (multipart field `video`) → `{fps, stimulus_onset_s, stimulus_offset_s, features{latency_ms, amplitude_pct, max_constr_vel_pct_s, avg_constr_vel_pct_s, max_dil_vel_pct_s, t75_recovery_ms, quality}, curve{t, diameter_rel}, warnings[], model}`
  or `{"error":{"code","message"}}` with codes `too_large`, `unreadable`, `no_flash`, `no_pupil`.

## Train
```bash
python -m ml.train --zenodo data/zenodo --model smp_resnet18 --lr 3e-4 --out runs/r18
python -m tests.test_plr
```

## Deploy (Hugging Face Spaces, free CPU)
The `Dockerfile` builds the backend and web app with CPU-only PyTorch and serves them on port 7860.
Spaces gives an HTTPS URL, which the phone camera needs.

1. On huggingface.co: **New Space** → SDK **Docker** → template **Blank** → hardware **CPU basic (free)**.
2. Push this repo to the Space. The Space's `README.md` must start with this header (Spaces reads it):
   ```yaml
   ---
   title: REFLEX
   emoji: 👁️
   colorFrom: indigo
   colorTo: blue
   sdk: docker
   app_port: 7860
   pinned: false
   ---
   ```
   ```bash
   git remote add space https://huggingface.co/spaces/<hf-username>/reflex
   git push space main        # log in with an HF access token (write) as the password
   ```
3. To use the trained model, add `models/best.pt` to the Space (files over 10 MB need Git LFS:
   `git lfs install && git lfs track "*.pt"`), or upload it in the Space's **Files** tab.
   Without it the Space runs the classical placeholder detector.
4. The build takes a few minutes. Then open `https://<hf-username>-reflex.hf.space` on the phone.

Local check with Docker: `docker build -t reflex . && docker run -p 7860:7860 reflex` → http://localhost:7860

## Data and credits
- Pupil dataset: *Human and Mouse Eyes for Pupil Semantic Segmentation*, Zenodo, doi:10.5281/zenodo.4488164, CC BY 4.0.
- `segmentation_models_pytorch` (P. Iakubovskii, MIT licence) for pretrained encoders.
- Optional tools for collecting/labeling own phone data (not used, lecturer approved public data only): `tools/`, `docs/`.
