"""Export a trained checkpoint to ONNX (for a future native/on-device app)."""
import argparse
import torch
from .model import build_model

ap = argparse.ArgumentParser(); ap.add_argument("ckpt"); ap.add_argument("out")
a = ap.parse_args()
ck = torch.load(a.ckpt, map_location="cpu")
m = build_model(ck["arch"]); m.load_state_dict(ck["model"]); m.eval()
x = torch.zeros(1, 1, ck["size"], ck["size"])
torch.onnx.export(m, x, a.out, input_names=["image"], output_names=["logits"],
                  dynamic_axes={"image": {0: "n"}, "logits": {0: "n"}}, opset_version=17)
print("wrote", a.out)
