# Excerpt from pipeline/compute_buffers.py; supporting imports/helpers omitted.

def build_zones(facilities: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    projected = facilities.to_crs(UTM)
    valley = box(ANALYSIS_BBOX[0], ANALYSIS_BBOX[1], ANALYSIS_BBOX[2], VALLEY_NORTH)
    cores = unary_union([geom.buffer(A_M) for geom in projected.geometry])
    cores_wgs = gpd.GeoSeries([cores], crs=UTM).to_crs(WGS84).iloc[0]

    rows = []
    for _, row in projected.iterrows():
        footprint = row.geometry
        rings = {
            "A_core": footprint.buffer(A_M),
            "B_perimeter": footprint.buffer(B_M).difference(footprint.buffer(A_M)),
            "C_control": footprint.buffer(C_OUTER_M).difference(footprint.buffer(C_INNER_M)),
        }
        for zone_type, geom in rings.items():
            geom_wgs = gpd.GeoSeries([geom], crs=UTM).to_crs(WGS84).iloc[0]
            if zone_type == "C_control":
                geom_wgs = geom_wgs.intersection(valley).difference(cores_wgs)
            if geom_wgs.is_empty:
                print(f"  {row['id']} {zone_type} is empty after clipping")
                continue
            rows.append({
                "facility_id": row["id"],
                "zone_type": zone_type,
                "geometry": geom_wgs,
            })
    zones = gpd.GeoDataFrame(rows, crs=WGS84)
    return zones
