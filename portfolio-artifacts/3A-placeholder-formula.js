// Existing UI placeholder; not a trained or validated prediction.
function draftCurve(acreage, mw) {
  const peak = 5 + (acreage - 70) * 0.035 + (mw - 100) * 0.008;
  const scale = 400 + acreage * 6;
  const distances = [0, 100, 250, 500, 750, 1000, 1500, 2000, 3000, 5000];
  const temps = distances.map((distance) => Math.max(0, peak * Math.exp(-distance / scale)));
  const radius = Math.min(5000, Math.max(250, scale * Math.log(Math.max(peak, 0.5) / 0.5)));
  return { distances, temps, radius, peak };
}
