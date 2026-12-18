import unittest
from pathlib import Path

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
PLANTS_DIR = REPO_ROOT / "public" / "plants"

EXPECTED_SPRITES = [
    "grass-flourishing.webp",
    "grass-mature.webp",
    "grass-young.webp",
    "herb-flourishing.webp",
    "herb-mature.webp",
    "herb-young.webp",
    "shrub-flourishing.webp",
    "shrub-mature.webp",
    "shrub-young.webp",
    "sprout.webp",
    "tree-flourishing.webp",
    "tree-mature.webp",
    "tree-young.webp",
]


class PlantSpriteAssetIntegrityTest(unittest.TestCase):
    def test_all_13_sprites_are_full_unclipped_centered_and_grounded(self) -> None:
        actual = sorted(p.name for p in PLANTS_DIR.glob("*.webp"))
        self.assertEqual(actual, EXPECTED_SPRITES)

        for name in EXPECTED_SPRITES:
            with self.subTest(sprite=name):
                with Image.open(PLANTS_DIR / name) as im:
                    arr = np.array(im.convert("RGBA"), dtype=np.float32)

                h, w, _ = arr.shape
                alpha = arr[:, :, 3]
                lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

                # 1. All four outer borders are fully transparent (no boxy frame edge)
                self.assertEqual(float(alpha[0, :].max()), 0.0, f"{name} top edge non-transparent")
                self.assertEqual(float(alpha[-1, :].max()), 0.0, f"{name} bottom edge non-transparent")
                self.assertEqual(float(alpha[:, 0].max()), 0.0, f"{name} left edge non-transparent")
                self.assertEqual(float(alpha[:, -1].max()), 0.0, f"{name} right edge non-transparent")

                # 2. Subject foliage mask has tapered left & right edges (no vertical guillotine slice)
                subj = (alpha > 60.0) & (lum < 225.0)
                col_counts = subj.sum(axis=0)
                row_counts = subj.sum(axis=1)
                nz_x = np.where(col_counts >= 4)[0]
                nz_y = np.where(row_counts >= 4)[0]
                self.assertGreater(len(nz_x), 20, f"{name} missing visible plant subject")

                x0, x1 = int(nz_x[0]), int(nz_x[-1])
                y0, y1 = int(nz_y[0]), int(nz_y[-1])
                subj_w = x1 - x0 + 1
                subj_h = y1 - y0 + 1
                edge_band = max(3, subj_w // 15)
                peak_col = float(col_counts.max())

                left_ratio = float(col_counts[x0 : x0 + edge_band].mean()) / peak_col
                right_ratio = float(col_counts[x1 - edge_band + 1 : x1 + 1].mean()) / peak_col
                self.assertLessEqual(
                    left_ratio,
                    0.26,
                    f"{name} appears vertically clipped on left edge (ratio={left_ratio:.2f})",
                )
                self.assertLessEqual(
                    right_ratio,
                    0.26,
                    f"{name} appears vertically clipped on right edge (ratio={right_ratio:.2f})",
                )

                # 3. Subject fills most of the sprite height (no excessive empty headroom) and sits near ground
                self.assertGreaterEqual(
                    subj_h / h,
                    0.72,
                    f"{name} has excessive vertical empty padding ({subj_h}/{h})",
                )
                bottom_gap = (h - 1 - y1) / h
                self.assertLessEqual(
                    bottom_gap,
                    0.12,
                    f"{name} floats above bottom anchor (bottom_gap={bottom_gap:.2f})",
                )

                # 4. Horizontally balanced around sprite center
                subj_center_x = 0.5 * (x0 + x1)
                center_offset = abs(subj_center_x - (w - 1) / 2.0) / w
                self.assertLessEqual(
                    center_offset,
                    0.10,
                    f"{name} is off-center horizontally (offset={center_offset:.2f})",
                )

    def test_tree_flourishing_has_expansive_canopy_and_slimmer_trunk(self) -> None:
        with Image.open(PLANTS_DIR / "tree-flourishing.webp") as im:
            arr = np.array(im.convert("RGBA"), dtype=np.float32)

        alpha = arr[:, :, 3]
        lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
        subj = (alpha > 60.0) & (lum < 225.0)
        ys, xs = np.where(subj)
        y0, y1 = int(ys.min()), int(ys.max())
        x0, x1 = int(xs.min()), int(xs.max())
        subj_h = y1 - y0 + 1
        subj_w = x1 - x0 + 1

        # Canopy band (25%-55% height) should be expansive hero; trunk waist (72%-86% height) much slimmer
        canopy_rows = subj[y0 + int(subj_h * 0.25) : y0 + int(subj_h * 0.55), :]
        trunk_rows = subj[y0 + int(subj_h * 0.72) : y0 + int(subj_h * 0.86), :]
        canopy_widths = [int(np.where(r)[0][-1] - np.where(r)[0][0] + 1) for r in canopy_rows if r.any()]
        canopy_px = float(np.median([int(r.sum()) for r in canopy_rows]))
        trunk_px = float(np.median([int(r.sum()) for r in trunk_rows]))

        self.assertGreaterEqual(float(np.median(canopy_widths)) / subj_w, 0.75)
        self.assertLessEqual(
            trunk_px / max(1.0, canopy_px),
            0.20,
            f"tree-flourishing trunk is too thick relative to canopy ({trunk_px:.1f}/{canopy_px:.1f})",
        )


if __name__ == "__main__":
    unittest.main()
