"""Split the WorldPop 1 km population grid into small gzipped tiles for the browser.

Source: WorldPop Global2 R2025A, 2025, 1 km, constrained, UN adjusted (CC BY 4.0)
https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/0_Mosaicked/v1/1km_ua/constrained/

Usage: python scripts/build-population.py <worldpop.tif> <output dir>
Requires: rasterio, numpy

Each tile covers TILE_DEG x TILE_DEG degrees and stores little-endian uint32 values,
rows from north to south, in units of 1/VALUE_SCALE people per cell.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import from_bounds

TILE_DEG = 2
CELLS_PER_DEG = 120
VALUE_SCALE = 1


def main(source: str, target: str) -> None:
    out = Path(target)
    out.mkdir(parents=True, exist_ok=True)
    size = TILE_DEG * CELLS_PER_DEG
    tiles, total, stored, peak = [], 0.0, 0, 0.0
    with rasterio.open(source) as src:
        assert abs(src.res[0] - 1 / CELLS_PER_DEG) < 1e-9, src.res
        for south in range(-90, 90, TILE_DEG):
            window = from_bounds(-180, south, 180, south + TILE_DEG, src.transform)
            window = window.round_offsets().round_lengths()
            band = src.read(1, window=window, boundless=True, fill_value=src.nodata).astype("float64")
            band[(band == src.nodata) | ~np.isfinite(band) | (band < 0)] = 0
            assert band.shape == (size, 360 * CELLS_PER_DEG), band.shape
            total += band.sum()
            peak = max(peak, band.max())
            for column in range(360 // TILE_DEG):
                cells = band[:, column * size:(column + 1) * size]
                if not cells.any():
                    continue
                values = np.rint(cells * VALUE_SCALE).astype("<u4")
                name = f"{column * TILE_DEG - 180}_{south}"
                data = gzip.compress(values.tobytes(), 9, mtime=0)
                (out / f"{name}.bin").write_bytes(data)
                tiles.append(name)
                stored += len(data)
    index = {"tileDeg": TILE_DEG, "cellsPerDeg": CELLS_PER_DEG, "valueScale": VALUE_SCALE, "tiles": tiles}
    (out / "index.json").write_text(json.dumps(index, separators=(",", ":")))
    print(f"{len(tiles)} tiles, {stored / 1e6:.1f} MB, population {total / 1e9:.3f} bn, peak cell {peak:.0f}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
