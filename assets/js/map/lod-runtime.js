'use strict';
// Local coverage first; pinned provider fallback for districts not yet vendored.
const lodCache = new Map(), lodPending = new Map();
let lodSerial = 0, lodTimer = 0, lodStateLevel = 1, lodDistrictLevel = 1;
function boundaryLevel(zoom, view) { return Math.min(view === 'explore' ? 4 : 3, zoom >= 11 ? 4 : zoom >= 8 ? 3 : zoom >= 5.5 ? 2 : 1); }
async function boundaryTier(dataset, level, name) {
    const k = dataset + ':' + level;
    if (lodCache.has(k)) return lodCache.get(k);
    if (lodPending.has(k)) return lodPending.get(k);
    const task = (async () => {
        let raw;
        try { raw = await fetchJSON('data/map/' + dataset + '/lod-' + level + '.geojson'); }
        catch (error) {
            // The upstream offers only two tiers. Never claim four local tiers
            // for a coverage that has not been imported.
            if (!name) throw error;
            const resolution = level >= 3 ? 'high' : 'low';
            for (const url of DATA_MODULES) {
                try {
                    const mod = await withDeadline(import(url));
                    const value = await withDeadline(mod.loadDistricts(name, { resolution }));
                    raw = Array.isArray(value) ? collection(value) : value;
                    if (raw.features?.length) break;
                } catch (e) { console.warn('LOD district provider', e); }
            }
        }
        const data = normalize(raw);
        if (!data.features.length) throw Error('Empty LOD coverage');
        const local = !name || dataset === 'districts/uttar-pradesh';
        const result = {data, level: local ? level : (level >= 3 ? 3 : 1)};
        lodCache.set(k,result);
        if (lodCache.size > 24) lodCache.delete(lodCache.keys().next().value);
        return result;
    })().finally(() => lodPending.delete(k));
    lodPending.set(k,task); return task;
}
function alignBoundaryIDs(next, previous) {
    const byName = new Map(previous.features.map(f => [key(f.properties.name),f]));
    if (byName.size !== previous.features.length || next.features.length !== previous.features.length) throw Error('LOD coverage differs');
    const seen = new Set();
    return collection(next.features.map(f => {
        const old = byName.get(key(f.properties.name));
        if (!old || seen.has(old.id)) throw Error('LOD identity mismatch');
        seen.add(old.id);
        return {...f,id:old.id,properties:{...old.properties,...f.properties,shadeIndex:old.properties.shadeIndex}};
    }));
}
function lodLabel() {
    const level = selectedState && districts.features.length ? lodDistrictLevel : lodStateLevel;
    return ' · LOD ' + level + '/' + (mode === 'explore' ? 4 : 3);
}
function scheduleBoundaryLOD() {
    clearTimeout(lodTimer);
    const token = ++lodSerial;
    lodTimer = setTimeout(() => refreshBoundaryLOD(token), 100);
}
async function refreshBoundaryLOD(token) {
    if (!ready || token !== lodSerial) return;
    const seq=requestId, view=mode, parent=selectedState?.properties.name;
    const level=boundaryLevel(map.getZoom(),view);
    const valid=()=>ready && token===lodSerial && seq===requestId && view===mode;
    try {
        const s=await boundaryTier('states',level);
        if (!valid()) return;
        let d=null;
        if (parent && districts.features.length && !districtsPending) {
            try { d=await boundaryTier('districts/'+slug(parent),level,parent); } catch(e) { console.warn('District LOD retained',e); }
        }
        if (!valid()) return;
        const nextStates=alignBoundaryIDs(s.data,states);
        const nextDistricts=d ? alignBoundaryIDs(d.data,districts) : districts;
        if (s.level===lodStateLevel && (!d || d.level===lodDistrictLevel)) return;
        clearHover(true);
        const sid=selectedState?.id,did=selectedDistrict?.id;
        states=nextStates; districts=nextDistricts;
        selectedState=states.features.find(f=>f.id===sid)||null;
        selectedDistrict=districts.features.find(f=>f.id===did)||null;
        map.getSource('states').setData(states);
        if (d) { map.getSource('districts').setData(districts); districtCache.set(key(parent),{data:districts,source:districtSource}); lodDistrictLevel=d.level; }
        lodStateLevel=s.level;
        syncLayers(); updateUI(); status();
        if (!selectedState) $('map-status').textContent=states.features.length+' regions loaded'+lodLabel();
    } catch(e) { console.warn('LOD upgrade retained previous geometry',e); }
}
