#!/usr/bin/env python3
"""Publish only observed raster statistics and areas calculated from mapped geometry."""
from pathlib import Path
import json
import shutil
import sqlite3

import geopandas as gpd
import rasterio
from rasterio.warp import transform as warp_transform
from shapely.geometry import mapping

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / 'frontend'
YEARS = list(range(2008,2027))
ZONES = ['A_core','B_perimeter','C1_rangeland','C2_cropland']


def main():
    facilities = gpd.read_file(ROOT/'data/geojson/facilities_quincy.geojson')
    if not (facilities.footprint_source == 'osm-name').all() or not facilities.is_valid.all():
        raise ValueError('Only valid OSM-derived mapped footprints can be published; no placeholder fallback')
    areas = facilities.to_crs('EPSG:32611').area / 4046.8564224
    public = {'type':'FeatureCollection','features':[]}
    payload = {'years':YEARS,'facilities':{},'source':'data/thermal_metrics.db',
               'scenes_by_year':{},'data_note':'Measured summer composites from selected clear scenes; not a causal attribution to campuses.'}
    with sqlite3.connect(ROOT/'data/thermal_metrics.db') as con:
        con.row_factory = sqlite3.Row
        for index,campus in facilities.iterrows():
            props = {key:campus[key] for key in ['id','name','operator','footprint_source','osm_name']}
            props['mapped_footprint_area_acres'] = float(areas.loc[index])
            public['features'].append({'type':'Feature','properties':props,'geometry':mapping(campus.geometry)})
            rows = con.execute('SELECT year,zone_type,mean_surface_temp_c FROM thermal_metrics WHERE facility_id=? ORDER BY year,zone_type',(campus.id,)).fetchall()
            lookup = {(row['year'],row['zone_type']):row['mean_surface_temp_c'] for row in rows}
            distances = {}
            thresholds = {}
            for year in YEARS:
                samples = con.execute('SELECT distance_meters,mean_surface_temp_c,baseline_temp_c,delta_vs_c2_cropland_c,pixel_count FROM decay_samples WHERE facility_id=? AND year=? ORDER BY distance_meters',(campus.id,year)).fetchall()
                distances[str(year)] = [{**dict(row),'inner_radius_m':int(row['distance_meters']-125),'outer_radius_m':int(row['distance_meters']+125)} for row in samples]
                cuts = con.execute('SELECT c1_ndvi_threshold,c2_ndvi_threshold FROM provenance WHERE facility_id=? AND year=?',(campus.id,year)).fetchone()
                thresholds[str(year)] = dict(cuts)
            payload['facilities'][campus.id] = {**props,'series':{zone:[lookup[year,zone] for year in YEARS] for zone in ZONES},
                                                'distance_by_year':distances,'ndvi_thresholds_by_year':thresholds}
    bounds = {}
    for year in YEARS:
        record = json.loads((ROOT/f'data/raw/scenes_{year}.json').read_text())
        payload['scenes_by_year'][str(year)] = {key:record[key] for key in ['scene_ids','dates','cloud_cover']}
        with rasterio.open(ROOT/f'data/raw/lst_{year}.tif') as src:
            left,top = src.transform*(0,0);right,bottom=src.transform*(src.width,src.height)
            xs,ys = warp_transform(src.crs,'EPSG:4326',[left,right,right,left],[top,top,bottom,bottom])
            bounds[str(year)] = [[round(x,6),round(y,6)] for x,y in zip(xs,ys)]
    geo = FRONTEND/'geojson';geo.mkdir(exist_ok=True)
    (geo/'facilities_quincy.geojson').write_text(json.dumps(public,indent=2)+'\n')
    shutil.copy2(ROOT/'data/geojson/zones_quincy.geojson',geo/'zones_quincy.geojson')
    (FRONTEND/'metrics.json').write_text(json.dumps(payload,indent=2,allow_nan=False)+'\n')
    (FRONTEND/'overlay_bounds.json').write_text(json.dumps(bounds,indent=2)+'\n')
    print('Exported 19 summers of measured zone and distance-ring statistics; mapped areas computed in EPSG:32611. No power, utility, supplied acreage, commissioning, or prediction fields.')


if __name__ == '__main__':
    main()
