"""Pupillary light reflex (PLR) extraction from an eye video.

Pipeline: frames -> pupil mask per frame (segmentation model) -> pupil diameter
-> clean curve (drop blinks/outliers, interpolate, smooth) -> light stimulus
timing from frame brightness -> PLR features.

Recording protocol used by the app (rear camera + torch, ~4 s):
  0.0-1.0 s  torch off (dark-adapted baseline)
  1.0-2.0 s  torch on  (constriction)
  2.0-4.0 s  torch off (re-dilation)
The stimulus times are detected from brightness, so the protocol does not need
exact timing, and a sustained flash (no offset) still gives constriction features.

Diameters are in pixels, so all size/velocity features are relative to the
pre-stimulus diameter D0 (scale-invariant: distance to the camera cancels out).
"""
from dataclasses import dataclass, asdict

import cv2
import numpy as np
import torch
from scipy.signal import savgol_filter

from .dataset import rgb_to_pupil_gray


# ---------------------------------------------------------------- segmentation
def center_crop(gray, frac=0.6):
    h, w = gray.shape
    s = int(min(h, w) * frac)
    y0, x0 = (h - s) // 2, (w - s) // 2
    return gray[y0:y0 + s, x0:x0 + s]


@torch.no_grad()
def segment_frames(model, frames_bgr, size=192, crop_frac=0.6, device="cpu", batch=32):
    """Return per-frame (diameter_px, valid, brightness). Diameter is the
    equivalent-circle diameter of the largest pupil blob, in crop pixels scaled to `size`."""
    model.eval().to(device)
    diam, valid, bright = [], [], []
    for i in range(0, len(frames_bgr), batch):
        chunk = frames_bgr[i:i + batch]
        xs = []
        for f in chunk:
            bright.append(float(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY).mean()))
            g = center_crop(rgb_to_pupil_gray(f), crop_frac)
            xs.append(cv2.resize(g, (size, size), interpolation=cv2.INTER_AREA))
        x = torch.from_numpy(np.stack(xs)).float().div(255).unsqueeze(1).to(device)
        probs = torch.sigmoid(model(x)).cpu().numpy()[:, 0]
        for p in probs:
            d, ok = mask_diameter(p > 0.5, p)
            diam.append(d); valid.append(ok)
    return np.array(diam), np.array(valid), np.array(bright)


