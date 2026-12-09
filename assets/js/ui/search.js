'use strict';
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
        else searchMessage('No match in available records. Other regions may not be loaded yet. Select a state in Explore to load districts, then select a district to load its cities and towns.');
    }
}
function closeSearch() { clearTimeout(searchTimer); $('search-panel').hidden = true; $('results').hidden = true; $('search').setAttribute('aria-expanded', 'false'); }
