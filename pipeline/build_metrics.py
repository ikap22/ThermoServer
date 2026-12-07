#!/usr/bin/env python3
"""Week 5: turn existing rasters and zones into a reproducible local SQLite file."""
from pathlib import Path
import os
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('MPLCONFIGDIR', str(ROOT / '.mplconfig'))
import geopandas as gpd
import numpy as np
import rasterio
from rasterio.features import geometry_mask
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

DB = ROOT / 'data/thermal_metrics.db'
YEARS = range(2008, 2027)
SCHEMA = '''
CREATE TABLE thermal_metrics (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 facility_id TEXT NOT NULL, year INTEGER NOT NULL, zone_type TEXT NOT NULL,
 mean_surface_temp_c REAL NOT NULL, median_surface_temp_c REAL NOT NULL,
 delta_vs_c1_rangeland_c REAL NOT NULL, delta_vs_c2_cropland_c REAL NOT NULL,
 ndvi_mean REAL, UNIQUE (facility_id, year, zone_type));
CREATE TABLE decay_samples (
 facility_id TEXT NOT NULL, year INTEGER NOT NULL, distance_meters REAL NOT NULL,
 baseline_temp_c REAL NOT NULL, mean_surface_temp_c REAL NOT NULL,
 delta_vs_c2_cropland_c REAL NOT NULL, pixel_count INTEGER NOT NULL,
 PRIMARY KEY (facility_id, year, distance_meters));
CREATE TABLE provenance (facility_id TEXT NOT NULL, year INTEGER NOT NULL,
 c1_ndvi_threshold REAL NOT NULL, c2_ndvi_threshold REAL NOT NULL,
 PRIMARY KEY(facility_id, year));
'''


def read_pair(year):
    with rasterio.open(ROOT / f'data/raw/lst_{year}.tif') as src:
        lst = src.read(1, masked=True).filled(np.nan)
        transform, crs, shape = src.transform, src.crs, src.shape
    with rasterio.open(ROOT / f'data/raw/ndvi_{year}.tif') as src:
        if (src.transform, src.crs, src.shape) != (transform, crs, shape):
            raise ValueError(f'{year}: LST and NDVI grids must align')
        ndvi = src.read(1, masked=True).filled(np.nan)
    return lst, ndvi, transform, crs


def mask(geom, shape, transform):
    return geometry_mask([geom], out_shape=shape, transform=transform, invert=True)


def summarize(lst, ndvi, inside):
    valid = inside & np.isfinite(lst)
    if not valid.any():
        raise ValueError('Zone has no valid temperature pixels')
    values = lst[valid]
    if np.any((values < -10) | (values > 65)):
        raise ValueError('Temperature pixels outside required -10 to 65 °C range')
    vegetation = ndvi[valid & np.isfinite(ndvi)]
    return float(values.mean()), float(np.median(values)), float(vegetation.mean()) if vegetation.size else None, int(valid.sum())


