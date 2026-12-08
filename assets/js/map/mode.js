'use strict';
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
