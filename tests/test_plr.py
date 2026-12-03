"""Synthetic check: build a known PLR curve and check the extracted features."""
import numpy as np
from ml.plr import extract_features, detect_stimulus, clean_curve


def synth(fps=60, lat=0.25, amp=0.35, tau=0.25, on=1.0, off=2.0, T=4.0, d0=50.0, noise=0.2, seed=0):
    t = np.arange(0, T, 1 / fps)
    d = np.full_like(t, d0)
    c = (t >= on + lat) & (t < off)
    d[c] = d0 * (1 - amp * (1 - np.exp(-(t[c] - on - lat) / tau)))
    dmin = d0 * (1 - amp * (1 - np.exp(-(off - on - lat) / tau)))
    r = t >= off
    d[r] = d0 - (d0 - dmin) * np.exp(-(t[r] - off) / 0.6)
    d += np.random.default_rng(seed).normal(0, noise, len(t))
    bright = np.where((t >= on) & (t < off), 200, 40.0)
    return d, bright


def test_features():
    fps = 60
    d, b = synth(fps)
    on, off = detect_stimulus(b, fps)
    assert abs(on / fps - 1.0) < 0.02 and abs(off / fps - 2.0) < 0.02
    curve, q = clean_curve(d, np.ones(len(d), bool), fps)
    f = extract_features(curve, fps, on, off, q)
    print(f.to_dict())
    assert 150 < f.latency_ms < 350, f.latency_ms
    assert 30 < f.amplitude_pct < 38, f.amplitude_pct
    assert f.max_constr_vel_pct_s > 50 and f.max_dil_vel_pct_s > 10


if __name__ == "__main__":
    test_features(); print("ok")
