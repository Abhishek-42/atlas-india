'use strict';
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