def main():
    facilities = gpd.read_file(ROOT / 'data/geojson/facilities_quincy.geojson')
    zones = gpd.read_file(ROOT / 'data/geojson/zones_quincy.geojson')
    if len(facilities) != 4 or not facilities.is_valid.all() or not zones.is_valid.all():
        raise ValueError('Expected four valid campus polygons and valid zones')
    temporary = DB.with_suffix('.tmp.db')
    temporary.unlink(missing_ok=True)
    with sqlite3.connect(temporary) as con:
        con.executescript(SCHEMA)
        for year in YEARS:
            lst, ndvi, transform, crs = read_pair(year)
            projected = zones.to_crs(crs)
            campuses = facilities.to_crs('EPSG:32611')
            for _, campus in campuses.iterrows():
                selected = projected[projected.facility_id == campus.id].set_index('zone_type')
                inside = mask(selected.loc['C_control'].geometry, lst.shape, transform)
                valid = inside & np.isfinite(lst) & np.isfinite(ndvi)
                values = ndvi[valid]
                if values.size < 20:
                    raise ValueError(f'{campus.id} {year}: insufficient control pixels')
                # Start with ecologically interpretable cuts; adapt only if a class is sparse.
                low, high = .2, .5
                if np.sum(values < low) < 10:
                    low = float(np.quantile(values, .25))
                if np.sum(values >= high) < 10:
                    high = float(np.quantile(values, .75))
                if low >= high:
                    raise ValueError('Cannot separate low/high NDVI controls')
                masks = {
                    'A_core': mask(selected.loc['A_core'].geometry, lst.shape, transform),
                    'B_perimeter': mask(selected.loc['B_perimeter'].geometry, lst.shape, transform),
                    'C1_rangeland': valid & (ndvi < low),
                    'C2_cropland': valid & (ndvi >= high),
                }
                stats = {key: summarize(lst, ndvi, value) for key, value in masks.items()}
                c1, c2 = stats['C1_rangeland'][0], stats['C2_cropland'][0]
                for key, (mean, median, vegetation, count) in stats.items():
                    con.execute('INSERT INTO thermal_metrics (facility_id,year,zone_type,mean_surface_temp_c,median_surface_temp_c,delta_vs_c1_rangeland_c,delta_vs_c2_cropland_c,ndvi_mean) VALUES (?,?,?,?,?,?,?,?)',
                                (campus.id, year, key, mean, median, mean-c1, mean-c2, vegetation))
                con.execute('INSERT INTO provenance VALUES (?,?,?,?)', (campus.id, year, low, high))
                print(f'{year} {campus.id}: C1 NDVI < {low:.3f}, C2 >= {high:.3f}; A={stats["A_core"][0]:.2f} °C')
                footprint = campus.geometry
                for inner in range(0, 2000, 250):
                    geom = footprint.buffer(inner+250)
                    if inner:
                        geom = geom.difference(footprint.buffer(inner))
                    geom = gpd.GeoSeries([geom], crs='EPSG:32611').to_crs(crs).iloc[0]
                    mean, _, _, count = summarize(lst, ndvi, mask(geom, lst.shape, transform))
                    con.execute('INSERT INTO decay_samples VALUES (?,?,?,?,?,?,?)',
                                (campus.id, year, inner+125, c2, mean, mean-c2, count))

        con.commit()
    temporary.replace(DB)
    with sqlite3.connect(DB) as con:
        rows = con.execute("SELECT facility_id, year, zone_type, mean_surface_temp_c, delta_vs_c2_cropland_c FROM thermal_metrics WHERE year=2024 ORDER BY facility_id, zone_type").fetchall()
        summary = '\n'.join(str(row) for row in rows) + '\n'
        (ROOT / 'data/overlays/metrics_2024.txt').write_text(summary)
        fig, ax = plt.subplots(figsize=(10, 5))
        for zone in ['A_core','B_perimeter','C1_rangeland','C2_cropland']:
            points = con.execute('SELECT year,mean_surface_temp_c FROM thermal_metrics WHERE facility_id=? AND zone_type=? AND year>=2015 ORDER BY year', ('msft-columbia',zone)).fetchall()
            ax.plot(*zip(*points), marker='o', label=zone)
        ax.set(xlabel='Summer', ylabel='Mean land surface temperature (°C)', title='Microsoft Columbia: measured summer zone temperatures, 2015–2026')
        ax.legend(); fig.tight_layout()
        fig.savefig(ROOT / 'data/overlays/msft_zones_2015_2026.png', dpi=160)
        plt.close(fig)
        print(summary)
        print('Saved', DB, 'with', con.execute('SELECT count(*) FROM thermal_metrics').fetchone()[0], 'metrics and', con.execute('SELECT count(*) FROM decay_samples').fetchone()[0], 'decay samples')


if __name__ == '__main__':
    main()
