'use strict';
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
    lodDistrictLevel = 1;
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
    scheduleBoundaryLOD();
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
        scheduleBoundaryLOD();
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
    scheduleBoundaryLOD();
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
