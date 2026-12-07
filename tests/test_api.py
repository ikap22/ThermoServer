import json
from pathlib import Path
import sqlite3
import time

from fastapi.testclient import TestClient
import pytest

from backend.main import app

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope='module')
def client():
    with TestClient(app) as client:
        yield client


def test_facilities_and_history_are_observations_only(client):
    response = client.get('/api/facilities')
    assert response.status_code == 200
    assert response.json()['type'] == 'FeatureCollection'
    assert len(response.json()['features']) == 4
    assert not hasattr(app.state,'artifact')
    for feature in response.json()['features']:
        props = feature['properties']
        assert set(props) == {'id','name','operator','footprint_source','osm_name','mapped_footprint_area_acres'}
        assert props['mapped_footprint_area_acres'] > 0
        history = client.get('/api/facilities/'+props['id']+'/timeseries')
        assert history.status_code == 200
        data = history.json()
        assert data['years'] == list(range(2008,2027))
        assert len(data['records']) == 76
        assert all(len(values) == 19 for values in data['series'].values())
    assert client.get('/api/facilities/missing/timeseries').status_code == 404
    assert client.post('/api/forecast',json={'acreage':75}).status_code == 404


@pytest.mark.parametrize('year',[2008,2024,2026])
def test_distance_is_exact_saved_measurement(client,year):
    response = client.get(f'/api/facilities/msft-columbia/distance?year={year}')
    assert response.status_code == 200
    data = response.json()
    assert data['year'] == year and data['units'] == '°C'
    assert len(data['samples']) == 8
    with sqlite3.connect(ROOT/'data/thermal_metrics.db') as con:
        for row in data['samples']:
            expected = con.execute('SELECT mean_surface_temp_c,baseline_temp_c,pixel_count FROM decay_samples WHERE facility_id=? AND year=? AND distance_meters=?',('msft-columbia',year,row['distance_meters'])).fetchone()
            assert (row['mean_surface_temp_c'],row['baseline_temp_c'],row['pixel_count']) == expected
            assert row['outer_radius_m']-row['inner_radius_m'] == 250
            assert row['delta_vs_c2_cropland_c'] == pytest.approx(row['mean_surface_temp_c']-row['baseline_temp_c'])
            assert set(row) == {'distance_meters','mean_surface_temp_c','baseline_temp_c','delta_vs_c2_cropland_c','pixel_count','inner_radius_m','outer_radius_m'}


@pytest.mark.parametrize('year',[2007,2027,'NaN'])
def test_invalid_years(client,year):
    assert client.get(f'/api/facilities/msft-columbia/distance?year={year}').status_code == 422


def test_unknown_campus_and_cors(client):
    assert client.get('/api/facilities/missing/distance').status_code == 404
    for origin in ['http://localhost','http://localhost:5500','http://127.0.0.1:8000']:
        response = client.options('/api/facilities',headers={'Origin':origin,'Access-Control-Request-Method':'GET'})
        assert response.status_code == 200
        assert response.headers['access-control-allow-origin'] == origin
    assert 'access-control-allow-origin' not in client.get('/api/facilities',headers={'Origin':'https://unconfigured.example'}).headers


def test_warm_local_measurement_requests_under_100ms(client):
    timings=[]
    for url in ['/api/facilities','/api/facilities/msft-columbia/timeseries','/api/facilities/msft-columbia/distance?year=2024']:
        client.get(url)
        for _ in range(5):
            start=time.perf_counter()
            assert client.get(url).status_code == 200
            timings.append((time.perf_counter()-start)*1000)
    print(f'Warm local measurement requests: max {max(timings):.2f} ms (not a deployed benchmark)')
    assert max(timings)<100


def test_docs_and_public_assets(client):
    assert client.get('/docs').status_code == 200
    assert set(client.get('/openapi.json').json()['paths']) == {'/api/facilities','/api/facilities/{facility_id}/timeseries','/api/facilities/{facility_id}/distance'}
    assert client.get('/frontend/index.html').status_code == 200
    geo = client.get('/data/geojson/facilities_quincy.geojson').json()
    assert geo == client.get('/api/facilities').json()


def test_static_snapshot_matches_database():
    import geopandas as gpd
    snapshot = json.loads((ROOT/'frontend/metrics.json').read_text())
    facilities = gpd.read_file(ROOT/'data/geojson/facilities_quincy.geojson').to_crs('EPSG:32611')
    with sqlite3.connect(ROOT/'data/thermal_metrics.db') as con:
        for _,campus in facilities.iterrows():
            record = snapshot['facilities'][campus.id]
            assert not {'acreage','estimated_mw','commission_year','power_mw'} & record.keys()
            assert record['mapped_footprint_area_acres'] == pytest.approx(campus.geometry.area/4046.8564224)
            for index,year in enumerate(snapshot['years']):
                for zone,values in record['series'].items():
                    actual = con.execute('SELECT mean_surface_temp_c FROM thermal_metrics WHERE facility_id=? AND year=? AND zone_type=?',(campus.id,year,zone)).fetchone()[0]
                    assert values[index] == actual
                assert len(record['distance_by_year'][str(year)]) == 8
