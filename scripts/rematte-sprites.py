#!/usr/bin/env python3
"""Reconstruct and re-matte Memory Garden plant sprites from untouched originals.

Reads all 13 sprites from scripts/sprite-originals/*.webp and writes the
reconstructed, cleanly matted WebP outputs to public/plants/*.webp so
re-running the script is idempotent.

Requires Python 3 with Pillow and NumPy (offline asset-processing tool only;
not a runtime dependency of the web app).

Why reconstruction is needed:
Each category (grass, herb, shrub, tree) originally came from a 3-plant
horizontal growth strip [young | mature | flourishing] that had been naively
sliced into equal thirds, bisecting the mature and flourishing plants across
adjacent files. This script aligns the boundary seams to reassemble each
3-plant strip, separates the three complete plants at their natural valleys,
softly removes outer baked wash haze so canvas drop-shadow contour glow hugs
the botanical silhouette, and tightly centers and grounds each sprite with a
transparent margin on all four edges.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
ORIGINALS_DIR = SCRIPT_DIR / "sprite-originals"
OUTPUT_DIR = REPO_ROOT / "public" / "plants"

CATEGORIES = ("grass", "herb", "shrub", "tree")
TIERS = ("young", "mature", "flourishing")

SUBJECT_LUMA_MAX = 215.0
MAX_SPRITE_SIDE = 512
WEBP_QUALITY = 88
WEBP_METHOD = 6


def _luma(arr: np.ndarray) -> np.ndarray:
    return 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]


def _saturation(arr: np.ndarray) -> np.ndarray:
    cmax = arr[:, :, :3].max(axis=2)
    cmin = arr[:, :, :3].min(axis=2)
    return cmax - cmin


def _subject_mask(arr: np.ndarray, lum: np.ndarray, alpha_min: float = 60.0) -> np.ndarray:
    return (arr[:, :, 3] > alpha_min) & (lum < SUBJECT_LUMA_MAX)


def _find_seam_transform(left_im: Image.Image, right_im: Image.Image) -> tuple[float, float]:
    """Find (scale, dy) mapping left_im's right edge onto right_im's left edge."""
    left_arr = np.array(left_im.convert("RGBA"), dtype=np.float32)
    right_arr = np.array(right_im.convert("RGBA"), dtype=np.float32)
    l_col = left_arr[:, -1, :]
    r_col = right_arr[:, 0, :]

    l_ys = np.where(l_col[:, 3] > 30.0)[0]
    r_ys = np.where(r_col[:, 3] > 30.0)[0]
    if len(l_ys) == 0 or len(r_ys) == 0:
        return 1.0, 0.0

    s_init = (r_ys[-1] - r_ys[0]) / max(1.0, float(l_ys[-1] - l_ys[0]))
    dy_init = float(r_ys[0]) - float(l_ys[0]) * s_init
    h_l, h_r = l_col.shape[0], r_col.shape[0]
    y_r = np.arange(h_r, dtype=np.float32)

    def eval_grid(scales: np.ndarray, dys: np.ndarray) -> tuple[float, float, float]:
        best_score = 1e18
        best_s = s_init
        best_dy = dy_init
        for s in scales:
            inv_s = 1.0 / s
            for dy in dys:
                y_l = (y_r - dy) * inv_s
                valid = (y_l >= 0.0) & (y_l < h_l - 1.0)
                if int(valid.sum()) < 40:
                    continue
                y0 = np.floor(y_l[valid]).astype(np.int32)
                frac = (y_l[valid] - y0)[:, None]
                l_samp = l_col[y0] * (1.0 - frac) + l_col[y0 + 1] * frac
                r_samp = r_col[valid]
                a_diff = np.abs(l_samp[:, 3] - r_samp[:, 3])
                rgb_diff = (
                    np.abs(l_samp[:, :3] - r_samp[:, :3]).mean(axis=1)
                    * (np.minimum(l_samp[:, 3], r_samp[:, 3]) / 255.0)
                )
                oob_pen = float(r_col[~valid, 3].mean()) if (~valid).any() else 0.0
                score = float((a_diff * 0.6 + rgb_diff).mean()) + oob_pen * 0.5
                if score < best_score:
                    best_score = score
                    best_s = float(s)
                    best_dy = float(dy)
        return best_score, best_s, best_dy

    _, s0, dy0 = eval_grid(
        np.linspace(s_init * 0.85, s_init * 1.15, 91),
        np.linspace(dy_init - 24.0, dy_init + 24.0, 81),
    )
    _, s_best, dy_best = eval_grid(
        np.linspace(s0 - 0.015, s0 + 0.015, 61),
        np.linspace(dy0 - 3.0, dy0 + 3.0, 61),
    )
    return s_best, dy_best


def _reconstruct_strip(category: str) -> Image.Image:
    """Reassemble the 3-plant horizontal growth strip for one category."""
    with (
        Image.open(ORIGINALS_DIR / f"{category}-young.webp") as y_raw,
        Image.open(ORIGINALS_DIR / f"{category}-mature.webp") as m_raw,
        Image.open(ORIGINALS_DIR / f"{category}-flourishing.webp") as f_raw,
    ):
        y_im = y_raw.convert("RGBA")
        m_im = m_raw.convert("RGBA")
        f_im = f_raw.convert("RGBA")

    s_ym, dy_ym = _find_seam_transform(y_im, m_im)
    s_mf, dy_mf = _find_seam_transform(m_im, f_im)

    s_yf = s_ym * s_mf
    dy_yf = dy_ym * s_mf + dy_mf

    y_scaled = y_im.resize(
        (max(1, round(y_im.width * s_yf)), max(1, round(y_im.height * s_yf))),
        Image.Resampling.LANCZOS,
    )
    m_scaled = m_im.resize(
        (max(1, round(m_im.width * s_mf)), max(1, round(m_im.height * s_mf))),
        Image.Resampling.LANCZOS,
    )

    y_top = round(dy_yf)
    m_top = round(dy_mf)
    f_top = 0
    y_min = min(y_top, m_top, f_top)
    y_max = max(y_top + y_scaled.height, m_top + m_scaled.height, f_top + f_im.height)

    strip = Image.new("RGBA", (y_scaled.width + m_scaled.width + f_im.width, y_max - y_min), (0, 0, 0, 0))
    strip.paste(y_scaled, (0, y_top - y_min))
    strip.paste(m_scaled, (y_scaled.width, m_top - y_min))
    strip.paste(f_im, (y_scaled.width + m_scaled.width, f_top - y_min))
    return strip


def _find_two_valleys(strip_arr: np.ndarray) -> tuple[int, int]:
    """Locate the two vertical gaps separating [young | mature | flourishing]."""
    _, w, _ = strip_arr.shape
    lum = _luma(strip_arr)
    col_density = _subject_mask(strip_arr, lum, alpha_min=60.0).sum(axis=0).astype(np.float32)

    # Valley 1 sits between young (left ~0..28%) and mature (~20..56%)
    v1_lo, v1_hi = int(w * 0.16), int(w * 0.30)
    # Valley 2 sits between mature and flourishing (~48..62%)
    v2_lo, v2_hi = int(w * 0.46), int(w * 0.62)

    # Pick the midpoint of the deepest minimum run in each valley band
    def valley_center(lo: int, hi: int) -> int:
        band = col_density[lo:hi]
        min_val = band.min()
        mins = np.where(band <= min_val + 2.0)[0]
        return lo + int(round(float(mins.mean())))

    return valley_center(v1_lo, v1_hi), valley_center(v2_lo, v2_hi)


def _attenuate_baked_wash(arr: np.ndarray, is_sprout: bool = False) -> np.ndarray:
    """Remove outer pale-yellow/gray baked glow wash so alpha hugs the real plant silhouette."""
    red, green, blue, alpha = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = _luma(arr)
    sat = _saturation(arr)

    if is_sprout:
        # Sprout original has a soft pale gray/cream haze around the sprout & soil mound
        is_haze = (lum > 185.0) & (sat < 42.0)
        haze_prob = np.clip((lum - 175.0) / 35.0, 0.0, 1.0) * np.clip((48.0 - sat) / 22.0, 0.0, 1.0)
        body = ((alpha > 60.0) & (~is_haze) & (lum < 210.0)).astype(np.float32)
    else:
        # Pale-cream/yellow baked watercolor wash surrounding the foliage on the sheet
        lum_score = np.clip((lum - 216.0) / 22.0, 0.0, 1.0)
        rg_score = np.clip(1.0 - np.abs(red - green) / 22.0, 0.0, 1.0)
        b_score = np.clip((blue - 155.0) / 40.0, 0.0, 1.0)
        haze_prob = lum_score * rg_score * b_score
        # Also catch semi-transparent dusty outer watercolor splatter pixels
        low_alpha_haze = np.clip((115.0 - alpha) / 70.0, 0.0, 1.0) * np.clip((lum - 190.0) / 35.0, 0.0, 1.0)
        haze_prob = np.maximum(haze_prob, low_alpha_haze)
        body = _subject_mask(arr, lum, alpha_min=65.0).astype(np.float32)

    body_blur = (
        np.array(
            Image.fromarray((body * 255.0).astype(np.uint8)).filter(
                ImageFilter.GaussianBlur(radius=4)
            ),
            dtype=np.float32,
        )
        / 255.0
    )

    # Outside the blurred dense foliage silhouette, aggressively fade baked wash haze & dust
    outside_body = np.clip(1.0 - body_blur * 1.65, 0.0, 1.0)
    keep = 1.0 - haze_prob * outside_body * 0.96
    # Suppress isolated faint outer puffs detached from plant foliage
    distant_dust = np.clip((0.12 - body_blur) / 0.12, 0.0, 1.0) * np.clip((150.0 - alpha) / 90.0, 0.0, 1.0)
    keep *= 1.0 - distant_dust * 0.92

    out = arr.copy()
    out[:, :, 3] = np.where(out[:, :, 3] * keep < 12.0, 0.0, out[:, :, 3] * keep)
    return out


def _crop_center_and_frame(arr: np.ndarray) -> Image.Image:
    """Tightly crop to visible plant, center horizontally, ground near bottom, keep 0-alpha rim."""
    h, w, _ = arr.shape
    alpha = arr[:, :, 3]
    lum = _luma(arr)

    # Use core subject pixels with row/col support >= 4 so stray dust specks don't skew bounds
    core = (alpha > 45.0) & (lum < 228.0)
    row_counts = core.sum(axis=1)
    col_counts = core.sum(axis=0)
    ys = np.where(row_counts >= 4)[0]
    xs = np.where(col_counts >= 4)[0]
    if len(xs) == 0 or len(ys) == 0:
        ys, xs = np.where(alpha > 15.0)
    if len(xs) == 0 or len(ys) == 0:
        return Image.fromarray(np.clip(arr, 0.0, 255.0).astype(np.uint8), "RGBA")

    y0, y1 = int(ys.min()), int(ys.max())
    x0, x1 = int(xs.min()), int(xs.max())

    # Include any soft fringe right around the core subject
    fringe_pad = max(6, round(max(x1 - x0, y1 - y0) * 0.025))
    cy0 = max(0, y0 - fringe_pad)
    cy1 = min(h - 1, y1 + fringe_pad)
    cx0 = max(0, x0 - fringe_pad)
    cx1 = min(w - 1, x1 + fringe_pad)
    cropped = arr[cy0 : cy1 + 1, cx0 : cx1 + 1].copy()

    # Softly feather only the outermost 4px of the crop so no border pixel can ever be non-zero
    ch, cw, _ = cropped.shape
    edge_px = 4.0
    yy = np.arange(ch, dtype=np.float32)[:, None]
    xx = np.arange(cw, dtype=np.float32)[None, :]
    border_fade = (
        np.clip(xx / edge_px, 0.0, 1.0)
        * np.clip((cw - 1 - xx) / edge_px, 0.0, 1.0)
        * np.clip(yy / edge_px, 0.0, 1.0)
        * np.clip((ch - 1 - yy) / edge_px, 0.0, 1.0)
    )
    cropped[:, :, 3] *= border_fade

    # Add symmetric horizontal padding and clean top/bottom transparent margin
    pad_x = max(8, round(cw * 0.05))
    pad_top = max(8, round(ch * 0.04))
    pad_bottom = max(6, round(ch * 0.025))

    framed = np.zeros((ch + pad_top + pad_bottom, cw + pad_x * 2, 4), dtype=np.float32)
    framed[pad_top : pad_top + ch, pad_x : pad_x + cw, :] = cropped

    img = Image.fromarray(np.clip(np.round(framed), 0.0, 255.0).astype(np.uint8), "RGBA")

    # Normalize max side to MAX_SPRITE_SIDE while keeping sharp detail
    max_side = max(img.width, img.height)
    if max_side > MAX_SPRITE_SIDE:
        scale = MAX_SPRITE_SIDE / max_side
        img = img.resize(
            (max(1, round(img.width * scale)), max(1, round(img.height * scale))),
            Image.Resampling.LANCZOS,
        )

    # Guarantee outermost 1px rim is strictly alpha = 0 after resampling
    final_arr = np.array(img, dtype=np.uint8)
    final_arr[0, :, 3] = 0
    final_arr[-1, :, 3] = 0
    final_arr[:, 0, 3] = 0
    final_arr[:, -1, 3] = 0
    return Image.fromarray(final_arr, "RGBA")


def build_all_sprites() -> dict[str, Image.Image]:
    results: dict[str, Image.Image] = {}

    # 1. Sprout (standalone sprite)
    with Image.open(ORIGINALS_DIR / "sprout.webp") as sprout_img:
        sprout_arr = np.array(sprout_img.convert("RGBA"), dtype=np.float32)
    sprout_arr = _attenuate_baked_wash(sprout_arr, is_sprout=True)
    results["sprout.webp"] = _crop_center_and_frame(sprout_arr)

    # 2. Reconstruct each 3-plant strip and extract complete young / mature / flourishing plants
    for category in CATEGORIES:
        strip = _reconstruct_strip(category)
        strip_arr = np.array(strip, dtype=np.float32)
        v1, v2 = _find_two_valleys(strip_arr)
        slices = {
            "young": strip_arr[:, :v1, :],
            "mature": strip_arr[:, v1:v2, :],
            "flourishing": strip_arr[:, v2:, :],
        }
        for tier in TIERS:
            cleaned = _attenuate_baked_wash(slices[tier], is_sprout=False)
            results[f"{category}-{tier}.webp"] = _crop_center_and_frame(cleaned)

    return results


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    sprites = build_all_sprites()
    total_bytes = 0
    for name in sorted(sprites):
        img = sprites[name]
        dst = OUTPUT_DIR / name
        img.save(dst, format="WEBP", quality=WEBP_QUALITY, method=WEBP_METHOD)
        size = dst.stat().st_size
        total_bytes += size
        print(f"{name:24s} {img.width:3d}x{img.height:3d}  {size:6d}B")
    print(f"Rebuilt {len(sprites)} full sprites ({total_bytes}B total)")


if __name__ == "__main__":
    main()
