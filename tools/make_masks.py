"""Turn labels from tools/label.html into training images + masks.

  python tools/make_masks.py data/phone_frames labels_*.json --out data/phone

Each labeled pupil (>=5 edge clicks) becomes a filled ellipse (cv2.fitEllipse).
We crop a square around the pupil (random size 4-7x the pupil diameter, random
offset) so the training crops look like what the app sees inside its guide circle.
Frames marked 'none' (blink / no pupil visible) are kept as empty-mask negatives.
"""
import argparse, json, random
from pathlib import Path

import cv2
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("frames"); ap.add_argument("labels", nargs="+"); ap.add_argument("--out", required=True)
ap.add_argument("--crops", type=int, default=2, help="random crops per labeled frame")
a = ap.parse_args()
random.seed(0)
labels = {}
for f in a.labels:
    labels.update(json.load(open(f)))
out = Path(a.out); (out / "images").mkdir(parents=True, exist_ok=True); (out / "masks").mkdir(parents=True, exist_ok=True)
n_pos = n_neg = 0
for name, lab in labels.items():
    img = cv2.imread(str(Path(a.frames) / name))
    if img is None or lab.get("status") == "skip":
        continue
    h, w = img.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    if lab.get("status") == "none":
        cx, cy, d = w / 2, h / 2, min(h, w) / 8
    else:
        pts = np.array(lab["points"], np.float32)
        if len(pts) < 5:
            continue
        ell = cv2.fitEllipse(pts)
        cv2.ellipse(mask, ell, 255, -1)
        (cx, cy), (ma, mb), _ = ell; d = max(ma, mb)
    for k in range(a.crops):
        side = int(np.clip(d * random.uniform(4, 7), 48, min(h, w)))
        ox, oy = random.uniform(-.15, .15) * side, random.uniform(-.15, .15) * side
        x0 = int(np.clip(cx + ox - side / 2, 0, w - side)); y0 = int(np.clip(cy + oy - side / 2, 0, h - side))
        stem = f"{Path(name).stem}_c{k}"
        # save the red channel: same single-channel input the app feeds the model (ml.dataset.rgb_to_pupil_gray)
        cv2.imwrite(str(out / "images" / f"{stem}.png"), img[y0:y0 + side, x0:x0 + side, 2])
        cv2.imwrite(str(out / "masks" / f"{stem}.png"), mask[y0:y0 + side, x0:x0 + side])
    if lab.get("status") == "none": n_neg += 1
    else: n_pos += 1
print(f"{n_pos} pupil frames + {n_neg} no-pupil frames -> {out} ({a.crops} crops each)")
