'use strict';
// India Geo Atlas v1.0 — approved map behavior from V7.
// Data providers and application state.
const DATA_MODULES = [
    'https://esm.sh/vardhan-maps@0.21.0/data',
    'https://cdn.jsdelivr.net/npm/vardhan-maps@0.21.0/data/+esm'
];
const FALLBACK_STATES = 'https://static.geodataviewer.com/datasets/india-states.geojson';
const EMPTY = { type: 'FeatureCollection', features: [] };
const NATIONAL_STATS = [
    ['1.21B', 'Population · 2011'],
    ['641K', 'Villages, approximately · 2011'],
    ['7,933', 'Towns · 2011']
];
const $ = id => document.getElementById(id);
const motion = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1000;
let map, states = EMPTY, districts = EMPTY;
let selectedState = null, selectedDistrict = null, selectedPlace = null, hover = null;
let is3D = false, ready = false, requestId = 0, districtError = '';
let sourceName = 'Boundary provider not loaded';
let mode = 'national', places = EMPTY, placeError = '', districtSource = '', cityController;
let floor = 2, resizeTimer, nationalBounds, gridSignature = "";
let sidebarResizing = false, resizingMap = false, lastMapWidth = 0, lastMapHeight = 0;
let surfaceHover = null;
let pointer = null, dragging = false, hoverFrame = 0, glowTarget = null, glowProgress = 0, panCorrecting = false;
const districtCache = new Map(), cityCache = new Map(), districtRequests = new Map();
let districtsPending = false, placesPending = false, initialDataPending = true;
const collection = features => ({ type: 'FeatureCollection', features });
const key = name => String(name).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const slug = name => ({ 'orissa': 'odisha', 'uttaranchal': 'uttarakhand', 'nctofdelhi': 'delhi', 'andamannicobarislands': 'andaman-and-nicobar-islands', 'dadraandnagarhavelianddamananddiu': 'dadra-and-nagar-haveli-and-daman-and-diu' }[key(name)] || name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
const PALETTES = { national: { selected: '#efd6a3', hover: '#e3c48e', outline: '#31404d', shades: ['#a89570', '#b6a17a', '#8e805f', '#c2ac81', '#a08e6c'] }, explore: { selected: '#548d89', hover: '#72aaa2', outline: '#83b6b3', shades: ['#37636b', '#47787a', '#2e5965', '#508481', '#3b6e75'] } };
// --- Map styling ---
function hoverEnabled() { return mode === 'explore' && !is3D; }
function colorFor(interactive = false, surface = false) {
    const p = PALETTES[mode];
    const shades = ['match', ['get', 'shadeIndex'], 0, p.shades[0], 1, p.shades[1], 2, p.shades[2], 3, p.shades[3], p.shades[4]];
    const base = ['case', ['boolean', ['feature-state', 'selected'], false], p.selected, shades];
    // A small colour-only response in 3D; no glow, height change or additional geometry.
    if (surface)
        return ['interpolate', ['linear'], ['case', ['boolean', ['feature-state', 'hover3D'], false], .24, 0], 0, base, 1, p.hover];
    if (interactive && mode === 'national')
        return ['interpolate', ['linear'], ['case', ['boolean', ['feature-state', 'hover3D'], false], .65, 0], 0, base, 1, p.hover];
    return interactive && hoverEnabled() ? ['interpolate', ['linear'], ['number', ['feature-state', 'emphasis'], 0], 0, base, 1, p.hover] : base;
}
// --- Geographical data and provider fallbacks ---
function withDeadline(task, ms = 14000) {
    let timer;
    return Promise.race([task, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Data request timed out')), ms); })]).finally(() => clearTimeout(timer));
}
async function fetchJSON(url, signal) {
    const r = await fetch(url, { signal: signal || AbortSignal.timeout(16000) });
    if (!r.ok)
        throw new Error(`HTTP ${r.status}`);
    return r.json();
}
function getDistricts(feature) {
    const k = key(feature.properties.name);
    if (districtCache.has(k)) return Promise.resolve(districtCache.get(k));
    if (!districtRequests.has(k)) {
        const task = fetchDistricts(feature).finally(() => districtRequests.delete(k));
        districtRequests.set(k, task);
    }
    return districtRequests.get(k);
}
async function fetchDistricts(feature) {
    const name = feature.properties.name, k = key(name);
    if (districtCache.has(k))
        return districtCache.get(k);
    for (const url of DATA_MODULES) {
        try {
            const mod = await withDeadline(import(url));
            const data = normalize(await withDeadline(mod.loadDistricts(name)));
            if (!data.features.length)
                throw new Error('Empty district layer');
            const result = { data, source: 'Vardhan Maps' };
            districtCache.set(k, result);
            return result;
        }
        catch (e) {
            console.warn('District module:', e);
        }
    }
    // Independent per-state dataset; older community snapshot may differ from current administration.
    for (const url of [`https://cdn.jsdelivr.net/gh/udit-001/india-maps-data@2884453/geojson/states/${slug(name)}.geojson`, `https://raw.githubusercontent.com/udit-001/india-maps-data/2884453/geojson/states/${slug(name)}.geojson`]) {
        try {
            const data = normalize(await fetchJSON(url));
            if (!data.features.length)
                throw new Error('Empty district layer');
            const result = { data, source: 'India Maps Data · community snapshot' };
            districtCache.set(k, result);
            return result;
        }
        catch (e) {
            console.warn('District fallback:', e);
        }
    }
    throw new Error('District boundaries unavailable');
}
function inRing(point, ring) {
    let inside = false;
    const [x, y] = point;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = ring[i], [c, d] = ring[j];
        if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a)
            inside = !inside;
    }
    return inside;
}
function inFeature(point, f) {
    const g = f.geometry;
    const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    return polygons.some(p => inRing(point, p[0]) && !p.slice(1).some(r => inRing(point, r)));
}
async function getPlaces(feature, signal) {
    const k = key(feature.properties.name);
    if (cityCache.has(k))
        return cityCache.get(k);
    const b = boundsOf([feature]);
    const bbox = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(n => n.toFixed(5)).join(',');
    const query = `[out:json][timeout:20];node["place"~"^(city|town)$"]["name"](${bbox});out body;`;
    let last;
    for (const endpoint of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']) {
        try {
            const response = await fetch(`${endpoint}?data=${encodeURIComponent(query)}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(24000)]) });
            if (!response.ok)
                throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (!Array.isArray(data.elements))
                throw new Error('Invalid places response');
            const seen = new Set();
            const features = data.elements.filter(e => e.tags?.name && Number.isFinite(e.lon) && Number.isFinite(e.lat) && inFeature([e.lon, e.lat], feature)).filter(e => { const k = String(e.id); if (seen.has(k))
                return false; seen.add(k); return true; }).map(e => ({ type: 'Feature', id: e.id, geometry: { type: 'Point', coordinates: [e.lon, e.lat] }, properties: { name: e.tags['name:en'] || e.tags.name, kind: e.tags.place } }));
            const result = collection(features);
            cityCache.set(k, result);
            return result;
        }
        catch (e) {
            if (signal.aborted)
                throw e;
            last = e;
        }
    }
    throw last || new Error('City service unavailable');
}
function normalize(collection) {
    if (!collection || !Array.isArray(collection.features))
        throw new Error('Invalid boundary dataset');
    return { type: 'FeatureCollection', features: collection.features
            .filter(f => f.geometry && ['Polygon', 'MultiPolygon'].includes(f.geometry.type))
            .map((f, i) => {
            const p = f.properties || {};
            const name = p.name || p.shapeName || p.name_en || p.DISTRICT || p.DIST_NAME || p.district_name || p.district || p.dtname || p.District || p.ST_NM || p.STATE || p.stname || 'Unnamed region';
            return { ...f, id: i + 1, properties: { ...p, name, shadeIndex: (i + 1) % 5 } };
        }) };
}
async function loadStates() {
    for (const url of DATA_MODULES) {
        try {
            const mod = await withDeadline(import(url));
            const data = normalize(mod.states);
            if (data.features.length < 30)
                throw new Error('Incomplete state layer');
            sourceName = 'Vardhan Maps / OpenStreetMap contributors (ODbL)';
            return data;
        }
        catch (error) {
            console.warn('Boundary provider unavailable:', error);
        }
    }
    const data = normalize(await fetchJSON(FALLBACK_STATES));
    if (!data.features.length)
        throw new Error('Empty state boundary layer');
    sourceName = 'DataMeet / geoBoundaries via GeoDataViewer (CC BY 2.5 India; fallback snapshot)';
    return data;
}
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
// --- Map layers and visibility ---
function updateZoomButtons() { if (!ready)
    return; $('zoom-out').disabled = map.getZoom() <= floor + .015; $('zoom-in').disabled = map.getZoom() >= map.getMaxZoom() - .015; }
// Stable, opaque 3D surfaces: only the camera zoom controls height.
const ROOF_STOPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
const baseHeight = (zoom, style = mode) => (style === 'explore' ? 10500 : 11500) * Math.pow(2, 4 - zoom);
function heightFor() {
    return ['interpolate', ['exponential', .5], ['zoom'], ...ROOF_STOPS.flatMap(z => [z, baseHeight(z)])];
}
const emphasis = ['number', ['feature-state', 'emphasis'], 0];
function addRegionLayer(id, data, attribution) {
    map.addSource(id, { type: 'geojson', data, attribution });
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
    const height = baseHeight(Math.max(2, Math.min(15, zoom))), view = map.getBounds();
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
        ctx.lineWidth = source === 'states' ? 1.25 : .85;
        for (const feature of features) {
            if (roofVisible(feature, view))
                ctx.stroke(path(feature, height));
        }
    }
}
// --- Navigation and pointer interactions ---
function setMode(next) {
    if (next === mode && ready)
        return;
    clearHover(true);
    mode = next;
    document.querySelector('.atlas').dataset.mode = next;
    $('national').classList.toggle('nav-active', next === 'national');
    $('explore-nav').classList.toggle('nav-active', next === 'explore');
    $('national').setAttribute('aria-current', next === 'national' ? 'page' : 'false');
    $('explore-nav').setAttribute('aria-current', next === 'explore' ? 'page' : 'false');
    is3D = false;
    $('dimension').textContent = is3D ? '3D' : '2D';
    $('dimension').setAttribute('aria-pressed', String(is3D));
    $('layer-title').textContent = next === 'explore' ? 'DETAILED EXPLORATION' : 'ADMINISTRATIVE GEOGRAPHY';
    $('legend-region').textContent = next === 'explore' ? 'Administrative boundary' : 'Administrative region';
    national();
}
// Glow and tooltips remain exclusive to 2D Explore.
// 3D uses only a subtle colour change on the existing solid surface.
function glowLayers(target) {
    return target.source === 'places' ? ['places-halo'] : [`${target.source}-glow`, `${target.source}-rim`];
}
function resetGlow() {
    cancelAnimationFrame(hoverFrame);
    if (glowTarget && ready) {
        map.setFeatureState(glowTarget, { emphasis: 0 });
        for (const layer of glowLayers(glowTarget))
            map.setFilter(layer, ['==', ['id'], -1]);
    }
    glowTarget = null;
    glowProgress = 0;
}
function animateGlow(on) {
    cancelAnimationFrame(hoverFrame);
    const target = glowTarget;
    if (!target)
        return;
    const from = glowProgress, to = on ? 1 : 0, start = performance.now(), duration = motion() ? 150 : 0;
    const tick = now => {
        if (!hoverEnabled() || glowTarget !== target) {
            resetGlow();
            return;
        }
        const t = duration ? Math.min(1, (now - start) / duration) : 1;
        glowProgress = from + (to - from) * (1 - Math.pow(1 - t, 3));
        map.setFeatureState(target, { emphasis: glowProgress });
        if (t < 1)
            hoverFrame = requestAnimationFrame(tick);
        else if (!on)
            resetGlow();
    };
    if (duration)
        hoverFrame = requestAnimationFrame(tick);
    else
        tick(start);
}
function beginGlow(target) {
    resetGlow();
    if (!hoverEnabled())
        return;
    glowTarget = target;
    for (const layer of glowLayers(target))
        map.setFilter(layer, ['==', ['id'], target.id]);
    animateGlow(true);
}
function setSurfaceHover(target) {
    if (surfaceHover?.source === target?.source && surfaceHover?.id === target?.id)
        return;
    if (surfaceHover && ready)
        map.setFeatureState(surfaceHover, { hover3D: false });
    surfaceHover = target;
    if (target && ready)
        map.setFeatureState(target, { hover3D: true });
}
function clearHover(immediate = false) {
    setSurfaceHover(null);
    hover = null;
    $('map-tooltip').hidden = true;
    if (immediate || !hoverEnabled())
        resetGlow();
    else if (glowTarget)
        animateGlow(false);
}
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
    const height = baseHeight(Math.max(2, Math.min(15, map.getZoom())));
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
// --- Selection and sidebar state ---
function choosePlace(feature) {
    if (!ready || mode !== 'explore' || !selectedState)
        return;
    // Search may select a settlement outside the currently focused district.
    // Clear that district so the Back action returns to the correct parent.
    if (selectedDistrict && !inFeature(feature.geometry.coordinates, selectedDistrict)) {
        map.setFeatureState({ source: 'districts', id: selectedDistrict.id }, { selected: false });
        selectedDistrict = null;
    }
    selectedPlace = feature;
    syncLayers();
    updateUI();
    showPlace(feature);
    status();
    map.easeTo({ center: feature.geometry.coordinates, zoom: Math.max(map.getZoom(), 9), duration: motion() });
}
function showPlace(feature) {
    const p = feature.properties, [lon, lat] = feature.geometry.coordinates;
    $('place-type').textContent = String(p.kind || 'place').toUpperCase();
    $('place-name').textContent = p.name;
    $('place-coordinates').textContent = `${lat.toFixed(4)}° N · ${lon.toFixed(4)}° E · OpenStreetMap`;
    $('place-card').hidden = false;
}
function showStats(rows, note) {
    $('stats').replaceChildren(...rows.map(([value, label]) => {
        const item = document.createElement('div');
        item.className = 'stat';
        const number = document.createElement('div');
        number.className = 'stat-value';
        number.textContent = value;
        const text = document.createElement('div');
        text.className = 'stat-label';
        text.textContent = label;
        item.append(number, text);
        return item;
    }));
    $('stats-note').textContent = note;
}
function updateUI() {
    const name = selectedPlace?.properties.name || selectedDistrict?.properties.name || selectedState?.properties.name || 'India';
    const title = $('region-title');
    const titleChanged = title.textContent !== name + '.';
    if (titleChanged) {
        title.textContent = name;
        const dot = document.createElement('span');
        dot.textContent = '.';
        title.append(dot);
    }
    title.classList.toggle('long', name.length > 6);
    title.style.fontSize = '';
    fitTitle();
    const panel = document.querySelector('.intro-content');
    if (titleChanged) {
        panel.classList.remove('refresh');
        void panel.offsetWidth;
        panel.classList.add('refresh');
    }
    $('breadcrumb').textContent = selectedPlace ? `INDIA / ${selectedState.properties.name.toUpperCase()} / ${String(selectedPlace.properties.kind || 'place').toUpperCase()}` : selectedDistrict ? `INDIA / ${selectedState.properties.name.toUpperCase()} / DISTRICT` : selectedState ? 'INDIA / STATE & TERRITORY' : 'SOUTH ASIA / NATIONAL ATLAS';
    $('description').textContent = mode === 'explore' && !selectedState ? 'Select a state to isolate its districts and mapped cities. Use Back to return to India.' : selectedPlace ? 'Mapped settlement location. A verified city or town boundary has not been imported.' : selectedDistrict ? `Explore the geographical boundary of ${name}. Settlement and demographic records will be connected after the data import.` : selectedState ? `Discover the administrative geography of ${name}. Select a district on the map to explore further.` : 'A geographical portrait of a nation. Explore its states, districts and the places that connect them.';
    $('stats-title').textContent = selectedPlace ? 'Settlement overview.' : selectedDistrict ? 'District overview.' : selectedState ? 'Regional overview.' : 'The nation in numbers.';
    $('level-label').textContent = selectedPlace ? 'SETTLEMENT FOCUS' : selectedDistrict ? 'DISTRICT FOCUS' : selectedState ? 'REGIONAL BOUNDARIES' : 'STATE BOUNDARIES';
    $('back').hidden = !selectedState;
    $('back').textContent = selectedPlace ? '←  Back to ' + (selectedDistrict || selectedState).properties.name : selectedDistrict ? '←  Back to ' + selectedState.properties.name : '←  Back to India';
    document.querySelectorAll('.city-key,.city-key-text').forEach(el => el.hidden = !(mode === 'explore' && selectedState));
    if (selectedPlace)
        showStats([['—', 'Population · not imported'], ['—', 'Area · not imported']], 'OpenStreetMap location only. Boundary not available.');
    else if (selectedDistrict)
        showStats([['—', 'Population · not imported'], ['—', 'Villages · not imported'], ['—', 'Towns · not imported']], 'No demographic records imported for this district.');
    else if (selectedState)
        showStats([[districts.features.length ? String(districts.features.length) : '—', 'District boundaries loaded'], ['—', 'Population · not imported'], [mode === 'explore' && places.features.length ? String(places.features.length) : '—', mode === 'explore' ? 'Mapped cities & towns' : 'Settlements · not imported']], [districtError || districtSource || 'District data loading', mode === 'explore' ? (placeError || 'OpenStreetMap places; not a complete census directory.') : 'Census figures not yet imported.'].filter(Boolean).join(' · '));
    else
        showStats(NATIONAL_STATS, 'Historical baseline · Census of India, 2011');
    // Refresh an open search after an asynchronous data update or reset.
    if (!$('results').hidden)
        searchRegions();
}
function resetPlaces() { if (cityController)
    cityController.abort(); cityController = null; placesPending = false; map.removeFeatureState({ source: 'places' }); places = EMPTY; placeError = ''; $('place-card').hidden = true; map.getSource('places').setData(EMPTY); }
function updateAttribution() {
    const node = $('attribution-text');
    node.replaceChildren();
    const add = (label, href) => {
        if (node.childNodes.length) node.append(document.createTextNode(' · '));
        const a = document.createElement('a'); a.textContent = label; a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; node.append(a);
    };
    add(sourceName, sourceName.startsWith('Vardhan') ? 'https://github.com/Vardhan-Systems/vardhan-maps' : 'https://geodataviewer.com/datasets/boundaries/india-states-boundaries/');
    if (districtSource.startsWith('India Maps Data')) add(districtSource, 'https://github.com/udit-001/india-maps-data');
    add('© OpenStreetMap contributors (ODbL)', 'https://www.openstreetmap.org/copyright');
}
function status() {
    updateAttribution();
    if (!selectedState)
        return;
    if (selectedPlace) {
        $('map-status').textContent = 'Settlement location · boundary not imported';
        return;
    }
    if (selectedDistrict && mode === 'explore') {
        $('map-status').textContent = 'Isolated district · ' + visiblePlaces().length + ' mapped cities & towns';
        return;
    }
    const d = districts.features.length ? `${districts.features.length} districts` : districtError || 'Loading districts…';
    const c = mode === 'explore' ? (places.features.length ? `${places.features.length} cities & towns` : placeError || 'Loading places…') : '';
    $('map-status').textContent = [d, c].filter(Boolean).join(' · ');
}
function waitForDistrictSource(seq) {
    if (!map.isSourceLoaded || map.isSourceLoaded('districts')) return Promise.resolve(true);
    return new Promise(resolve => {
        const finish = value => { clearTimeout(timer); map.off('sourcedata', check); resolve(value); };
        const check = e => { if (seq !== requestId) finish(false); else if (e.sourceId === 'districts' && map.isSourceLoaded('districts')) finish(true); };
        const timer = setTimeout(() => finish(seq === requestId && map.isSourceLoaded('districts')), 8000);
        map.on('sourcedata', check);
    });
}
async function chooseState(feature) {
    if (!ready)
        return;
    if (selectedState?.id === feature.id && !selectedDistrict && !selectedPlace && !districtError && placeError !== 'City service unavailable')
        return;
    const seq = ++requestId;
    clearHover(true);
    resetPlaces();
    if (selectedState)
        map.setFeatureState({ source: 'states', id: selectedState.id }, { selected: false });
    selectedState = feature;
    selectedDistrict = null;
    selectedPlace = null;
    districts = EMPTY;
    districtError = '';
    districtSource = '';
    districtsPending = true;
    placesPending = mode === 'explore';
    map.getSource('districts').setData(EMPTY);
    map.removeFeatureState({ source: 'districts' });
    map.setFeatureState({ source: 'states', id: feature.id }, { selected: true });
    syncLayers();
    updateUI();
    fit([feature]);
    status();
    if (mode === 'explore') {
        cityController = new AbortController();
        getPlaces(feature, cityController.signal).then(data => { if (seq !== requestId)
            return; placesPending = false; places = data; placeError = data.features.length ? '' : 'No mapped cities/towns returned'; map.getSource('places').setData(data); syncLayers(); updateUI(); status(); }).catch(e => { if (seq !== requestId)
            return; placesPending = false; placeError = 'City service unavailable'; updateUI(); status(); console.warn(e); });
    }
    try {
        const { data, source } = await getDistricts(feature);
        if (seq !== requestId)
            return;
        map.getSource('districts').setData(data);
        const loaded = await waitForDistrictSource(seq);
        if (seq !== requestId) return;
        if (!loaded) throw new Error('District rendering timed out');
        districtsPending = false;
        districts = data;
        districtSource = source;
        syncLayers();
        updateUI();
        status();
    }
    catch (e) {
        if (seq !== requestId)
            return;
        districtsPending = false;
        districtError = 'District boundaries unavailable';
        updateUI();
        status();
        console.warn(e);
    }
}
function chooseDistrict(feature) {
    if (!ready)
        return;
    if (selectedDistrict)
        map.setFeatureState({ source: 'districts', id: selectedDistrict.id }, { selected: false });
    selectedDistrict = feature;
    selectedPlace = null;
    $('place-card').hidden = true;
    map.setFeatureState({ source: 'districts', id: feature.id }, { selected: true });
    syncLayers();
    updateUI();
    fit([feature]);
    status();
}
function national() {
    ++requestId;
    if (!ready)
        return;
    clearHover(true);
    resetPlaces();
    map.removeFeatureState({ source: 'states' });
    map.removeFeatureState({ source: 'districts' });
    selectedState = selectedDistrict = selectedPlace = null;
    districtsPending = placesPending = false;
    districts = EMPTY;
    districtError = '';
    districtSource = '';
    map.getSource('districts').setData(EMPTY);
    syncLayers();
    updateUI();
    fit(states.features, true);
    updateAttribution();
    $('map-status').textContent = `${states.features.length} regions loaded · ${mode === 'explore' ? 'Select a state to explore' : 'Select a region to explore'}`;
}
function back() {
    if (selectedPlace) {
        selectedPlace = null;
        $('place-card').hidden = true;
        syncLayers();
        updateUI();
        fit([selectedDistrict || selectedState]);
        status();
    }
    else if (selectedDistrict) {
        map.setFeatureState({ source: 'districts', id: selectedDistrict.id }, { selected: false });
        selectedDistrict = null;
        $('place-card').hidden = true;
        syncLayers();
        updateUI();
        fit([selectedState]);
        status();
    }
    else
        national();
}
// --- Directory, sources and search ---
function regionButton(feature, action, suffix = '') {
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('span');
    name.textContent = feature.properties.name;
    const arrow = document.createElement('span');
    arrow.textContent = suffix || '↗';
    button.append(name, arrow);
    button.addEventListener('click', action);
    return button;
}
function browseRegions() {
    const drawer = $('drawer');
    $('drawer-title').textContent = 'States & territories';
    const list = document.createElement('div');
    list.className = 'region-list';
    const items = states.features;
    [...items].sort((a, b) => a.properties.name.localeCompare(b.properties.name)).forEach(feature => list.append(regionButton(feature, () => { drawer.close(); chooseState(feature); })));
    if (!items.length)
        list.textContent = 'Boundary data has not loaded yet.';
    $('drawer-content').replaceChildren(list);
    if (!drawer.open)
        drawer.showModal();
}
function showSources() {
    $('drawer-title').textContent = 'Sources & methodology';
    const content = $('drawer-content');
    content.replaceChildren();
    for (const [text, url, label] of [
        ['National figures: Census 2011 historical totals, summarized by the Press Information Bureau.', 'https://www.pib.gov.in/PressNoteDetails.aspx?ModuleId=3&NoteId=154867&id=154867&lang=2&reg=48', 'Census 2011 summary'],
        [`Boundary provider: ${sourceName}. The displayed geometry is a community approximation, not an official survey-grade map.`, 'https://github.com/Vardhan-Systems/vardhan-maps', 'Boundary project'],
        ['Alternative state boundary source, used only if the primary provider fails.', 'https://geodataviewer.com/datasets/boundaries/india-states-boundaries/', 'Fallback dataset'],
        ['District fallback: India Maps Data community snapshot (check accuracy and redistribution rights before production).', 'https://github.com/udit-001/india-maps-data', 'District fallback'],
        ['City and town locations: OpenStreetMap contributors, ODbL.', 'https://www.openstreetmap.org/copyright', 'OpenStreetMap'],
        ['Explore shows community district boundaries and OpenStreetMap city/town points on demand. Coverage is incomplete. 3D height is illustrative, not elevation or population. No settlement database is connected yet.', 'https://censusindia.gov.in/census.website/data/census-tables', 'Official Census tables']
    ]) {
        const p = document.createElement('p');
        p.textContent = text + ' ';
        const a = document.createElement('a');
        a.href = url;
        a.textContent = label;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        p.append(a);
        content.append(p);
    }
    if (!$('drawer').open)
        $('drawer').showModal();
}
let searchScope = 'all', searchTimer = 0;
const searchCache = new WeakMap();
const searchKey = value => String(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function indexed(data, type) {
    if (!searchCache.has(data)) searchCache.set(data, new Map());
    const types = searchCache.get(data);
    if (!types.has(type)) types.set(type, data.features.map(feature => ({ feature, type, name: searchKey(feature.properties.name) })));
    return types.get(type);
}
function searchMessage(text, loading = false) {
    const p = document.createElement('p');
    p.className = loading ? 'search-progress' : 'search-message';
    if (loading) { const spinner = document.createElement('span'); spinner.className = 'search-spinner'; spinner.setAttribute('aria-hidden', 'true'); p.append(spinner); }
    p.append(document.createTextNode(text));
    $('results').append(p);
}
function searchEntries() {
    const entries = indexed(states, 'state');
    if (searchScope === 'state') return entries;
    const parent = selectedState;
    const scoped = searchScope === 'selected';
    const result = searchScope === 'district' || searchScope === 'place' ? [] : [...entries];
    for (const state of scoped ? (parent ? [parent] : []) : states.features) {
        const current = parent?.id === state.id;
        const k = key(state.properties.name);
        const d = current ? districts : districtCache.get(k)?.data;
        const c = current && places !== EMPTY ? places : cityCache.get(k);
        if (d && searchScope !== 'place') for (const entry of indexed(d, 'district')) result.push({...entry, parent: state});
        if (c && searchScope !== 'district') for (const entry of indexed(c, 'place')) result.push({...entry, parent: state});
    }
    if (!scoped) return result;
    return result.filter(({feature, type}) => selectedPlace ? type === 'place' && feature.id === selectedPlace.id : selectedDistrict ? (type === 'district' && feature.id === selectedDistrict.id) || (type === 'place' && inFeature(feature.geometry.coordinates, selectedDistrict)) : type !== 'state' || feature.id === parent?.id);
}
async function selectSearchEntry(entry) {
    const {feature, type, parent} = entry;
    $('search').value = ''; closeSearch();
    if (type === 'state') return chooseState(feature);
    if (type === 'place' && mode !== 'explore') setMode('explore');
    if (selectedState?.id !== parent.id) await chooseState(parent);
    if (selectedState?.id !== parent.id) return;
    if (type === 'district') {
        const target = districts.features.find(f => f.id === feature.id && f.properties.name === feature.properties.name);
        if (target) chooseDistrict(target);
    } else {
        // A cached settlement is already available even if the city layer is still loading.
        const cached = cityCache.get(key(parent.properties.name));
        if (cached && places === EMPTY) { places = cached; map.getSource('places').setData(cached); syncLayers(); }
        choosePlace(feature);
    }
}
function searchRegions() {
    clearTimeout(searchTimer);
    const input = $('search'), results = $('results'), q = searchKey(input.value.trim());
    $('search-panel').hidden = false;
    input.setAttribute('aria-expanded', 'true');
    results.replaceChildren(); results.hidden = false;
    if (!q) { searchMessage('Type a name to search geographical data.'); return; }
    if (searchScope === 'selected' && !selectedState) { searchMessage('Select a region first.'); return; }
    const matches = searchEntries().filter(entry => entry.name.includes(q)).sort((a,b) => Number(b.name === q) - Number(a.name === q) || Number(b.name.startsWith(q)) - Number(a.name.startsWith(q)) || a.name.localeCompare(b.name)).slice(0,12);
    matches.forEach(entry => { const {feature, type, parent} = entry; results.append(regionButton(feature, () => selectSearchEntry(entry), type === 'state' ? 'State / UT' : `${type === 'district' ? 'District' : 'City / town'} · ${parent.properties.name}`)); });
    const needsDistricts = searchScope !== 'state' && searchScope !== 'place';
    const needsPlaces = searchScope !== 'state' && searchScope !== 'district';
    const pending = initialDataPending || (needsDistricts && districtsPending) || (needsPlaces && placesPending);
    if (pending) { searchMessage(matches.length ? 'Searching additional records…' : 'Searching…', true); return; }
    if (!ready) { searchMessage('Map data could not be loaded. Reload to retry.'); return; }
    if ((needsDistricts && districtError) || (needsPlaces && placeError === 'City service unavailable')) {
        searchMessage('Some data could not be retrieved. Results may be incomplete. Reselect the region to retry.'); return;
    }
    if (!matches.length) {
        if (searchScope === 'state') searchMessage('No matching state or territory.');
        else searchMessage('No match in available records. Other regions may not be loaded yet. Select a state in Explore to load its districts and cities.');
    }
}
function closeSearch() { clearTimeout(searchTimer); $('search-panel').hidden = true; $('results').hidden = true; $('search').setAttribute('aria-expanded', 'false'); }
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
function fitTitle() {
    const title = $('region-title');
    if (!title || !title.clientWidth)
        return;
    title.style.fontSize = '';
    const base = parseFloat(getComputedStyle(title).fontSize) || 48;
    const ctx = fitTitle.ctx || (fitTitle.ctx = document.createElement('canvas').getContext('2d'));
    if (!ctx)
        return;
    const style = getComputedStyle(title), words = title.textContent.trim().split(/\s+/);
    ctx.font = `${style.fontWeight} ${base}px ${style.fontFamily}`;
    const widest = Math.max(...words.map(word => ctx.measureText(word).width));
    if (widest > title.clientWidth - 2)
        title.style.fontSize = `${Math.max(17, Math.floor(base * (title.clientWidth - 2) / widest))}px`;
}
function resizeMapNow() {
    if (!map) return;
    const container = map.getContainer(), w = container.clientWidth, h = container.clientHeight;
    if (!w || !h || (w === lastMapWidth && h === lastMapHeight)) return;
    lastMapWidth = w; lastMapHeight = h;
    resizingMap = true;
    try {
        map.resize();
        roofDirty = true;
        if (ready && map.redraw) map.redraw();
        else { drawGrid(); map.triggerRepaint?.(); }
    }
    finally { resizingMap = false; }
    if (!sidebarResizing) { clearTimeout(resizeTimer); resizeTimer = setTimeout(updateNationalLimits, 120); }
}
function bindSidebar() {
    const handle = $('sidebar-resizer'), layout = document.querySelector('.composition');
    let width = Math.min(310, Math.max(220, window.innerWidth * .22)), active = false;
    const limits = () => ({ min: 220, max: Math.max(220, Math.min(480, layout.clientWidth - 420, layout.clientWidth * .48)) });
    const setWidth = value => {
        const { min, max } = limits();
        width = Math.round(Math.max(min, Math.min(max, value)));
        layout.style.setProperty('--sidebar-width', `${width}px`);
        handle.setAttribute('aria-valuemin', min);
        handle.setAttribute('aria-valuemax', max);
        handle.setAttribute('aria-valuenow', width);
        fitTitle();
        resizeMapNow();
    };
    setWidth(width);
    let resizeFrame = 0, pendingWidth = width;
    handle.addEventListener('pointerdown', e => { if (e.button !== 0)
        return; active = true; sidebarResizing = true; clearTimeout(resizeTimer); map?.stop(); clearHover(true); handle.setPointerCapture(e.pointerId); layout.classList.add('resizing'); document.body.classList.add('sidebar-dragging'); e.preventDefault(); });
    handle.addEventListener('pointermove', e => { if (!active) return;
        pendingWidth = e.clientX - layout.getBoundingClientRect().left;
        if (!resizeFrame) resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; setWidth(pendingWidth); });
    });
    const end = () => { if (!active) return; if (resizeFrame) { cancelAnimationFrame(resizeFrame); resizeFrame = 0; setWidth(pendingWidth); } active = false; sidebarResizing = false; layout.classList.remove('resizing'); document.body.classList.remove('sidebar-dragging'); updateNationalLimits(); };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
        handle.addEventListener(event, end);
    handle.addEventListener('keydown', e => { const { min, max } = limits(); if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key))
        return; e.preventDefault(); setWidth(e.key === 'Home' ? min : e.key === 'End' ? max : width + (e.key === 'ArrowRight' ? 12 : -12)); });
    window.addEventListener('resize', () => setWidth(width));
    document.fonts?.ready.then(fitTitle);
}
function bindControls() {
    $('national').onclick = () => setMode('national');
    $('explore-nav').onclick = () => setMode('explore');
    $('reset').onclick = national;
    $('back').onclick = back;
    $('close-place').onclick = () => { if (selectedPlace)
        back();
    else
        $('place-card').hidden = true; };
    $('browse').onclick = () => browseRegions();
    $('sources').onclick = showSources;
    $('close').onclick = () => $('drawer').close();
    $('zoom-in').onclick = () => { if (ready)
        map.zoomIn({ duration: motion() / 3 }); };
    $('zoom-out').onclick = () => { if (ready)
        map.easeTo({ zoom: Math.max(floor, map.getZoom() - 1), duration: motion() / 3 }); };
    $('dimension').onclick = toggleDimension;
    $('fullscreen').onclick = async () => { try {
        document.fullscreenElement ? await document.exitFullscreen() : await document.querySelector('.map-stage').requestFullscreen();
    }
    catch (e) {
        $('map-status').textContent = 'Fullscreen is not supported by this browser.';
    } };
    document.addEventListener('fullscreenchange', () => { if (map)
        resizeMapNow(); });
    $('retry').onclick = () => location.reload();
    $('search').addEventListener('input', () => { clearTimeout(searchTimer); $('search-panel').hidden = false; $('results').hidden = false; $('search').setAttribute('aria-expanded', 'true'); $('results').replaceChildren(); if ($('search').value.trim()) searchMessage('Searching…', true); searchTimer = setTimeout(searchRegions, 50); });
    document.querySelectorAll('.search-filters button').forEach(button => button.addEventListener('click', () => { searchScope = button.dataset.scope; document.querySelectorAll('.search-filters button').forEach(b => b.setAttribute('aria-pressed', String(b === button))); searchRegions(); }));
    $('search').addEventListener('focus', searchRegions);
    $('search').addEventListener('keydown', e => { if (e.key === 'Enter') {
        e.preventDefault();
        searchRegions(); $('results').querySelector('button')?.click();
    } if (e.key === 'ArrowDown') {
        e.preventDefault();
        $('results').querySelector('button')?.focus();
    } if (e.key === 'Escape')
        closeSearch(); });
    document.addEventListener('pointerdown', e => { if (!e.target.closest('.search-wrap')) closeSearch(); if (!e.target.closest('#map-attribution')) $('map-attribution').open = false; });
    document.addEventListener('keydown', e => { if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) && !$('drawer').open) {
        e.preventDefault();
        $('search').focus();
    } if (e.key === 'Escape') { closeSearch(); $('map-attribution').open = false; } });
}
// --- Application startup and error handling ---
async function init() {
    bindControls();
    bindSidebar();
    updateUI();
    try {
        if (!window.maplibregl)
            throw new Error('The MapLibre library could not be loaded.');
        states = await loadStates();
        map = new maplibregl.Map({ container: 'map', style: { version: 8, glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf', sources: {}, layers: [], light: { anchor: 'viewport', color: '#fff3db', intensity: .45, position: [1.5, 210, 40] } }, center: [80, 23], zoom: 3.5, pitch: 0, maxPitch: 55, minZoom: 1, maxZoom: 15, renderWorldCopies: false, maxBounds: [[32, -20], [130, 60]], interactive: true, dragPan: true, dragRotate: false, scrollZoom: true, doubleClickZoom: true, touchZoomRotate: true, keyboard: true, trackResize: false, attributionControl: false });
        lastMapWidth = map.getContainer().clientWidth;
        lastMapHeight = map.getContainer().clientHeight;
        $('map-attribution').open = false;
        map.once('load', () => {
            try {
                addRegionLayer('states', states, sourceName);
                addRegionLayer('districts', EMPTY, sourceName);
                addPlacesLayer();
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
