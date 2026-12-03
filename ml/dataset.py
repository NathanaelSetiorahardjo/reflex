"""Datasets for pupil segmentation.

1. Zenodo 10.5281/zenodo.4488164 "Human and Mouse Eyes for Pupil Semantic
   Segmentation" (CC BY 4.0). Near-infrared grayscale images; pupil masks are
   PNGs whose red channel marks the pupil. We use the human subset by default.
2. Our own phone dataset (collected with consent): images in <root>/images,
   masks in <root>/masks with the same file stem (white = pupil).

Both yield (image[1,H,W] float 0..1, mask[1,H,W] float {0,1}).
"""
from pathlib import Path
import random

import cv2
import numpy as np
import pandas as pd
import torch
from torch.utils.data import Dataset

IMG_EXT = {".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff"}


def _index_by_stem(paths):
    return {p.stem: p for p in paths}


def find_zenodo_pairs(root, subset="H"):
    """Return [(image_path, mask_path)] for the Zenodo dataset.

    Masks live in a folder named 'png' under an annotation folder; images are
    every other image file with the same stem. If annotations.csv exists and
    has an 'exp' column, keep only rows whose exp == subset (H = human).
    """
    root = Path(root)
    files = [p for p in root.rglob("*") if p.suffix.lower() in IMG_EXT]
    masks = [p for p in files if p.parent.name == "png" and "annot" in str(p.parent.parent).lower()]
    images = [p for p in files if p not in set(masks)]
    if not masks:
        raise FileNotFoundError(f"no mask PNGs found under {root} (expected .../annotation/png/*.png)")
    img_by_stem = _index_by_stem(images)
    pairs = [(img_by_stem[m.stem], m) for m in masks if m.stem in img_by_stem]

    keep = None
    csvs = list(root.rglob("annotations.csv"))
    if csvs and subset:
        df = pd.read_csv(csvs[0])
        name_col = next((c for c in df.columns if c.lower() in ("filename", "file", "name", "image", "img")), df.columns[0])
        if "exp" in df.columns:
            keep = {Path(str(n)).stem for n, e in zip(df[name_col], df["exp"]) if str(e).strip().upper() == subset.upper()}
    if keep:
        pairs = [pq for pq in pairs if pq[0].stem in keep]
    elif subset:
        print(f"[dataset] could not filter subset '{subset}' from annotations.csv; using all {len(pairs)} pairs")
    print(f"[dataset] zenodo: {len(pairs)} image/mask pairs")
    return sorted(pairs)


def find_folder_pairs(root):
    root = Path(root)
    imgs = _index_by_stem(p for p in (root / "images").iterdir() if p.suffix.lower() in IMG_EXT)
    masks = _index_by_stem(p for p in (root / "masks").iterdir() if p.suffix.lower() in IMG_EXT)
    pairs = sorted((imgs[s], masks[s]) for s in imgs.keys() & masks.keys())
    print(f"[dataset] folder {root}: {len(pairs)} pairs")
    return pairs


def read_gray(path):
    img = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    if img is None:
        raise IOError(path)
    return img


def read_mask(path):
    m = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
    if m is None:
        raise IOError(path)
    if m.ndim == 3:
        m = m[..., 2]  # OpenCV is BGR: index 2 = red channel
    return (m > 127).astype(np.uint8)


def rgb_to_pupil_gray(bgr):
    """Phone RGB frame -> single channel used by the model.

    The red channel gives the best pupil/iris contrast for dark irises under
    white light (melanin absorbs less red), so we use it instead of plain luma.
    """
    return bgr[..., 2] if bgr.ndim == 3 else bgr


class PupilSegDataset(Dataset):
    def __init__(self, pairs, size=192, augment=False, phone_style=False):
        self.pairs, self.size, self.augment, self.phone_style = pairs, size, augment, phone_style

    def __len__(self):
        return len(self.pairs)

    def _aug(self, img, mask):
        h, w = img.shape
        # random scale/rotate/shift
        ang = random.uniform(-20, 20)
        sc = random.uniform(0.8, 1.25)
        M = cv2.getRotationMatrix2D((w / 2, h / 2), ang, sc)
        M[:, 2] += [random.uniform(-0.1, 0.1) * w, random.uniform(-0.1, 0.1) * h]
        img = cv2.warpAffine(img, M, (w, h), borderMode=cv2.BORDER_REFLECT)
        mask = cv2.warpAffine(mask, M, (w, h), flags=cv2.INTER_NEAREST, borderMode=cv2.BORDER_REFLECT)
        if random.random() < 0.5:
            img, mask = img[:, ::-1], mask[:, ::-1]
        img = img.astype(np.float32)
        # brightness / contrast / gamma
        img = img * random.uniform(0.6, 1.4) + random.uniform(-30, 30)
        img = 255 * (np.clip(img, 0, 255) / 255) ** random.uniform(0.7, 1.5)
        if random.random() < 0.3:
            k = random.choice([3, 5])
            img = cv2.GaussianBlur(img, (k, k), 0)
        if self.phone_style and random.random() < 0.5:
            # crude NIR->visible simulation: compress pupil/iris contrast and add a specular highlight
            img = 0.6 * img + 0.4 * img.mean()
            cx, cy = random.randint(0, w - 1), random.randint(0, h - 1)
            cv2.circle(img, (cx, cy), random.randint(2, max(3, w // 30)), 255, -1)
        img = img + np.random.normal(0, random.uniform(0, 8), img.shape)
        return np.clip(img, 0, 255).astype(np.uint8), np.ascontiguousarray(mask)

    def __getitem__(self, i):
        ip, mp = self.pairs[i]
        img, mask = read_gray(ip), read_mask(mp)
        if mask.shape != img.shape:
            mask = cv2.resize(mask, img.shape[::-1], interpolation=cv2.INTER_NEAREST)
        img = cv2.resize(img, (self.size, self.size), interpolation=cv2.INTER_AREA)
        mask = cv2.resize(mask, (self.size, self.size), interpolation=cv2.INTER_NEAREST)
        if self.augment:
            img, mask = self._aug(img, mask)
        x = torch.from_numpy(np.ascontiguousarray(img)).float().div(255).unsqueeze(0)
        y = torch.from_numpy(np.ascontiguousarray(mask)).float().unsqueeze(0)
        return x, y


def split_pairs(pairs, val=0.15, test=0.15, seed=42, group_fn=None):
    """Split into train/val/test. If group_fn is given (e.g. subject id), split by group
    so the same person never appears in both train and test."""
    rng = random.Random(seed)
    if group_fn is None:
        idx = list(range(len(pairs)))
        rng.shuffle(idx)
        n_te, n_va = int(len(idx) * test), int(len(idx) * val)
        te, va, tr = idx[:n_te], idx[n_te:n_te + n_va], idx[n_te + n_va:]
        return [pairs[i] for i in tr], [pairs[i] for i in va], [pairs[i] for i in te]
    groups = sorted({group_fn(p) for p in pairs})
    rng.shuffle(groups)
    n_te, n_va = max(1, int(len(groups) * test)), max(1, int(len(groups) * val))
    gte, gva = set(groups[:n_te]), set(groups[n_te:n_te + n_va])
    tr = [p for p in pairs if group_fn(p) not in gte | gva]
    va = [p for p in pairs if group_fn(p) in gva]
    te = [p for p in pairs if group_fn(p) in gte]
    return tr, va, te
