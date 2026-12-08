'use strict';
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
    try { const local = await boundaryTier('districts/'+slug(name),1,name); const result={data:local.data,source:'Vardhan Maps'}; districtCache.set(k,result); return result; } catch(e) { console.warn('Local districts unavailable',e); }
    if (districtCache.has(k))
        return districtCache.get(k);
    for (const url of DATA_MODULES) {
        try {
            const mod = await withDeadline(import(url));
            const raw = await withDeadline(mod.loadDistricts(name));
            const data = normalize(Array.isArray(raw) ? collection(raw) : raw);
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
    try { const local = await boundaryTier('states', 1); sourceName = 'Vardhan Maps / OpenStreetMap contributors (ODbL)'; return local.data; } catch(e) { console.warn('Local states unavailable', e); }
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
