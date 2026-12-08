'use strict';
// --- Map layers and visibility ---
function updateZoomButtons() { if (!ready)
    return; $('zoom-out').disabled = map.getZoom() <= floor + .015; $('zoom-in').disabled = map.getZoom() >= map.getMaxZoom() - .015; }
// Stable, opaque 3D surfaces: only the camera zoom controls height.
const ROOF_STOPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
const baseHeight = (zoom, style = mode) => (style === 'explore' ? 10500 : 11500) * Math.pow(2, 4 - zoom);
function heightFor() {
    return ['interpolate', ['exponential', .5], ['zoom'], ...ROOF_STOPS.flatMap(z => [z, baseHeight(z)])];
}
const emphasis = ['number', ['feature-state', 'emphasis'], 0];
function addRegionLayer(id, data, attribution) {
    map.addSource(id, { type: 'geojson', data, attribution, ...(atlasPreviewActive ? { tolerance: 0, maxzoom: 18 } : {}) });
    map.addLayer({ id: `${id}-flat`, type: 'fill', source: id, paint: { 'fill-color': colorFor(true), 'fill-opacity': 1, 'fill-antialias': true } });
    map.addLayer({ id: `${id}-surface`, type: 'fill-extrusion', source: id, paint: { 'fill-extrusion-color': colorFor(false, true), 'fill-extrusion-height': heightFor(), 'fill-extrusion-height-transition': { duration: 0 }, 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true } });
    map.addLayer({ id: `${id}-outline`, type: 'line', source: id, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': PALETTES[mode].outline, 'line-width': id === 'states' ? 1 : .6, 'line-opacity': .8 } });
    // Only flat Explore mode displays these two boundary strokes.
    map.addLayer({ id: `${id}-glow`, type: 'line', source: id, filter: ['==', ['id'], -1], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#90f4da', 'line-width': 4.5, 'line-blur': 2.8, 'line-opacity': ['*', .62, emphasis] } });
    map.addLayer({ id: `${id}-rim`, type: 'line', source: id, filter: ['==', ['id'], -1], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#d1fff0', 'line-width': 1.45, 'line-opacity': ['*', .98, emphasis] } });
}
function addPlacesLayer() {
    map.addSource('places', { type: 'geojson', data: EMPTY, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' });
    const radius = ['match', ['get', 'kind'], 'city', 4, 2.7];
    map.addLayer({ id: 'places-points', type: 'circle', source: 'places', paint: { 'circle-radius': radius, 'circle-color': '#e1f4ec', 'circle-stroke-width': .9, 'circle-stroke-color': '#12333a', 'circle-opacity': 1, 'circle-stroke-opacity': 1 } });
    map.addLayer({ id: 'places-labels', type: 'symbol', source: 'places', layout: { 'text-field': ['get', 'name'], 'text-font': ['Open Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 10, 13], 'text-offset': [0, .8], 'text-anchor': 'top', 'text-allow-overlap': false, 'text-ignore-placement': false, 'symbol-sort-key': ['match', ['get', 'kind'], 'city', 0, 1] }, paint: { 'text-color': '#eef6ee', 'text-halo-color': '#10343a', 'text-halo-width': 1.4 } });
    // A soft ring behind the original dot; no second dot or translated geometry.
    map.addLayer({ id: 'places-halo', type: 'circle', source: 'places', filter: ['==', ['id'], -1], paint: { 'circle-radius': 8, 'circle-color': '#8debd2', 'circle-blur': .7, 'circle-opacity': ['*', .55, emphasis] } }, 'places-points');
}
// One shared visibility model for the renderer, hit testing and roof outlines.
const noFeatures = () => ['==', ['id'], -1];
function visibleRegions() {
    const hasDistricts = Boolean(selectedState && districts.features.length);
    if (mode === 'explore' && selectedState) {
        if (selectedPlace)
            return { states: [], districts: [] };
        if (selectedDistrict)
            return { states: [], districts: [selectedDistrict] };
        return hasDistricts ? { states: [], districts: districts.features } : { states: [selectedState], districts: [] };
    }
    return { states: hasDistricts ? states.features.filter(f => f.id !== selectedState.id) : states.features, districts: hasDistricts ? districts.features : [] };
}
function visiblePlaces() {
    if (mode !== 'explore' || !selectedState)
        return [];
    if (selectedPlace)
        return [selectedPlace];
    if (selectedDistrict)
        return places.features.filter(f => inFeature(f.geometry.coordinates, selectedDistrict));
    return places.features;
}
function idsFilter(features, all) {
    if (!features.length)
        return noFeatures();
    if (features.length === all.length)
        return null;
    return features.length === 1 ? ['==', ['id'], features[0].id] : ['in', ['id'], ['literal', features.map(f => f.id)]];
}
function setVisibility(id, visible) {
    for (const [suffix, show] of [['surface', is3D], ['flat', !is3D], ['outline', !is3D], ['glow', hoverEnabled()], ['rim', hoverEnabled()]])
        map.setLayoutProperty(`${id}-${suffix}`, 'visibility', visible && show ? 'visible' : 'none');
    map.setPaintProperty(`${id}-flat`, 'fill-opacity', is3D ? 0 : 1);
}
function syncLayers() {
    if (!ready)
        return;
    clearHover(true);
    const regions = visibleRegions();
    for (const id of ['states', 'districts']) {
        const features = regions[id], all = id === 'states' ? states.features : districts.features;
        const filter = idsFilter(features, all);
        for (const suffix of ['surface', 'flat', 'outline'])
            map.setFilter(`${id}-${suffix}`, filter);
        map.setPaintProperty(`${id}-surface`, 'fill-extrusion-color', colorFor(false, true));
        map.setPaintProperty(`${id}-surface`, 'fill-extrusion-height', heightFor());
        map.setPaintProperty(`${id}-flat`, 'fill-color', colorFor(true));
        map.setPaintProperty(`${id}-outline`, 'line-color', PALETTES[mode].outline);
        map.setPaintProperty(`${id}-outline`, 'line-width', mode === 'explore' ? (id === 'states' ? .95 : .6) : (id === 'states' ? 1.1 : .75));
        map.setPaintProperty(`${id}-outline`, 'line-opacity', mode === 'explore' ? .75 : .95);
        setVisibility(id, features.length > 0);
    }
    map.moveLayer('states-outline', 'places-points');
    for (const id of ['states-glow', 'districts-glow', 'states-rim', 'districts-rim'])
        map.moveLayer(id, 'places-halo');
    const shownPlaces = visiblePlaces(), placeFilter = idsFilter(shownPlaces, places.features);
    for (const id of ['places-points', 'places-labels']) {
        map.setFilter(id, placeFilter);
        map.setLayoutProperty(id, 'visibility', shownPlaces.length ? 'visible' : 'none');
    }
    map.setLayoutProperty('places-halo', 'visibility', hoverEnabled() && shownPlaces.length ? 'visible' : 'none');
    map.setLight?.({ anchor: 'viewport', color: mode === 'explore' ? '#d9f4f1' : '#fff1d6', intensity: .45, position: [1.5, 225, 38] });
    roofDirty = true;
    map.triggerRepaint?.();
}
