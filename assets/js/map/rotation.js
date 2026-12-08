'use strict';
let rotationDrag = null, rotationFrame = 0;
function rotationPivot() {
    const feature = selectedPlace || selectedDistrict || selectedState;
    if (!feature) return null;
    if (feature.geometry.type === 'Point') return feature.geometry.coordinates;
    const b = boundsOf([feature]);
    return [(b.getWest() + b.getEast()) / 2, (b.getSouth() + b.getNorth()) / 2];
}
function applyRotation() {
    rotationFrame = 0;
    if (!rotationDrag) return;
    const r = rotationDrag;
    const options = { bearing: r.bearing, pitch: is3D ? r.pitch : 0, duration: 0, animate: false };
    if (r.pivot) options.around = r.pivot;
    map.easeTo(options);
}
function bindRotation(canvas) {
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
        if (!ready || e.button !== 2 || e.pointerType === 'touch') return;
        e.preventDefault();
        map.stop();
        rotationDrag = { x: e.clientX, y: e.clientY, bearing: map.getBearing(), pitch: map.getPitch(), pivot: rotationPivot() };
    });
    window.addEventListener('pointermove', e => {
        const r = rotationDrag;
        if (!r) return;
        r.bearing += (e.clientX - r.x) * .12;
        r.pitch = Math.max(0, Math.min(55, r.pitch - (e.clientY - r.y) * .10));
        r.x = e.clientX; r.y = e.clientY;
        if (!rotationFrame) rotationFrame = requestAnimationFrame(applyRotation);
    });
    const end = () => {
        if (!rotationDrag) return;
        if (rotationFrame) { cancelAnimationFrame(rotationFrame); applyRotation(); }
        rotationDrag = null;
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
}
