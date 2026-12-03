"""Train a pupil segmentation model.

Examples
  # baseline U-Net from scratch on the Zenodo (infrared) data
  python -m ml.train --zenodo data/zenodo --model unet_small --out runs/unet_small
  # same data, ImageNet-pretrained ResNet18 encoder
  python -m ml.train --zenodo data/zenodo --model smp_resnet18 --out runs/smp_r18
  # fine-tune a trained model on our phone data
  python -m ml.train --phone data/phone --model smp_resnet18 --init runs/smp_r18/best.pt \
      --epochs 15 --lr 1e-4 --out runs/smp_r18_phone
"""
import argparse
import json
import time
from pathlib import Path

import torch
from torch.utils.data import DataLoader, ConcatDataset

from .dataset import PupilSegDataset, find_zenodo_pairs, find_folder_pairs, split_pairs
from .losses import dice_bce_loss, seg_metrics
from .model import build_model


def evaluate(model, loader, device):
    model.eval()
    tot_d = tot_i = n = 0
    with torch.no_grad():
        for x, y in loader:
            x, y = x.to(device), y.to(device)
            d, i = seg_metrics(model(x), y)
            tot_d += d * len(x); tot_i += i * len(x); n += len(x)
    return tot_d / max(n, 1), tot_i / max(n, 1)


def phone_group(pair):
    # phone files are named <subjectId>_<video>_<frame>.png -> split by subject
    return pair[0].stem.split("_")[0]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--zenodo", help="root of extracted Zenodo dataset")
    ap.add_argument("--phone", help="root of our phone dataset (images/, masks/)")
    ap.add_argument("--model", default="unet_small")
    ap.add_argument("--init", help="checkpoint to start from (fine-tuning)")
    ap.add_argument("--size", type=int, default=192)
    ap.add_argument("--epochs", type=int, default=25)
    ap.add_argument("--bs", type=int, default=16)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--no-aug", action="store_true")
    ap.add_argument("--phone-style-aug", action="store_true", help="simulate visible-light look on NIR images")
    ap.add_argument("--limit", type=int, default=0, help="use only N pairs (quick tests)")
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)

    torch.manual_seed(0)
    device = "cuda" if torch.cuda.is_available() else ("mps" if torch.backends.mps.is_available() else "cpu")
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)

    splits = {"train": [], "val": [], "test": []}
    if a.zenodo:
        p = find_zenodo_pairs(a.zenodo)
        if a.limit: p = p[:a.limit]
        for k, v in zip(splits, split_pairs(p)): splits[k] += v
    if a.phone:
        p = find_folder_pairs(a.phone)
        if a.limit: p = p[:a.limit]
        for k, v in zip(splits, split_pairs(p, group_fn=phone_group)): splits[k] += v
    assert splits["train"], "no training data: pass --zenodo and/or --phone"
    json.dump({k: [[str(i), str(m)] for i, m in v] for k, v in splits.items()}, open(out / "splits.json", "w"))

    aug = not a.no_aug
    dl = lambda pairs, train: DataLoader(
        PupilSegDataset(pairs, a.size, augment=train and aug, phone_style=train and a.phone_style_aug),
        batch_size=a.bs, shuffle=train, num_workers=a.workers, drop_last=train and len(pairs) > a.bs)
    tr, va = dl(splits["train"], True), dl(splits["val"] or splits["train"], False)

    model = build_model(a.model).to(device)
    if a.init:
        model.load_state_dict(torch.load(a.init, map_location=device)["model"])
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=a.lr, total_steps=a.epochs * max(len(tr), 1))
    n_params = sum(p.numel() for p in model.parameters())
    print(f"device={device} model={a.model} params={n_params/1e6:.2f}M train={len(splits['train'])} val={len(splits['val'])} test={len(splits['test'])}")

    hist, best = [], -1
    for ep in range(1, a.epochs + 1):
        model.train(); t0 = time.time(); tl = 0
        for x, y in tr:
            x, y = x.to(device), y.to(device)
            loss = dice_bce_loss(model(x), y)
            opt.zero_grad(); loss.backward(); opt.step(); sched.step()
            tl += loss.item() * len(x)
        tl /= len(tr.dataset)
        vd, vi = evaluate(model, va, device)
        hist.append({"epoch": ep, "train_loss": tl, "val_dice": vd, "val_iou": vi, "sec": time.time() - t0})
        print(f"ep {ep:3d} loss {tl:.4f} val_dice {vd:.4f} val_iou {vi:.4f} ({time.time()-t0:.0f}s)", flush=True)
        if vd > best:
            best = vd
            torch.save({"model": model.state_dict(), "arch": a.model, "size": a.size}, out / "best.pt")
        json.dump(hist, open(out / "history.json", "w"), indent=1)

    model.load_state_dict(torch.load(out / "best.pt", map_location=device)["model"])
    res = {"model": a.model, "params_M": n_params / 1e6, "best_val_dice": best}
    if splits["test"]:
        td, ti = evaluate(model, dl(splits["test"], False), device)
        res.update(test_dice=td, test_iou=ti)
    json.dump(res, open(out / "results.json", "w"), indent=1)
    print(res)


if __name__ == "__main__":
    main()
