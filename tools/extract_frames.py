"""Pick frames to label from the collected phone videos.

For each video we detect the flashlight from frame brightness and sample frames
before, during and after the flash, so the labels cover big (dark) and small
(constricted) pupils.

  python tools/extract_frames.py videos/ data/phone_frames --per-video 5
Output names: S01_L_1_f0042.png (volunteer_eye_attempt_frame).
"""
import argparse
from pathlib import Path

import cv2
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("videos"); ap.add_argument("out")
ap.add_argument("--per-video", type=int, default=5)
ap.add_argument("--max-side", type=int, default=720)
a = ap.parse_args()
out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
vids = sorted(p for p in Path(a.videos).rglob("*") if p.suffix.lower() in {".mp4", ".mov", ".m4v", ".webm", ".avi", ".3gp"})
total = 0
for v in vids:
    cap = cv2.VideoCapture(str(v)); frames = []
    while True:
        ok, f = cap.read()
        if not ok: break
        s = a.max_side / max(f.shape[:2])
        if s < 1: f = cv2.resize(f, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        frames.append(f)
    cap.release()
    if len(frames) < 10:
        print("skip (unreadable/short):", v.name); continue
    b = np.array([f.mean() for f in frames]); lo, hi = np.percentile(b, 10), np.percentile(b, 90)
    on = np.where(b > (lo + hi) / 2)[0] if hi - lo > 8 else []
    n = len(frames)
    if len(on):
        s, e = on[0], on[-1]
        # before, early constriction, max constriction, recovery, late
        picks = [max(0, s - 10), min(n - 1, s + 6), e - 1, min(n - 1, e + 15), min(n - 1, e + 45)]
    else:
        picks = list(np.linspace(0, n - 1, a.per_video + 2)[1:-1].astype(int))
    picks = sorted(set(int(p) for p in picks))[:a.per_video]
    for p in picks:
        cv2.imwrite(str(out / f"{v.stem}_f{p:04d}.png"), frames[p]); total += 1
    print(f"{v.name}: {n} frames, flash {'found' if len(on) else 'NOT found'}, saved {len(picks)}")
print(f"saved {total} frames to {out}")
