#!/usr/bin/env python3
"""Re-matte Memory Garden plant sprites from untouched originals.

Reads all 13 sprites from scripts/sprite-originals/*.webp and writes the
re-matted WebP outputs to public/plants/*.webp so re-running the script is
idempotent and never double-applies the alpha mask.

Requires Python 3 with Pillow and NumPy (offline asset-processing tool only;
not a runtime dependency of the web app).

Processing per sprite:
1. For young and mature sprites sliced from a multi-plant sheet, mask out
   the adjacent plant bleed-in past the zero-plant vertical valley and
   horizontally re-center the subject plant within the original frame size.
2. Softly attenuate the baked pale-yellow background wash outside dense
   foliage so the sprite does not double-stack with the canvas breathing halo.
3. Apply a superellipse feather alpha mask that reaches alpha 0 along all
   four frame borders and corners without visibly eating plant foliage.
"""

from __future__ import annotations

from pathlib import Path
from typing import Literal

import numpy as np
from PIL import Image, ImageFilter

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
ORIGINALS_DIR = SCRIPT_DIR / "sprite-originals"
OUTPUT_DIR = REPO_ROOT / "public" / "plants"

SpriteTier = Literal["sprout", "young", "mature", "flourishing"]

SUBJECT_LUMA_MAX = 215.0
CENTER_Y_RATIO = 0.54
SUPERELLIPSE_EXPONENT = 3.0
FEATHER_WIDTH = 0.22
FEATHER_POWER = 1.4
WEBP_QUALITY = 88
WEBP_METHOD = 6


def _parse_tier(filename: str) -> SpriteTier:
    stem = Path(filename).stem
    if stem == "sprout":
        return "sprout"
    tier = stem.rsplit("-", 1)[-1]
    if tier in ("young", "mature", "flourishing"):
        return tier  # type: ignore[return-value]
    raise ValueError(f"Unrecognized sprite filename: {filename}")


def _luma(arr: np.ndarray) -> np.ndarray:
    return 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]


def _subject_mask(arr: np.ndarray, lum: np.ndarray, alpha_min: float = 60.0) -> np.ndarray:
    return (arr[:, :, 3] > alpha_min) & (lum < SUBJECT_LUMA_MAX)


def _isolate_and_center_subject(arr: np.ndarray, tier: SpriteTier) -> np.ndarray:
    """Remove right-side neighbor bleed-in on young/mature sprites and center subject."""
    if tier not in ("young", "mature"):
        return arr

    _, w, _ = arr.shape
    lum = _luma(arr)
    col_plant = _subject_mask(arr, lum, alpha_min=80.0).sum(axis=0)

    mid_start, mid_end = int(w * 0.45), int(w * 0.80)
    valley_x = mid_start + int(np.argmin(col_plant[mid_start:mid_end]))
    if col_plant[valley_x] != 0:
        return arr

    arr = arr.copy()
    alpha = arr[:, :, 3]
    x_coords = np.arange(w, dtype=np.float32)
    right_fade = np.clip((valley_x - x_coords) / max(8.0, w * 0.04), 0.0, 1.0)
    alpha *= right_fade[None, :]

    if tier == "mature":
        left_fade = np.clip(x_coords / max(12.0, w * 0.06), 0.0, 1.0) ** 1.3
        alpha *= left_fade[None, :]

    _, xs = np.where(_subject_mask(arr, lum, alpha_min=60.0))
    if len(xs) == 0:
        return arr

    x_min, x_max = int(xs.min()), int(xs.max())
    subj_center_x = 0.5 * (x_min + x_max)
    shift = int(round((w - 1) / 2.0 - subj_center_x))
    shift = max(-x_min, min(w - 1 - x_max, shift))
    if shift == 0:
        return arr

    shifted = np.zeros_like(arr)
    if shift > 0:
        shifted[:, shift:, :] = arr[:, : w - shift, :]
    else:
        shifted[:, : w + shift, :] = arr[:, -shift:, :]
    return shifted


def _attenuate_baked_glow(arr: np.ndarray) -> np.ndarray:
    """Softly knock down pale-yellow baked glow wash outside dense foliage."""
    red, green, blue = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum = _luma(arr)

    lum_score = np.clip((lum - 224.0) / 20.0, 0.0, 1.0)
    rg_score = np.clip(1.0 - np.abs(red - green) / 18.0, 0.0, 1.0)
    b_score = np.clip((blue - 175.0) / 30.0, 0.0, 1.0)
    glow_prob = lum_score * rg_score * b_score

    body = _subject_mask(arr, lum, alpha_min=60.0).astype(np.float32)
    body_blur = (
        np.array(
            Image.fromarray((body * 255.0).astype(np.uint8)).filter(
                ImageFilter.GaussianBlur(radius=6)
            ),
            dtype=np.float32,
        )
        / 255.0
    )
    keep = 1.0 - glow_prob * np.clip(1.0 - body_blur * 1.4, 0.0, 1.0) * 0.85

    arr = arr.copy()
    arr[:, :, 3] *= keep
    return arr


def _apply_elliptical_feather(arr: np.ndarray) -> np.ndarray:
    """Apply superellipse alpha feather reaching 0 on all four frame edges and corners."""
    h, w, _ = arr.shape
    y, x = np.ogrid[:h, :w]
    cx = (w - 1) / 2.0
    cy = CENTER_Y_RATIO * (h - 1)

    dx_norm = np.abs(x - cx) / cx
    dy_norm = np.where(y <= cy, (cy - y) / cy, (y - cy) / ((h - 1) - cy))
    radius = (dx_norm**SUPERELLIPSE_EXPONENT + dy_norm**SUPERELLIPSE_EXPONENT) ** (
        1.0 / SUPERELLIPSE_EXPONENT
    )
    mask = np.clip((1.0 - radius) / FEATHER_WIDTH, 0.0, 1.0) ** FEATHER_POWER

    arr = arr.copy()
    arr[:, :, 3] = np.round(arr[:, :, 3] * mask)
    return arr


def rematte_sprite(image: Image.Image, filename: str) -> Image.Image:
    tier = _parse_tier(filename)
    arr = np.array(image.convert("RGBA"), dtype=np.float32)
    arr = _isolate_and_center_subject(arr, tier)
    arr = _attenuate_baked_glow(arr)
    arr = _apply_elliptical_feather(arr)
    return Image.fromarray(np.clip(arr, 0.0, 255.0).astype(np.uint8), "RGBA")


def main() -> None:
    originals = sorted(ORIGINALS_DIR.glob("*.webp"))
    if not originals:
        raise SystemExit(f"No original sprites found in {ORIGINALS_DIR}")

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    before_total = 0
    after_total = 0

    for src in originals:
        dst = OUTPUT_DIR / src.name
        before_bytes = src.stat().st_size
        before_total += before_bytes

        with Image.open(src) as img:
            rematted = rematte_sprite(img, src.name)
            rematted.save(dst, format="WEBP", quality=WEBP_QUALITY, method=WEBP_METHOD)

        after_bytes = dst.stat().st_size
        after_total += after_bytes
        print(f"{src.name:24s} {before_bytes:6d}B -> {after_bytes:6d}B")

    print(f"Re-matted {len(originals)} sprites: {before_total}B -> {after_total}B")


if __name__ == "__main__":
    main()
