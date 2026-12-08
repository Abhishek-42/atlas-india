'use strict';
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
