'use strict';
// The roof canvas draws outlines only, never another filled polygon. The
// pinned MapLibre 4.7.1 custom-layer camera matrix projects Mercator XYZ.
let roofMatrix = null, roofDirty = true, roofSignature = '';
const roofCache = new WeakMap(), roofBoundsCache = new WeakMap();
function roofVisible(feature, view) {
    let b = roofBoundsCache.get(feature);
    if (!b) {
        b = boundsOf([feature]);
        roofBoundsCache.set(feature, b);
    }
    // A small margin also allows the raised roof to project past its footprint.
    const margin = Math.max(.02, (view.getNorth() - view.getSouth()) * .16);
    return b.getEast() >= view.getWest() - margin && b.getWest() <= view.getEast() + margin && b.getNorth() >= view.getSouth() - margin && b.getSouth() <= view.getNorth() + margin;
}
function roofRings(feature) {
    if (roofCache.has(feature))
        return roofCache.get(feature);
    const polys = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    const rings = polys.flatMap(poly => poly.map(ring => ring.map(([lng, lat]) => {
        const m = maplibregl.MercatorCoordinate.fromLngLat([lng, lat], 0);
        return [m.x, m.y, m.meterInMercatorCoordinateUnits()];
    })));
    roofCache.set(feature, rings);
    return rings;
}
function drawRoofs() {
    const canvas = $('map-roofs');
    if (!canvas || !ready)
        return;
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (!w || !h)
        return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        roofDirty = true;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx)
        return;
    const m = roofMatrix, zoom = map.getZoom();
    const sig = [w, h, dpr, mode, is3D, zoom, ...(m || [])].join('|');
    if (!roofDirty && sig === roofSignature)
        return;
    roofDirty = false;
    roofSignature = sig;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!is3D || !m || !maplibregl.MercatorCoordinate)
        return;
    const regions = visibleRegions();
    const height = baseHeight(Math.max(2, Math.min(atlasPreviewActive ? 18 : 15, zoom))), view = map.getBounds();
    const project = (x, y, z) => { const q = m[3] * x + m[7] * y + m[11] * z + m[15]; if (q <= 0)
        return null; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / q * w * .5 + w * .5, h * .5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q * h * .5]; };
    function path(feature, meters) {
        const p = new Path2D();
        for (const ring of roofRings(feature)) {
            let last = null, started = false;
            // Skip subpixel vertices; preserve small islands and closing edges.
            for (let i = 0; i < ring.length; i++) {
                const v = ring[i], pt = project(v[0], v[1], v[2] * meters);
                if (!pt) {
                    started = false;
                    last = null;
                    continue;
                }
                if (!started) {
                    p.moveTo(...pt);
                    started = true;
                    last = pt;
                }
                else if (i === ring.length - 1 || Math.hypot(pt[0] - last[0], pt[1] - last[1]) > .42) {
                    p.lineTo(...pt);
                    last = pt;
                }
            }
            if (started)
                p.closePath();
        }
        return p;
    }
    // A single solid near-black keyline, without shadows, blur or bright rims.
    // All surfaces have the same shallow height. Draw each shared edge only
    // once visually by using a completely opaque stroke of the same colour.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#101416';
    for (const [source, features] of Object.entries(regions)) {
        if (source === 'districts' && regions.urban?.length) continue;
        ctx.lineWidth = source === 'states' ? 1.25 : .85;
        for (const feature of features) {
            if (roofVisible(feature, view))
                ctx.stroke(path(feature, height));
        }
    }
}
