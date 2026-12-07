// Set this to the Render HTTPS URL before deploying the static frontend.
// Empty means same origin; local static previews use the local FastAPI server.
window.THERMO_API_BASE = window.THERMO_API_BASE ?? (
  ['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '8000'
    ? 'http://127.0.0.1:8000' : ''
);
