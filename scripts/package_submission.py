#!/usr/bin/env python3
"""Package current source, reproducible inputs, and honest submission evidence."""
from pathlib import Path
import hashlib
import json
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'thermoserver-submission.zip'


def main():
    paths = set()
    for directory in ['backend','pipeline','frontend','tests','submission']:
        paths.update(p for p in (ROOT/directory).rglob('*') if p.is_file() and '__pycache__' not in p.parts)
    # Include offline scientific inputs; these are never copied to the deployed site.
    paths.update(p for p in (ROOT/'data/raw').glob('*') if p.is_file())
    paths.update(p for p in (ROOT/'data/geojson').glob('*') if p.is_file())
    paths.update(p for p in (ROOT/'data/overlays').glob('*') if p.is_file())
    paths.update((ROOT/'data/overlays/clipped').glob('*.png'))
    paths.update(ROOT/name for name in ['AGENTS.md','README.md','PROJECT_STATUS.md','requirements.txt','requirements-dev.txt','requirements-lock.txt','pytest.ini','render.yaml','vercel.json','.vercelignore','.cursorrules','.gitignore','data/thermal_metrics.db','scripts/package_submission.py','scripts/capture_submission.cjs','scripts/capture_lighthouse.cjs','scripts/check_observations.cjs','scripts/check_responsive.cjs','scripts/check_research.cjs','scripts/prepare_vercel.sh'])
    manifest_path = ROOT/'submission/manifest.json'
    paths.discard(manifest_path)
    result = subprocess.run(['git','rev-parse','HEAD'],cwd=ROOT,capture_output=True,text=True,check=True)
    manifest = {'base_commit':result.stdout.strip(), 'note':'Includes uncommitted completion work; per-file hashes identify this exact snapshot. Local evidence only.',
                'files':{str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(paths)}}
    manifest_path.write_text(json.dumps(manifest,indent=2)+'\n')
    paths.add(manifest_path)
    with zipfile.ZipFile(OUTPUT,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
        for path in sorted(paths):
            archive.write(path,arcname=str(path.relative_to(ROOT)))
    with zipfile.ZipFile(OUTPUT) as archive:
        assert archive.testzip() is None
    print(f'{OUTPUT.name}: {OUTPUT.stat().st_size/1024/1024:.1f} MiB, {len(paths)} files; ZIP integrity verified')
    compact = ROOT / 'thermoserver-submission-compact.zip'
    compact_paths = [p for p in paths if not str(p.relative_to(ROOT)).startswith('data/raw/')
                     and not (p.parent == ROOT/'data/overlays' and '_preview' in p.name and '2024' not in p.name)]
    with zipfile.ZipFile(compact,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
        for path in sorted(compact_paths):
            if path != manifest_path:
                archive.write(path,arcname=str(path.relative_to(ROOT)))
        compact_manifest = {**manifest, 'note':'Compact package: raw inputs omitted; all included file hashes verified.',
                            'files':{str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(compact_paths) if p != manifest_path}}
        archive.writestr('submission/manifest.json',json.dumps(compact_manifest,indent=2)+'\n')
        archive.writestr('submission/COMPACT_NOTE.txt','This smaller bundle runs the app from its saved observations database and contains current evidence. Raw satellite GeoTIFFs and most yearly previews are omitted. To rebuild scientific measurements or run raw-raster tests, use the full thermoserver-submission.zip or download inputs with the documented pipeline. Statements that raw inputs are included refer to the full package.\n')
    with zipfile.ZipFile(compact) as archive:
        assert archive.testzip() is None
    print(f'{compact.name}: {compact.stat().st_size/1024/1024:.1f} MiB; ZIP integrity verified')


if __name__ == '__main__':
    main()
