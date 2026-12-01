# Excerpt from pipeline/fetch_landsat.py; supporting imports/helpers omitted.

MAX_CLOUD_COVER = 10

MAX_SCENES = 4

def find_scenes(catalog: pystac_client.Client, year: int) -> list[Item]:
    """Clearest summer scenes that fully cover the Quincy analysis box.

    One satellite per year, so the median is not a mix of 30 m and striped data.
    Landsat 5 before 2013, Landsat 7 only when Landsat 5 has no scene, Landsat 8/9 after.
    """
    platforms = ["landsat-8", "landsat-9"] if year >= 2013 else ["landsat-5", "landsat-7"]
    search = catalog.search(
        collections=[COLLECTION],
        bbox=ANALYSIS_BBOX,
        datetime=f"{year}-06-15/{year}-08-31",
        query={
            "eo:cloud_cover": {"lt": MAX_CLOUD_COVER},
            "platform": {"in": platforms},
        },
    )
    aoi = box(*ANALYSIS_BBOX)
    items = [item for item in search.items() if shape(item.geometry).contains(aoi)]
    items.sort(key=lambda item: (item.properties["eo:cloud_cover"], str(item.datetime)))
    if year >= 2013:
        pool, limit = items, MAX_SCENES
    else:
        landsat5 = [item for item in items if item.properties["platform"] == "landsat-5"]
        if landsat5:
            pool, limit = landsat5, MAX_SCENES
        else:
            pool = [item for item in items if item.properties["platform"] == "landsat-7"]
            limit = 6
            print(f"{year}: no Landsat 5 scene, using Landsat 7 (scan-line gaps)", flush=True)
    if not pool:
        raise RuntimeError(f"No summer {year} scenes fully cover the Quincy analysis area.")
    chosen = pool[:limit]
    print(f"{year}: {len(pool)} clear scenes, using {len(chosen)}", flush=True)
    for item in chosen:
        print(
            f"  {item.id}  {item.datetime.date()}  "
            f"cloud {item.properties['eo:cloud_cover']:.2f}%",
            flush=True,
        )
    return chosen
