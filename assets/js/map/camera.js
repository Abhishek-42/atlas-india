'use strict';
// --- Camera and world-space grid ---
function boundsOf(features) {
    const bounds = new maplibregl.LngLatBounds();
    function walk(coords) {
        if (typeof coords[0] === 'number')
            bounds.extend(coords);
        else
            coords.forEach(walk);
    }
    features.forEach(f => walk(f.geometry.coordinates));
    return bounds;
}
// The zoom floor is always national, never tied to the selected region.
function cameraPadding() {
    const h = map.getContainer().clientHeight, w = map.getContainer().clientWidth;
    return { top: Math.min(82, h * .15), bottom: Math.min(52, h * .11), left: Math.min(38, w * .08), right: Math.min(50, w * .09) };
}
function updateNationalLimits() {
    if (!ready || !map.getContainer().clientWidth || !map.getContainer().clientHeight)
        return;
    nationalBounds = boundsOf(states.features);
    const camera = map.cameraForBounds(nationalBounds, { padding: cameraPadding(), maxZoom: 7, bearing: 0 });
    if (!camera || !Number.isFinite(camera.zoom))
        return;
    floor = Math.max(0, camera.zoom - .12);
    if (Math.abs((map.getMinZoom?.() ?? -1) - floor) > .015) map.setMinZoom(floor);
    updateZoomButtons();
}
function fit(features, national = false, animate = true) {
    if (!ready || !features.length)
        return;
    const camera = map.cameraForBounds(boundsOf(features), { padding: cameraPadding(), maxZoom: national ? 7 : 12, bearing: 0 });
    if (!camera || !Number.isFinite(camera.zoom))
        return;
    map.stop();
    map.easeTo({ center: camera.center, zoom: Math.max(floor, camera.zoom), bearing: 0, pitch: is3D ? (mode === 'explore' ? 32 : 28) : 0, duration: animate ? motion() : 0, easing: t => t * t * (3 - 2 * t) });
    updateZoomButtons();
}
