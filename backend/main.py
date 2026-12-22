"""REFLEX backend API.

  uvicorn backend.main:app --reload --port 8000      (run from the reflex/ folder)
  open http://localhost:8000

Endpoints
  GET  /api/health    -> which model is loaded
  POST /api/analyze   -> multipart form, field "video": an eye video (~4-8 s, flash in the middle)
                         returns the pupil curve and PLR features, or {"error": {code, message}}
The web app in ../app is served at /.

Model: set REFLEX_MODEL=path/to/best.pt (a checkpoint from ml/train.py).
If no checkpoint is found, the classical (non-DL) pupil detector is used so the app still works.
"""
import os
import tempfile
import time
from pathlib import Path

import torch
from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from ml.classical import ClassicalPupil
from ml.model import build_model
from ml.plr import analyze_video

ROOT = Path(__file__).resolve().parent.parent
MAX_BYTES = 50 * 1024 * 1024
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"


def load_model():
    path = Path(os.environ.get("REFLEX_MODEL", ROOT / "models" / "best.pt"))
    if path.exists():
        ck = torch.load(path, map_location=DEVICE)
        m = build_model(ck["arch"]); m.load_state_dict(ck["model"]); m.eval().to(DEVICE)
        return m, {"name": ck["arch"], "kind": "deep-learning", "file": path.name, "size": ck.get("size", 192)}
    return ClassicalPupil(), {"name": "classical-threshold", "kind": "placeholder (no trained model found)", "file": None, "size": 192}


MODEL, MODEL_INFO = load_model()
torch.set_num_threads(max(1, os.cpu_count() or 1))

app = FastAPI(title="REFLEX API", version="0.1")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def no_stale_app_files(request, call_next):
    """Make browsers re-check the web app files on every load, so edits show up after a normal refresh."""
    response = await call_next(request)
    if not request.url.path.startswith("/api"):
        response.headers["Cache-Control"] = "no-cache"
    return response


def err(code, message, status=422):
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


@app.get("/api/health")
def health():
    return {"ok": True, "model": MODEL_INFO, "device": DEVICE}


@app.post("/api/analyze")
async def analyze(video: UploadFile = File(...)):
    data = await video.read()
    if len(data) > MAX_BYTES:
        return err("too_large", "Video is too big. Record about 5 seconds.", 413)
    if len(data) < 1000:
        return err("unreadable", "The video is empty. Please record again.")
    suffix = Path(video.filename or "v.webm").suffix or ".webm"
    t0 = time.time()
    # delete=False + close before reading: on Windows an open NamedTemporaryFile is locked,
    # so OpenCV could not open it and every upload came back "unreadable".
    f = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
    try:
        f.write(data); f.close()
        try:
            res = analyze_video(MODEL, f.name, size=MODEL_INFO["size"], device=DEVICE)
        except ValueError:
            return err("unreadable", "Could not read the video, or it is shorter than 1 second. Please record again.")
    finally:
        f.close()
        try:
            os.unlink(f.name)
        except OSError:
            pass
    feats = res["features"]
    warnings = []
    if res["stimulus_onset_s"] is None:
        return err("no_flash", "No light flash found in the video. Make sure the flashlight turns on while recording.")
    if feats["quality"] is not None and feats["quality"] < 0.5:
        return err("no_pupil", "The pupil could not be tracked. Hold the phone steady, keep the eye inside the circle, and avoid blinking.")
    if feats["quality"] is not None and feats["quality"] < 0.8:
        warnings.append("Some frames were unusable (blink or blur). The result may be less reliable.")
    if res["fps"] < 24:
        warnings.append(f"Low frame rate ({res['fps']:.0f} fps). Latency is less precise.")
    if feats["amplitude_pct"] is not None and feats["amplitude_pct"] < 5:
        warnings.append("The pupil barely changed size. Check that the light shone into the eye.")
    res.update(model=MODEL_INFO, warnings=warnings, processing_s=round(time.time() - t0, 2))
    return res


app.mount("/", StaticFiles(directory=ROOT / "app", html=True), name="app")
