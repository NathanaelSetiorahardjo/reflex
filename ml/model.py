"""Pupil segmentation models.

- `UNetSmall`: a compact U-Net written from scratch (our baseline).
- `build_pretrained`: U-Net with an ImageNet-pretrained encoder from
  segmentation_models_pytorch (Iakubovskii, MIT licence), for transfer learning.
Both take a 1-channel image (N,1,H,W) and return logits (N,1,H,W).
"""
import torch
import torch.nn as nn


def _block(cin, cout):
    return nn.Sequential(
        nn.Conv2d(cin, cout, 3, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True),
        nn.Conv2d(cout, cout, 3, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True),
    )


class UNetSmall(nn.Module):
    def __init__(self, base=16, depth=4):
        super().__init__()
        chs = [base * 2 ** i for i in range(depth + 1)]
        self.downs = nn.ModuleList()
        cin = 1
        for c in chs[:-1]:
            self.downs.append(_block(cin, c))
            cin = c
        self.pool = nn.MaxPool2d(2)
        self.bottleneck = _block(chs[-2], chs[-1])
        self.ups, self.dec = nn.ModuleList(), nn.ModuleList()
        for c_hi, c_lo in zip(chs[::-1][:-1], chs[::-1][1:]):
            self.ups.append(nn.ConvTranspose2d(c_hi, c_lo, 2, stride=2))
            self.dec.append(_block(c_lo * 2, c_lo))
        self.head = nn.Conv2d(chs[0], 1, 1)

    def forward(self, x):
        skips = []
        for d in self.downs:
            x = d(x)
            skips.append(x)
            x = self.pool(x)
        x = self.bottleneck(x)
        for up, dec, s in zip(self.ups, self.dec, skips[::-1]):
            x = dec(torch.cat([up(x), s], 1))
        return self.head(x)


def build_pretrained(encoder="resnet18", weights="imagenet"):
    import segmentation_models_pytorch as smp
    return smp.Unet(encoder_name=encoder, encoder_weights=weights, in_channels=1, classes=1)


def build_model(name: str):
    if name == "unet_small":
        return UNetSmall()
    if name.startswith("smp_"):
        # e.g. smp_resnet18, smp_mobilenet_v2; append ":none" to train the same net from scratch
        enc, _, w = name[4:].partition(":")
        return build_pretrained(enc, None if w == "none" else "imagenet")
    raise ValueError(f"unknown model {name}")
