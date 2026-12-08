'use strict';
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
        $('map-status').textContent = 'Isolated district · ' + visiblePlaces().length + ' mapped cities & towns' + lodLabel();
        return;
    }
    const d = districts.features.length ? `${districts.features.length} districts` : districtError || 'Loading districts…';
    const c = mode === 'explore' ? (places.features.length ? `${places.features.length} cities & towns` : placeError || 'Loading places…') : '';
    $('map-status').textContent = [d, c].filter(Boolean).join(' · ') + lodLabel();
}
