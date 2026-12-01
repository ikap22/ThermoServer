# Excerpt from pipeline/fetch_landsat.py; supporting imports/helpers omitted.

ST_SCALE, ST_OFFSET = 0.00341802, 149.0

SR_SCALE, SR_OFFSET = 0.0000275, -0.2

KELVIN = 273.15

QA_CLOUD_MASK = (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4)

def scene_arrays(item: Item, grid: dict) -> tuple[np.ndarray, np.ndarray]:
    st = on_grid(item, thermal_asset(item), grid, fill=0, nodata=0)
    red = on_grid(item, "red", grid, fill=0, nodata=0)
    nir = on_grid(item, "nir08", grid, fill=0, nodata=0)
    qa = on_grid(item, "qa_pixel", grid, fill=QA_CLOUD_MASK, nodata=None)

    clear = (qa.astype(np.uint16) & QA_CLOUD_MASK) == 0
    valid = clear & (st > 0) & (red > 0) & (nir > 0)

    lst = np.full(grid["shape"], np.nan, dtype=np.float32)
    lst[valid] = st[valid] * ST_SCALE + ST_OFFSET - KELVIN

    red_r = red * SR_SCALE + SR_OFFSET
    nir_r = nir * SR_SCALE + SR_OFFSET
    ndvi = np.full(grid["shape"], np.nan, dtype=np.float32)
    denom = nir_r + red_r
    ok = valid & (denom != 0)
    ndvi[ok] = (nir_r[ok] - red_r[ok]) / denom[ok]
    print(f"  valid pixels: {int(np.count_nonzero(valid)):,} / {valid.size:,}", flush=True)
    return lst, ndvi

def median_stack(arrays: list[np.ndarray]) -> np.ndarray:
    stack = np.stack(arrays, axis=0)
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message="All-NaN")
        return np.nanmedian(stack, axis=0).astype(np.float32)
