from datetime import datetime, timezone
from types import SimpleNamespace
from shapely.geometry import box, mapping
from pipeline.fetch_landsat import find_scenes, ANALYSIS_BBOX, YEARS


def test_public_summers_use_all_eligible_scenes_not_four():
    scenes = [SimpleNamespace(id=f'scene-{i}', geometry=mapping(box(-120,47,-119,48)),
              properties={'eo:cloud_cover':float(i),'platform':'landsat-8'},
              datetime=datetime(2024,7,i+1,tzinfo=timezone.utc)) for i in range(7)]
    scenes.append(SimpleNamespace(id='outside', geometry=mapping(box(0,0,1,1)), properties={}))
    class Catalog:
        def search(self, **kwargs):
            assert kwargs['datetime'] == '2024-06-15/2024-08-31'
            assert kwargs['query']['eo:cloud_cover'] == {'lt':10}
            assert kwargs['query']['platform'] == {'in':['landsat-8','landsat-9']}
            assert tuple(kwargs['bbox']) == ANALYSIS_BBOX
            return SimpleNamespace(items=lambda:iter(scenes))
    assert len(find_scenes(Catalog(),2024)) == 7
    assert list(YEARS) == list(range(2008,2027))
