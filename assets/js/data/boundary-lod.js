'use strict';
// V1.1 bundled boundary LOD integration.
const atlasPreviewActive = typeof location !== 'undefined' &&
    new URLSearchParams(location.search).get('boundaryPreview') !== '0';
const atlasRoot = 'data/map_data/';
let atlasManifest = null, atlasStateLOD = 1, atlasDistrictLOD = 0;
let atlasFullID = null, atlasEpoch = 0, atlasLODController = null, atlasInitialController = null;
let atlasPreviewMessage = '';
let atlasFullRequest = null;
const atlasOriginal = { loadStates, getDistricts, getPlaces, chooseState, chooseDistrict,
    national, back, bindMapEvents, updateAttribution, status, updateUI, showSources };
function atlasLevel(zoom) {
    return zoom < 5 ? 1 : zoom < 7 ? 2 : zoom < 9 ? 3 : zoom < 11 ? 4 : 5;
}
// INDIA uses the same optimized tier for every displayed administrative layer.
// Keep the earlier state-overview tuning in both tabs.
function atlasDisplayLevel(zoom, tab, sid) {
    return atlasLevel(zoom + (tab === 'national' || sid === null ? 1.5 : 0));
}
function atlasValidate(data) {
    if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) || !data.features.length)
        throw new Error('Missing boundary features');
    const ids = new Set();
    for (const f of data.features) {
        if (!Number.isSafeInteger(f.id) || ids.has(f.id) ||
            !['Polygon','MultiPolygon'].includes(f.geometry?.type) ||
            f.properties?.atlas_id !== f.id || !f.properties.name)
            throw new Error('Invalid boundary identifiers or geometry');
        ids.add(f.id);
        f.properties.shadeIndex = f.id % 5;
    }
    return data;
}
async function atlasLoad(path, signal, full = false) {
    if (!/^(states\/lod[1-5]\.geojson|districts\/\d+\/(lod[1-5]\.geojson|full\/\d+\.geojson))$/.test(path))
        throw new Error('Unexpected boundary asset path');
    const response = await fetch(atlasRoot + path, {
        signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(16000)]) : AbortSignal.timeout(16000), cache: full ? 'no-store' : 'default'
    });
    if (!response.ok) throw new Error('Boundary HTTP ' + response.status + ' · ' + path);
    return atlasValidate(await response.json());
}
function atlasCancel() {
    ++atlasEpoch;
    atlasLODController?.abort();
    atlasLODController = null;
    atlasFullRequest = null;
}
function atlasRestoreOptimized() {
    if (atlasFullID !== null && ready) {
        map.getSource('districts').setData(districts);
        selectedDistrict = districts.features.find(f => f.id === selectedDistrict?.id) || null;
        if (selectedDistrict) map.setFeatureState({source:'districts',id:selectedDistrict.id},{selected:true});
    }
    atlasFullID = null;
}
function atlasBoundCache(name, data) {
    districtCache.delete(name);
    districtCache.set(name,{data,source:atlasManifest.source});
    while (districtCache.size > 3) districtCache.delete(districtCache.keys().next().value);
}
function atlasIsCurrent(epoch, sid, did, tab, req) {
    return atlasEpoch === epoch && ready && mode === tab && requestId === req &&
        (selectedState?.id ?? null) === sid && (selectedDistrict?.id ?? null) === did;
}
async function refreshAtlasLOD() {
    if (!atlasPreviewActive || !atlasManifest || !ready) return;
    const sid = selectedState?.id ?? null, did = selectedDistrict?.id ?? null;
    const tab = mode, req = requestId, z = atlasDisplayLevel(map.getZoom(), tab, sid);
    // Zoom and pan must neither downgrade a selected Explore district nor
    // cancel its in-flight full-resolution request. Only selection changes do.
    const wantFull = tab === 'explore' && sid !== null && did !== null && !selectedPlace;
    if (wantFull && (atlasFullID === did ||
        (atlasFullRequest?.sid === sid && atlasFullRequest.did === did && atlasFullRequest.req === req))) return;
    atlasCancel();
    const epoch = atlasEpoch;
    const controller = atlasLODController = new AbortController();
    const valid = () => atlasIsCurrent(epoch, sid, did, tab, req);
    let fullRequest = null;
    try {
        const entry = atlasManifest.districts[String(sid)];
        // Fetch the two visible layers together and validate both before swapping.
        // Selection must not reduce the detail of surrounding states in INDIA.
        if (tab === 'national') {
            // The state-selection loader owns the district source until it settles.
            if (districtsPending) return;
            const changeStates = atlasStateLOD !== z;
            const changeDistricts = Boolean(entry && districts.features.length &&
                (atlasDistrictLOD !== z || atlasFullID !== null));
            if (!changeStates && !changeDistricts) return;
            const [nextStates, nextDistricts] = await Promise.all([
                changeStates ? atlasLoad(atlasManifest.states.levels[z-1], controller.signal) : states,
                changeDistricts ? atlasLoad(entry.levels[z-1], controller.signal) : districts
            ]);
            if (!valid()) return;
            const nextState = sid === null ? null : nextStates.features.find(f=>f.id===sid);
            const nextDistrict = did === null ? null : nextDistricts.features.find(f=>f.id===did);
            if (sid !== null && !nextState) throw new Error('Selected state missing from optimized tier');
            if (did !== null && !nextDistrict) throw new Error('Selected district missing from optimized tier');
            if (changeDistricts && nextDistricts.features.some(f=>f.properties.state_id!==sid))
                throw new Error('District layer parent mismatch');
            states = nextStates; selectedState = nextState;
            districts = nextDistricts; selectedDistrict = nextDistrict;
            if (changeStates) {
                atlasStateLOD = z;
                map.getSource('states').setData(states);
                if (sid !== null) map.setFeatureState({source:'states',id:sid},{selected:true});
            }
            if (changeDistricts) {
                atlasDistrictLOD = z; atlasFullID = null;
                atlasBoundCache(key(selectedState.properties.name),districts);
                map.getSource('districts').setData(districts);
                if (did !== null) map.setFeatureState({source:'districts',id:did},{selected:true});
            }
            atlasPreviewMessage = '';
            syncLayers(); updateUI(); status();
            return;
        }
        if (wantFull && entry && !districtsPending && atlasFullID !== did) {
            fullRequest = atlasFullRequest = {sid,did,req};
            const path = entry.full[String(did)];
            if (!path) throw new Error('Selected district has no full boundary');
            const data = await atlasLoad(path, controller.signal, true);
            if (!valid() || selectedPlace) return;
            if (data.features.length !== 1 || data.features[0].id !== did ||
                data.features[0].properties.state_id !== sid)
                throw new Error('Full boundary does not match selection');
            selectedDistrict = data.features[0];
            map.getSource('districts').setData(data);
            map.setFeatureState({source:'districts',id:did},{selected:true});
            atlasFullID = did;
            atlasPreviewMessage = '';
            syncLayers(); updateUI(); status();
        } else if (!wantFull && entry && !districtsPending &&
                   districts.features.length && (atlasDistrictLOD !== z || atlasFullID !== null)) {
            const data = await atlasLoad(entry.levels[z-1],controller.signal);
            if (!valid()) return;
            if (data.features.some(f=>f.properties.state_id!==sid))
                throw new Error('District layer parent mismatch');
            const replacement = did === null ? null : data.features.find(f=>f.id===did);
            if (did !== null && !replacement) throw new Error('Selected district missing from optimized tier');
            districts = data;
            selectedDistrict = replacement;
            atlasDistrictLOD = z;
            atlasFullID = null;
            atlasBoundCache(key(selectedState.properties.name),data);
            map.getSource('districts').setData(data);
            if (did !== null) map.setFeatureState({source:'districts',id:did},{selected:true});
            atlasPreviewMessage = '';
            syncLayers(); updateUI(); status();
        }
        // Do not allocate higher nationwide geometry behind an isolated state.
        const stateLevel = sid !== null ? 1 : z;
        if (atlasStateLOD !== stateLevel && valid()) {
            const data = await atlasLoad(atlasManifest.states.levels[stateLevel-1],controller.signal);
            if (!valid()) return;
            const replacement = sid === null ? null : data.features.find(f=>f.id===sid);
            if (sid !== null && !replacement) throw new Error('Selected state missing from optimized tier');
            states = data;
            selectedState = replacement;
            atlasStateLOD = stateLevel;
            map.getSource('states').setData(data);
            if (sid !== null) map.setFeatureState({source:'states',id:sid},{selected:true});
            syncLayers(); updateUI(); status();
        }
    } catch(e) {
        if (valid() && e.name !== 'AbortError') {
            atlasPreviewMessage = 'LOD request failed; retaining last valid geometry';
            console.warn(e); status();
        }
    } finally {
        if (fullRequest && atlasFullRequest === fullRequest) atlasFullRequest = null;
    }
}
loadStates = async function() {
    if (!atlasPreviewActive) return atlasOriginal.loadStates();
    const r = await fetch(atlasRoot+'manifest.json',{signal:AbortSignal.timeout(16000)});
    if (!r.ok) throw new Error('Boundary manifest unavailable');
    const manifest = await r.json();
    if (manifest.schema !== 1 || manifest.previewOnly !== false ||
        manifest.states?.levels?.length !== 5)
        throw new Error('Unsupported boundary manifest');
    atlasManifest = manifest;
    sourceName = manifest.source;
    atlasStateLOD = 1;
    return atlasLoad(manifest.states.levels[0]);
};
getDistricts = async function(feature) {
    if (!atlasPreviewActive || !atlasManifest) return atlasOriginal.getDistricts(feature);
    atlasInitialController?.abort();
    const controller = atlasInitialController = new AbortController();
    const seq = requestId;
    const entry = atlasManifest.districts[String(feature.id)];
    if (!entry) throw new Error('District layer not available');
    const level = atlasDisplayLevel(map.getZoom(), mode, feature.id);
    const data = await atlasLoad(entry.levels[level-1],controller.signal);
    if (seq !== requestId || selectedState?.id !== feature.id) throw new Error('Stale selection');
    if (data.features.some(f=>f.properties.state_id!==feature.id)) throw new Error('Parent mismatch');
    atlasDistrictLOD = level;
    atlasBoundCache(key(feature.properties.name),data);
    return {data,source:atlasManifest.source};
};
getPlaces = function(feature,signal) {
    // A point is not a city/town border. The five input files contain no
    // verified municipal or town polygons, so do not substitute point markers.
    if (atlasPreviewActive) return Promise.resolve(EMPTY);
    return atlasOriginal.getPlaces(feature,signal);
};
chooseState = async function(feature) {
    if (!atlasPreviewActive) return atlasOriginal.chooseState(feature);
    if (!ready) return;
    if (selectedState?.id === feature.id && !selectedDistrict && !selectedPlace && !districtError && districtsPending) return;
    atlasCancel(); atlasRestoreOptimized();
    atlasInitialController?.abort();
    atlasPreviewMessage = '';
    const current = states.features.find(f=>f.id===feature.id) || feature;
    await atlasOriginal.chooseState(current);
    if (ready && selectedState?.id===current.id) await refreshAtlasLOD();
};
chooseDistrict = function(feature) {
    if (!atlasPreviewActive) return atlasOriginal.chooseDistrict(feature);
    if (!ready) return;
    // Re-clicking the same isolated district must not unload its full geometry.
    if (mode === 'explore' && selectedDistrict?.id === feature.id && !selectedPlace &&
        (atlasFullID === feature.id || atlasFullRequest?.did === feature.id)) {
        atlasOriginal.chooseDistrict(selectedDistrict);
        return;
    }
    atlasCancel(); atlasRestoreOptimized(); atlasPreviewMessage = '';
    const current = districts.features.find(f=>f.id===feature.id);
    if (!current) return;
    atlasOriginal.chooseDistrict(current);
    return refreshAtlasLOD();
};
national = function() {
    if (!atlasPreviewActive) return atlasOriginal.national();
    atlasCancel(); atlasInitialController?.abort(); atlasRestoreOptimized();
    atlasDistrictLOD = 0; atlasPreviewMessage = '';
    const result = atlasOriginal.national();
    if (ready) { status(); refreshAtlasLOD(); }
    return result;
};
back = function() {
    if (!atlasPreviewActive) return atlasOriginal.back();
    atlasCancel(); atlasRestoreOptimized(); atlasPreviewMessage = '';
    const result = atlasOriginal.back();
    if (ready) { status(); refreshAtlasLOD(); }
    return result;
};
bindMapEvents = function() {
    atlasOriginal.bindMapEvents();
    if (atlasPreviewActive) map.on('moveend',refreshAtlasLOD);
};
updateAttribution = function() {
    if (!atlasPreviewActive || !atlasManifest) return atlasOriginal.updateAttribution();
    const node=$('attribution-text');
    const a=document.createElement('a');
    a.href='https://github.com/surajreddyr/India-State-District-Administrative-Boundaries-Shapefiles';
    a.target='_blank'; a.rel='noopener noreferrer';
    a.textContent='Survey of India-derived community mirror · July 2024';
    node.replaceChildren(a);
};
status = function() {
    if (!atlasPreviewActive || !atlasManifest) return atlasOriginal.status();
    updateAttribution();
    const level=atlasFullID!==null ? 6 : selectedState && districts.features.length ? atlasDistrictLOD : atlasStateLOD;
    const label=atlasFullID!==null ? 'Selected district · full source resolution' :
        selectedState ? (districtsPending ? 'Loading districts' : districtError || 'Optimized boundaries') : 'State / UT overview';
    $('map-status').textContent=[`Boundary · LOD ${level}`,label,atlasPreviewMessage].filter(Boolean).join(' · ');
};
updateUI = function() {
    atlasOriginal.updateUI();
    if (!atlasPreviewActive) return;
    document.querySelectorAll('.city-key,.city-key-text').forEach(el=>el.hidden=true);
    if (mode==='explore' && !selectedState) $('description').textContent='Select a state, then select a district to load its full boundary. Zoom alone keeps optimized detail.';
    if (selectedState && !selectedDistrict) $('stats-note').textContent='SOI-derived July 2024 snapshot; optimized shared edges validated. Current district inventory and source gaps require review. Verified city/town polygons not imported.';
};
showSources = function() {
    if (!atlasPreviewActive) return atlasOriginal.showSources();
    $('drawer-title').textContent='Boundary sources';
    const p=document.createElement('p');
    p.textContent='Survey of India-derived July 2024 mirror (1:1,000,000 source scale). LOD 1–5 use a nationwide shared-edge coverage with matching state and district outlines. Unclassified source gaps, current district reconciliation remain incomplete. LOD 6 preserves the original source geometry and is isolated to the selected Explore district. Municipal preview coverage and source accuracy require review.';
    const a=document.createElement('a');
    a.href='https://github.com/surajreddyr/India-State-District-Administrative-Boundaries-Shapefiles';
    a.target='_blank';a.rel='noopener noreferrer';a.textContent='Mirror source';
    $('drawer-content').replaceChildren(p,a);
    if (!$('drawer').open) $('drawer').showModal();
};
