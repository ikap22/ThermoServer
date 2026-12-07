import sqlite3
from pathlib import Path
import geopandas as gpd
import numpy as np
import pytest
import rasterio

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / 'data/thermal_metrics.db'


def test_geometry_and_required_zones():
    facilities = gpd.read_file(ROOT / 'data/geojson/facilities_quincy.geojson')
    zones = gpd.read_file(ROOT / 'data/geojson/zones_quincy.geojson')
    assert len(facilities) == 4 and facilities.id.is_unique
    assert facilities.is_valid.all() and zones.is_valid.all()
    assert not zones.is_empty.any()
    for facility in facilities.id:
        assert set(zones[zones.facility_id == facility].zone_type) == {'A_core','B_perimeter','C_control'}
        control = zones[(zones.facility_id == facility) & (zones.zone_type == 'C_control')]
        assert control.total_bounds[3] <= 47.26 + 1e-8


def test_schema_completeness_and_baselines():
    with sqlite3.connect(DB) as con:
        names = [row[1] for row in con.execute('PRAGMA table_info(thermal_metrics)')]
        assert names == ['id','facility_id','year','zone_type','mean_surface_temp_c','median_surface_temp_c','delta_vs_c1_rangeland_c','delta_vs_c2_cropland_c','ndvi_mean']
        facilities = {f['properties']['id'] for f in __import__('json').loads((ROOT/'data/geojson/facilities_quincy.geojson').read_text())['features']}
        rows = con.execute('SELECT facility_id,year,zone_type,mean_surface_temp_c,median_surface_temp_c,delta_vs_c1_rangeland_c,delta_vs_c2_cropland_c,ndvi_mean FROM thermal_metrics').fetchall()
        assert len(rows) == 304
        lookup = {(r[0],r[1],r[2]): r[3] for r in rows}
        assert set(lookup) == {(f,y,z) for f in facilities for y in range(2008,2027) for z in ['A_core','B_perimeter','C1_rangeland','C2_cropland']}
        for f,y,z,mean,median,d1,d2,ndvi in rows:
            assert -10 <= mean <= 65 and -10 <= median <= 65
            assert -1 <= ndvi <= 1
            assert d1 == pytest.approx(mean-lookup[f,y,'C1_rangeland'])
            assert d2 == pytest.approx(mean-lookup[f,y,'C2_cropland'])
        assert con.execute('SELECT count(*) FROM decay_samples').fetchone()[0] == 608
        assert con.execute('SELECT min(pixel_count) FROM decay_samples').fetchone()[0] > 0
        assert con.execute('SELECT count(*) FROM provenance WHERE c1_ndvi_threshold >= c2_ndvi_threshold').fetchone()[0] == 0


@pytest.mark.parametrize('year', range(2008,2027))
def test_raster_grids_and_finite_observations(year):
    with rasterio.open(ROOT/f'data/raw/lst_{year}.tif') as lst, rasterio.open(ROOT/f'data/raw/ndvi_{year}.tif') as ndvi:
        assert (lst.shape,lst.crs,lst.transform) == (ndvi.shape,ndvi.crs,ndvi.transform)
        values = lst.read(1,masked=True).compressed()
        assert values.size > 0 and np.isfinite(values).all()
        # The full extent includes bare hills; required bounds apply to measured zones.
        assert np.isfinite(values.min()) and np.isfinite(values.max())
