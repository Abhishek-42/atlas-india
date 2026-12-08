'use strict';
// --- Interface controls and resizing ---
function toggleDimension() {
    if (!ready)
        return;
    is3D = !is3D;
    clearHover(true);
    $('dimension').textContent = is3D ? '3D' : '2D';
    $('dimension').setAttribute('aria-pressed', String(is3D));
    syncLayers();
    map.easeTo({ pitch: is3D ? (mode === 'explore' ? 32 : 28) : 0, duration: motion() / 2 });
}
