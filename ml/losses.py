import torch
import torch.nn.functional as F


def dice_bce_loss(logits, target, w_bce=0.5):
    bce = F.binary_cross_entropy_with_logits(logits, target)
    p = torch.sigmoid(logits)
    inter = (p * target).sum((1, 2, 3))
    dice = 1 - (2 * inter + 1) / (p.sum((1, 2, 3)) + target.sum((1, 2, 3)) + 1)
    return w_bce * bce + (1 - w_bce) * dice.mean()


@torch.no_grad()
def seg_metrics(logits, target, thr=0.5):
    """Per-image Dice and IoU, averaged. Empty-vs-empty (e.g. blinks) counts as 1."""
    p = (torch.sigmoid(logits) > thr).float()
    inter = (p * target).sum((1, 2, 3))
    s = p.sum((1, 2, 3)) + target.sum((1, 2, 3))
    union = s - inter
    dice = torch.where(s > 0, 2 * inter / s.clamp(min=1e-6), torch.ones_like(s))
    iou = torch.where(union > 0, inter / union.clamp(min=1e-6), torch.ones_like(s))
    return dice.mean().item(), iou.mean().item()
