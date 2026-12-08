'use strict';
// Cursor ownership is independent of camera animation and visual hover.
function setMapCursor(feature) {
    if (!map)
        return;
    const cursor = dragging ? 'grabbing' : feature ? 'pointer' : 'grab';
    const canvas = map.getCanvas();
    if (canvas.style.cursor !== cursor)
        canvas.style.cursor = cursor;
}
function hoverAt(point) {
    if (!ready)
        return;
    if (dragging || !point) {
        setMapCursor(null);
        return;
    }
    const feature = hit(point);
    setMapCursor(feature);
    // Wheel zoom changes the geometry beneath the cursor, not the mouse's
    // interaction mode. Defer visual hover effects until the camera settles.
    if (map.isMoving())
        return;
    if (!hoverEnabled()) {
        if (hover || glowTarget)
            clearHover(true);
        setSurfaceHover((is3D || mode === 'national') && feature && feature.source !== 'places' ? { source: feature.source, id: feature.id } : null);
        $('map-tooltip').hidden = true;
        return;
    }
    if (!feature) {
        if (hover)
            clearHover();
        return;
    }
    if (!hover || hover.source !== feature.source || hover.id !== feature.id) {
        clearHover(true);
        hover = { source: feature.source, id: feature.id };
        beginGlow(hover);
    }
    const tip = $('map-tooltip');
    tip.textContent = feature.properties.name;
    tip.hidden = false;
    tip.style.left = `${Math.max(5, Math.min(point.x + 14, map.getContainer().clientWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${Math.max(5, Math.min(point.y + 14, map.getContainer().clientHeight - tip.offsetHeight - 8))}px`;
}
