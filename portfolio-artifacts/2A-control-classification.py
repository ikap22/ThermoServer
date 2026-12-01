# Excerpt from pipeline/export_map_assets.py; supporting imports/helpers omitted.

NDVI_RANGELAND = 0.30

NDVI_CROPLAND = 0.50

def zone_means(year: int, facilities: gpd.GeoDataFrame, zones: gpd.GeoDataFrame) -> dict:
    with rasterio.open(RAW / f"lst_{year}.tif") as lst_src, rasterio.open(RAW / f"ndvi_{year}.tif") as ndvi_src:
        lst = lst_src.read(1)
        ndvi = ndvi_src.read(1)
        transform, crs = lst_src.transform, lst_src.crs
    projected = zones.to_crs(crs)
    out = {}
    for _, campus in facilities.iterrows():
        campus_zones = projected[projected["facility_id"] == campus["id"]]
        stats = {}
        for _, zone in campus_zones.iterrows():
            inside = ~geometry_mask([zone.geometry], out_shape=lst.shape, transform=transform)
            if zone["zone_type"] != "C_control":
                stats[zone["zone_type"]] = round(float(np.nanmean(lst[inside])), 2)
                continue
            rangeland = inside & np.isfinite(ndvi) & (ndvi < NDVI_RANGELAND)
            cropland = inside & np.isfinite(ndvi) & (ndvi >= NDVI_CROPLAND)
            stats["C1_rangeland"] = round(float(np.nanmean(lst[rangeland])), 2) if rangeland.any() else None
            stats["C2_cropland"] = round(float(np.nanmean(lst[cropland])), 2) if cropland.any() else None
            stats["C_control"] = round(float(np.nanmean(lst[inside])), 2)
        out[campus["id"]] = stats
    return out
