'use strict';
// --- Application startup and error handling ---
async function init() {
    bindControls();
    bindSidebar();
    updateUI();
    try {
        if (!window.maplibregl)
            throw new Error('The MapLibre library could not be loaded.');
        states = await loadStates();
        map = new maplibregl.Map({ container: 'map', style: { version: 8, glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf', sources: {}, layers: [], light: { anchor: 'viewport', color: '#fff3db', intensity: .45, position: [1.5, 210, 40] } }, center: [80, 23], zoom: 3.5, pitch: 0, maxPitch: 55, minZoom: 1, maxZoom: atlasPreviewActive ? 18 : 15, renderWorldCopies: false, maxBounds: [[32, -20], [130, 60]], interactive: true, dragPan: true, dragRotate: false, scrollZoom: true, doubleClickZoom: true, touchZoomRotate: true, keyboard: true, trackResize: false, attributionControl: false });
        lastMapWidth = map.getContainer().clientWidth;
        lastMapHeight = map.getContainer().clientHeight;
        $('map-attribution').open = false;
        map.once('load', () => {
            try {
                addRegionLayer('states', states, sourceName);
                addRegionLayer('districts', EMPTY, sourceName);
                addPlacesLayer();
                if (atlasPreviewActive) addRegionLayer('urban', EMPTY, 'SBM Urban / WB AMRUT municipal preview');
                map.addLayer({ id: 'roof-camera', type: 'custom', renderingMode: '2d', render(_gl, matrix) { roofMatrix = matrix; } });
                ready = true;
                initialDataPending = false;
                syncLayers();
                bindMapEvents();
                updateNationalLimits();
                if (new URLSearchParams(location.search).get('view') === 'explore') setMode('explore');
                else national();
                drawGrid();
                $('map-error').hidden = true;
            }
            catch (e) {
                showError(e);
            }
        });
        map.on('error', e => console.warn('MapLibre:', e.error));
        new ResizeObserver(() => { resizeMapNow(); }).observe($('map'));
    }
    catch (error) {
        showError(error);
    }
}
function showError(error) {
    initialDataPending = false;
    ready = false;
    if (!$('results').hidden) searchRegions();
    console.error(error);
    $('map-error').hidden = false;
    $('map-status').textContent = 'Boundary loading failed';
    $('error-message').textContent = error instanceof Error ? `${error.message}. Check your internet connection and WebGL support, then reload.` : 'Check your internet connection and WebGL support, then reload.';
}
init();
