"""API tests: /api/health and /api/analyze with a synthetic eye video.

Run from the repo root:  python -m pytest -q
"""
import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend.main import app
from test_plr import synth

FPS = 30
SIZE = 360  # frame is SIZE x SIZE; the pipeline crops the centre 60%


def make_eye_video(path, flash=True, fps=FPS, seed=0):
    """Grey face, dark iris ring, black pupil. Pupil diameter follows synth();
    the whole frame gets brighter while the light is on (if flash=True)."""
    d, bright = synth(fps=fps, d0=60.0, noise=0.1, seed=seed)
    w = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), fps, (SIZE, SIZE))
    assert w.isOpened(), "OpenCV could not open a video writer"
    c = SIZE // 2
    for diam, b in zip(d, bright):
        lit = flash and b > 100
        skin, iris = (190, 120) if lit else (120, 70)
        f = np.full((SIZE, SIZE, 3), skin, np.uint8)
        cv2.circle(f, (c, c), 100, (iris,) * 3, -1, lineType=cv2.LINE_AA)
        cv2.circle(f, (c, c), int(round(diam / 2)), (5, 5, 5), -1, lineType=cv2.LINE_AA)
        w.write(f)
    w.release()
    return path


@pytest.fixture(scope="module")
def client():
    return TestClient(app)


def post_video(client, path, name="eye.avi"):
    with open(path, "rb") as fh:
        return client.post("/api/analyze", files={"video": (name, fh, "video/x-msvideo")})


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["model"]["name"]
    assert body["device"] in ("cpu", "cuda")


def test_analyze_synthetic_plr(client, tmp_path):
    r = post_video(client, make_eye_video(tmp_path / "eye.avi"))
    assert r.status_code == 200, r.text
    res = r.json()
    assert "error" not in res, res
    assert abs(res["stimulus_onset_s"] - 1.0) < 0.1
    assert abs(res["stimulus_offset_s"] - 2.0) < 0.1
    f = res["features"]
    assert f["quality"] > 0.8
    assert 100 < f["latency_ms"] < 450, f
    assert 25 < f["amplitude_pct"] < 45, f
    assert f["max_constr_vel_pct_s"] > 30, f
    assert len(res["curve"]["t"]) == len(res["curve"]["diameter_rel"]) == res["n_frames"]
    assert res["model"]["name"]
    assert isinstance(res["warnings"], list)


def test_empty_upload_is_unreadable(client):
    r = client.post("/api/analyze", files={"video": ("eye.webm", b"", "video/webm")})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "unreadable"


def test_garbage_upload_is_unreadable(client):
    junk = np.random.default_rng(0).integers(0, 256, 5000, dtype=np.uint8).tobytes()
    r = client.post("/api/analyze", files={"video": ("eye.webm", junk, "video/webm")})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "unreadable"


def test_no_flash(client, tmp_path):
    r = post_video(client, make_eye_video(tmp_path / "dark.avi", flash=False))
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "no_flash"