def mask_diameter(mask, prob=None, min_area=20):
    m = mask.astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    if n <= 1:
        return np.nan, False
    k = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    area = stats[k, cv2.CC_STAT_AREA]
    if area < min_area:
        return np.nan, False
    blob = (lab == k).astype(np.uint8)
    # reject blobs that are far from round (eyelid occlusion, glare)
    cnts, _ = cv2.findContours(blob, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    per = cv2.arcLength(cnts[0], True)
    circ = 4 * np.pi * area / (per ** 2 + 1e-6)
    conf = float(prob[blob > 0].mean()) if prob is not None else 1.0
    return float(2 * np.sqrt(area / np.pi)), bool(circ > 0.6 and conf > 0.6)


# ---------------------------------------------------------------- signal cleaning
def clean_curve(d, valid, fps, max_jump=0.15):
    d = d.astype(float).copy()
    d[~valid] = np.nan
    med = np.nanmedian(d) if np.isfinite(d).any() else np.nan
    # drop single-frame jumps > max_jump * median (blink edges, glare)
    for i in range(1, len(d)):
        if np.isfinite(d[i]) and np.isfinite(d[i - 1]) and abs(d[i] - d[i - 1]) > max_jump * med:
            d[i] = np.nan
    ok = np.isfinite(d)
    quality = float(ok.mean()) if len(d) else 0.0
    if ok.sum() < 5:
        return d, quality
    idx = np.arange(len(d))
    d = np.interp(idx, idx[ok], d[ok])
    win = max(5, int(round(fps * 0.1)) | 1)  # ~100 ms, odd
    if len(d) > win:
        d = savgol_filter(d, win, 2)
    return d, quality


def detect_stimulus(brightness, fps):
    """Return (onset_idx, offset_idx|None) of the light stimulus from mean frame brightness."""
    b = np.asarray(brightness, float)
    lo, hi = np.percentile(b, 10), np.percentile(b, 90)
    if hi - lo < 8:  # no clear flash
        return None, None
    on = b > (lo + hi) / 2
    onset = int(np.argmax(on)) if on.any() else None
    if onset is None:
        return None, None
    after = np.where(~on[onset:])[0]
    offset = onset + int(after[0]) if len(after) else None
    return onset, offset


# ---------------------------------------------------------------- features
@dataclass
class PLRFeatures:
    d0_px: float                 # pre-stimulus diameter (pixels, for reference only)
    latency_ms: float            # stimulus onset -> constriction onset
    amplitude_pct: float         # (D0 - Dmin) / D0 * 100
    max_constr_vel_pct_s: float  # peak constriction speed, % of D0 per second
    avg_constr_vel_pct_s: float  # (D0 - Dmin) / (t_min - t_onset)
    max_dil_vel_pct_s: float     # peak re-dilation speed after stimulus offset (nan if no offset)
    t75_recovery_ms: float       # time after Dmin to recover 75% of the constriction (nan if not reached)
    quality: float               # fraction of usable frames (0-1)

    def to_dict(self):
        return {k: (None if not np.isfinite(v) else round(float(v), 3)) for k, v in asdict(self).items()}


def extract_features(d, fps, onset, offset=None, quality=1.0):
    nan = float("nan")
    if onset is None or onset < 3 or not np.isfinite(d).all():
        return PLRFeatures(nan, nan, nan, nan, nan, nan, nan, quality)
    dt = 1.0 / fps
    pre = d[max(0, onset - int(fps)):onset]
    d0 = float(np.median(pre))
    rel = d / d0 * 100.0                      # % of baseline diameter
    vel = np.gradient(rel, dt)                # %/s
    end = offset if offset is not None else len(d)
    seg = slice(onset, max(onset + 2, end))
    i_min = onset + int(np.argmin(rel[seg]))
    amp = 100.0 - rel[i_min]
    # constriction onset: first crossing below D0 - thr, thr = max(3*pre-stimulus noise, 5% of amplitude),
    # with linear interpolation between frames for sub-frame precision
    pre_rel = rel[max(0, onset - int(fps)):onset]
    thr = max(3 * float(np.std(pre_rel)), 0.05 * amp, 0.5)
    level = 100.0 - thr
    below = np.where(rel[onset:i_min + 1] < level)[0]
    if len(below):
        k = onset + int(below[0])
        if k > onset and rel[k - 1] != rel[k]:
            frac = (rel[k - 1] - level) / (rel[k - 1] - rel[k])
            t_on = (k - 1 + frac) * dt
        else:
            t_on = k * dt
    else:
        t_on = onset * dt
    i_on = int(round(t_on / dt))
    latency = (t_on - onset * dt) * 1000
    mcv = float(-vel[onset:i_min + 1].min()) if i_min > onset else nan
    acv = amp / (i_min * dt - t_on) if i_min * dt > t_on else nan
    mdv = t75 = nan
    if offset is not None and offset < len(d) - 2:
        mdv = float(vel[offset:].max())
        target = rel[i_min] + 0.75 * amp
        rec = np.where(rel[i_min:] >= target)[0]
        t75 = rec[0] * dt * 1000 if len(rec) else nan
    return PLRFeatures(d0, latency, amp, mcv, acv, mdv, t75, quality)


def analyze_video(model, path, size=192, device="cpu", crop_frac=0.6, max_seconds=8):
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if not (5 <= fps <= 1000):
        fps = 30.0
    frames = []
    while len(frames) < int(fps * max_seconds):
        ok, f = cap.read()
        if not ok:
            break
        if max(f.shape[:2]) > 720:  # downscale big phone frames for speed
            s = 720 / max(f.shape[:2]); f = cv2.resize(f, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        frames.append(f)
    cap.release()
    if len(frames) < fps:
        raise ValueError("video too short or unreadable")
    d, valid, bright = segment_frames(model, frames, size, crop_frac, device)
    curve, q = clean_curve(d, valid, fps)
    onset, offset = detect_stimulus(bright, fps)
    feats = extract_features(curve, fps, onset, offset, q)
    t = np.arange(len(curve)) / fps
    return {
        "fps": fps, "n_frames": len(frames), "stimulus_onset_s": None if onset is None else onset / fps,
        "stimulus_offset_s": None if offset is None else offset / fps,
        "features": feats.to_dict(),
        "curve": {"t": t.round(4).tolist(), "diameter_rel": (curve / np.nanmedian(curve[:max(onset or 1, 1)]) * 100).round(2).tolist() if np.isfinite(curve).all() else []},
    }
