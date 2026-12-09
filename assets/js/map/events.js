'use strict';
function bindMapEvents() {
    const canvas = map.getCanvas();
    bindRotation(canvas);
    const canvasPoint = e => {
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        return x >= 0 && y >= 0 && x < r.width && y < r.height ? { x, y } : null;
    };
    setMapCursor(null);
    map.on('mousemove', e => { pointer = e.point; hoverAt(pointer); });
    canvas.addEventListener('mouseleave', () => { pointer = null; clearHover(); setMapCursor(null); });
    // Only a held mouse/pen button puts the cursor in dragging mode.
    // MapLibre camera events also fire during wheel zoom and animated flights.
    canvas.addEventListener('pointerdown', e => {
        if (e.pointerType === 'touch' || ![0, 1, 2].includes(e.button))
            return;
        pointer = canvasPoint(e);
        dragging = true;
        clearHover(true);
        setMapCursor(null);
    });
    const release = e => {
        if (!dragging || e.pointerType === 'touch' || (e.type === 'pointerup' && (e.buttons & 7)))
            return;
        dragging = false;
        pointer = e.type === 'pointerup' ? canvasPoint(e) : null;
        hoverAt(pointer);
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('blur', release);
    map.on('wheel', e => { if (e.point) pointer = e.point; hoverAt(pointer); });
    map.on('movestart', () => { if (!resizingMap) clearHover(true); });
    // Re-evaluate the feature beneath a stationary pointer after wheel zoom.
    map.on('moveend', () => {
        // Keep the center within the national extent, without trapping it in a state.
        if (nationalBounds && !panCorrecting && !resizingMap && !sidebarResizing && !rotationDrag) {
            const c = map.getCenter(), lng = Math.max(nationalBounds.getWest() - 1, Math.min(nationalBounds.getEast() + 1, c.lng)), lat = Math.max(nationalBounds.getSouth() - 1, Math.min(nationalBounds.getNorth() + 1, c.lat));
            if (Math.abs(c.lng - lng) > .001 || Math.abs(c.lat - lat) > .001) {
                panCorrecting = true;
                map.easeTo({ center: [lng, lat], duration: motion() / 4 });
                return;
            }
        }
        panCorrecting = false;
        if (!resizingMap && !sidebarResizing) hoverAt(pointer);
    });
    map.on('idle', () => { if (!map.isMoving() && !dragging && !sidebarResizing && !resizingMap)
        hoverAt(pointer); });
    map.on('render', () => {
        drawGrid();
        drawRoofs();
        // The camera has now rendered its new geometry. Keep the cursor
        // accurate under a stationary mouse throughout scrolling or panning.
        if (pointer && !dragging && map.isMoving() && !sidebarResizing)
            hoverAt(pointer);
    });
    map.on('zoom', updateZoomButtons);
    map.on('click', e => {
        const feature = hit(e.point);
        if (!feature)
            return;
        if (feature.source === 'urban') {
            const original = urbanData.features.find(f => f.id === feature.id);
            if (original) chooseUrban(original);
            return;
        }
        if (feature.source === 'places') {
            const original = places.features.find(f => f.id === feature.id);
            if (original)
                choosePlace(original);
            return;
        }
        const list = feature.source === 'districts' ? districts.features : states.features;
        const original = list.find(f => f.id === feature.id);
        if (original)
            feature.source === 'districts' ? chooseDistrict(original) : chooseState(original);
    });
}
