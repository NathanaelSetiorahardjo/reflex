"""Classical (non-deep-learning) pupil segmenter.

Used (1) as a placeholder so the backend works before the trained U-Net is ready,
and (2) as a non-DL baseline to compare against in the report.

Idea: the pupil is the darkest round blob near the image centre. Threshold the
darkest pixels, clean up with morphology, keep the roundest dark blob closest to
the centre. Same interface as the PyTorch models: (N,1,H,W) in 0..1 -> logits.
"""
import cv2
import numpy as np
import torch
import torch.nn as nn


class ClassicalPupil(nn.Module):
    def __init__(self, dark_percentile=4.0):
        super().__init__()
        self.p = dark_percentile

    def forward(self, x):
        out = []
        for img in (x[:, 0].cpu().numpy() * 255).astype(np.uint8):
            out.append(self._one(img))
        m = torch.from_numpy(np.stack(out)).float().unsqueeze(1)
        return (m * 2 - 1) * 10  # {0,1} -> logits {-10,+10}

    def _one(self, g):
        h, w = g.shape
        g = cv2.GaussianBlur(g, (5, 5), 0)
        # Threshold halfway between the darkest pixels (pupil) and the typical level (iris/skin).
        # A fixed "p-th percentile + 8" broke when the constricted pupil covered < p% of the
        # crop (threshold landed in the iris), and its edge shifted when the flash brightened the iris.
        dark = np.percentile(g, 0.5)
        thr = min(dark + 0.5 * (np.median(g) - dark), np.percentile(g, 30))
        m = (g <= thr).astype(np.uint8)
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_OPEN, k), cv2.MORPH_CLOSE, k)
        n, lab, stats, cent = cv2.connectedComponentsWithStats(m, 8)
        best, best_score = 0, -1e9
        for i in range(1, n):
            a = stats[i, cv2.CC_STAT_AREA]
            if a < 15 or a > 0.25 * h * w:
                continue
            bw, bh = stats[i, cv2.CC_STAT_WIDTH], stats[i, cv2.CC_STAT_HEIGHT]
            fill = a / (bw * bh)                      # ~0.785 for a disc
            aspect = min(bw, bh) / max(bw, bh)
            dist = np.hypot(cent[i][0] - w / 2, cent[i][1] - h / 2) / (0.5 * np.hypot(w, h))
            score = 2 * aspect + 2 * (1 - abs(fill - 0.785)) - 2 * dist
            if score > best_score:
                best, best_score = i, score
        out = np.zeros_like(m, dtype=np.float32)
        if best:
            blob = (lab == best).astype(np.uint8)
            cnts, _ = cv2.findContours(blob, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
            hull = cv2.convexHull(cnts[0])            # fill the bite a corneal reflection makes
            cv2.drawContours(out, [hull], -1, 1.0, -1)
        return out
