"""Serve measured Landsat statistics and mapped geometry; no predictions."""
from contextlib import asynccontextmanager, contextmanager
import json
import os
from pathlib import Path
import sqlite3

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT/'data/thermal_metrics.db'


@contextmanager
def database():
    with sqlite3.connect(DB.as_uri()+'?mode=ro',uri=True) as con:
        con.row_factory = sqlite3.Row
        yield con


@asynccontextmanager
async def lifespan(app):
    if not DB.is_file():
        raise RuntimeError('Run pipeline/build_metrics.py, then pipeline/export_observations.py')
    app.state.facilities = json.loads((ROOT/'frontend/geojson/facilities_quincy.geojson').read_text())
    app.state.ids = {feature['properties']['id'] for feature in app.state.facilities['features']}
    yield


app = FastAPI(title='ThermoServer measured data',version='2.0.0',lifespan=lifespan,
              description='Observed summer Landsat statistics, 2008–2026. No forecasts, power estimates, or unsupported utility figures.')
app.add_middleware(CORSMiddleware,
    allow_origins=[value.strip() for value in os.environ.get('CORS_ORIGINS','').split(',') if value.strip()],
    allow_origin_regex=r'https?://(localhost|127\.0\.0\.1)(:\d+)?',allow_methods=['GET'],allow_headers=['Content-Type'])


def require_facility(facility_id):
    if facility_id not in app.state.ids:
        raise HTTPException(404,'Unknown campus id')


@app.get('/api/facilities')
def facilities():
    """OSM-derived geometry and calculated mapped polygon area; no supplied acreage/power."""
    return app.state.facilities


@app.get('/api/facilities/{facility_id}/timeseries')
def timeseries(facility_id: str):
    """Measured 2008–2026 means, medians, NDVI, and reference differences."""
    require_facility(facility_id)
    with database() as con:
        rows = [dict(row) for row in con.execute('SELECT * FROM thermal_metrics WHERE facility_id=? ORDER BY year,zone_type',(facility_id,))]
    years = sorted({row['year'] for row in rows})
    lookup = {(row['year'],row['zone_type']):row['mean_surface_temp_c'] for row in rows}
    return {'facility_id':facility_id,'years':years,'series':{zone:[lookup[year,zone] for year in years]
            for zone in ['A_core','B_perimeter','C1_rangeland','C2_cropland']},'records':rows,'units':'°C','source':'data/thermal_metrics.db'}


@app.get('/api/facilities/{facility_id}/distance')
def distance(facility_id: str,year: int=Query(default=2024,ge=2008,le=2026)):
    """Actual raster averages in eight 250 m rings, including valid pixel counts."""
    require_facility(facility_id)
    with database() as con:
        rows = con.execute('SELECT distance_meters,mean_surface_temp_c,baseline_temp_c,delta_vs_c2_cropland_c,pixel_count FROM decay_samples WHERE facility_id=? AND year=? ORDER BY distance_meters',(facility_id,year)).fetchall()
    return {'facility_id':facility_id,'year':year,'units':'°C','source':'data/thermal_metrics.db:decay_samples',
            'samples':[{**dict(row),'inner_radius_m':int(row['distance_meters']-125),'outer_radius_m':int(row['distance_meters']+125)} for row in rows]}


app.mount('/frontend',StaticFiles(directory=ROOT/'frontend',html=True),name='frontend')
app.mount('/data/geojson',StaticFiles(directory=ROOT/'frontend/geojson'),name='geojson')
app.mount('/data/overlays',StaticFiles(directory=ROOT/'data/overlays'),name='overlays')
