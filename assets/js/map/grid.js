'use strict';
// A projected Mercator grid, anchored to the map rather than the screen.
// Adaptive spacing uses powers of two so grid intersections remain aligned.
function drawGrid() {
    if (!map || !ready)
        return;
    const canvas = $('map-grid'), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h)
        return;
    const center = map.getCenter(), zoom = map.getZoom(), bearing = map.getBearing(), pitch = map.getPitch();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const sig = [w, h, dpr, center.lng, center.lat, zoom, bearing, pitch, mode].join('|');
    if (sig === gridSignature)
        return;
    gridSignature = sig;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx)
        return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const mercY = lat => (1 - Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * Math.PI / 360)) / Math.PI) / 2;
    const invY = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI;
    const b = map.getBounds(), exponent = Math.log2(52 / (512 * Math.pow(2, zoom)));
    const step = Math.pow(2, Math.floor(exponent)), fineOpacity = 1 - (exponent - Math.floor(exponent));
    const x0 = Math.max(0, (b.getWest() + 180) / 360 - step), x1 = Math.min(1, (b.getEast() + 180) / 360 + step);
    const y0 = Math.max(.002, mercY(b.getNorth()) - step), y1 = Math.min(.998, mercY(b.getSouth()) + step);
    const project = (x, y) => map.project([x * 360 - 180, invY(y)]);
    const line = (a, b) => { if ([a.x, a.y, b.x, b.y].every(Number.isFinite)) {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
    } };
    ctx.strokeStyle = mode === 'explore' ? 'rgba(142,211,206,.13)' : 'rgba(200,170,114,.13)';
    ctx.lineWidth = 1;
    // Fade only the intermediate grid lines as scale changes. Coarse lines stay anchored.
    for (const fine of [false, true]) {
        ctx.globalAlpha = fine ? fineOpacity : 1;
        ctx.beginPath();
        for (let n = Math.ceil(x0 / step), i = 0; n * step <= x1 && i < 180; n++, i++)
            if (Boolean(n % 2) === fine)
                line(project(n * step, y0), project(n * step, y1));
        for (let n = Math.ceil(y0 / step), i = 0; n * step <= y1 && i < 180; n++, i++)
            if (Boolean(n % 2) === fine)
                line(project(x0, n * step), project(x1, n * step));
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
}
