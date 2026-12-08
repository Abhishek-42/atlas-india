'use strict';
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
