'use strict';
// The rendered hit query can miss a large or clipped extrusion at some
// zooms. Fall back to the original visible GeoJSON, using roof-space in 3D.
// Never use hidden features or a bounding box alone as a clickable area.
const pickingBounds = new WeakMap();
function groundContains(feature, point) {
    let b = pickingBounds.get(feature);
    if (!b) {
        b = boundsOf([feature]);
        pickingBounds.set(feature, b);
    }
    return point[0] >= b.getWest() && point[0] <= b.getEast() &&
        point[1] >= b.getSouth() && point[1] <= b.getNorth() && inFeature(point, feature);
}
// Cache screen-space rings for the current camera; hovering over empty
// water should not repeatedly project every vertex of the national map.
let pickingCamera = '', projectedRoofs = new WeakMap();
function roofContains(feature, point, projection) {
    if (!projection)
        return null;
    const { m, w, h, height, view } = projection;
    if (!roofVisible(feature, view))
        return false;
    let cached = projectedRoofs.get(feature);
    if (!cached) {
        const rings = [];
        let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
        for (const ring of roofRings(feature)) {
            const projected = [];
            for (const [x, y, units] of ring) {
                const z = units * height;
                const q = m[3] * x + m[7] * y + m[11] * z + m[15];
                if (q <= 0) { projected.length = 0; break; }
                const px = (m[0] * x + m[4] * y + m[8] * z + m[12]) / q * w * .5 + w * .5;
                const py = h * .5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q * h * .5;
                projected.push([px, py]);
                left = Math.min(left, px); right = Math.max(right, px);
                top = Math.min(top, py); bottom = Math.max(bottom, py);
            }
            if (projected.length >= 3)
                rings.push(projected);
        }
        cached = { rings, left, right, top, bottom };
        projectedRoofs.set(feature, cached);
    }
    if (point.x < cached.left || point.x > cached.right || point.y < cached.top || point.y > cached.bottom)
        return false;
    // The even-odd rule respects holes and disconnected polygons.
    let inside = false;
    for (const ring of cached.rings)
        if (inRing([point.x, point.y], ring))
            inside = !inside;
    return inside;
}
function pickingProjection() {
    const m = roofMatrix, canvas = $('map-roofs');
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!is3D || !m || !w || !h || !maplibregl.MercatorCoordinate)
        return null;
    const height = baseHeight(Math.max(2, Math.min(atlasPreviewActive ? 18 : 15, map.getZoom())));
    const signature = [w, h, height, ...m].join('|');
    if (signature !== pickingCamera) {
        pickingCamera = signature;
        projectedRoofs = new WeakMap();
    }
    return { m, w, h, height, view: map.getBounds() };
}
function hit(point) {
    if (!ready || !point)
        return;
    const nearby = [[point.x - 3, point.y - 3], [point.x + 3, point.y + 3]], regions = visibleRegions();
    const allowedPlaces = new Set(visiblePlaces().map(f => f.id));
    const place = map.queryRenderedFeatures(nearby, { layers: ['places-points', 'places-labels'] }).find(f => allowedPlaces.has(f.id));
    if (place)
        return place;
    const candidates = ['districts', 'states'].filter(source => regions[source].length);
    const rendered = (source, area) => {
        const allowed = new Set(regions[source].map(f => f.id));
        return map.queryRenderedFeatures(area, { layers: [`${source}-${is3D ? 'surface' : 'flat'}`] }).find(f => allowed.has(f.id));
    };
    for (const source of candidates) {
        const result = rendered(source, point);
        if (result)
            return result;
    }
    const ground = map.unproject?.(point), projection = pickingProjection();
    for (const source of candidates) {
        for (const feature of regions[source]) {
            const roofHit = roofContains(feature, point, projection);
            if (roofHit === true || (roofHit === null && ground && groundContains(feature, [ground.lng, ground.lat])))
                return { ...feature, source };
        }
    }
    // Small tolerance at shared edges, islands and extrusion sidewalls.
    for (const source of candidates) {
        const result = rendered(source, nearby);
        if (result)
            return result;
    }
}
