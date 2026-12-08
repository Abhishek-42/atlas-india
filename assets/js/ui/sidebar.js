'use strict';
function fitTitle() {
    const title = $('region-title');
    if (!title || !title.clientWidth)
        return;
    title.style.fontSize = '';
    const base = parseFloat(getComputedStyle(title).fontSize) || 48;
    const ctx = fitTitle.ctx || (fitTitle.ctx = document.createElement('canvas').getContext('2d'));
    if (!ctx)
        return;
    const style = getComputedStyle(title), words = title.textContent.trim().split(/\s+/);
    ctx.font = `${style.fontWeight} ${base}px ${style.fontFamily}`;
    const widest = Math.max(...words.map(word => ctx.measureText(word).width));
    if (widest > title.clientWidth - 2)
        title.style.fontSize = `${Math.max(17, Math.floor(base * (title.clientWidth - 2) / widest))}px`;
}
function resizeMapNow() {
    if (!map) return;
    const container = map.getContainer(), w = container.clientWidth, h = container.clientHeight;
    if (!w || !h || (w === lastMapWidth && h === lastMapHeight)) return;
    lastMapWidth = w; lastMapHeight = h;
    resizingMap = true;
    try {
        map.resize();
        roofDirty = true;
        if (ready && map.redraw) map.redraw();
        else { drawGrid(); map.triggerRepaint?.(); }
    }
    finally { resizingMap = false; }
    if (!sidebarResizing) { clearTimeout(resizeTimer); resizeTimer = setTimeout(updateNationalLimits, 120); }
}
function bindSidebar() {
    const handle = $('sidebar-resizer'), layout = document.querySelector('.composition');
    let width = Math.min(310, Math.max(220, window.innerWidth * .22)), active = false;
    const limits = () => ({ min: 220, max: Math.max(220, Math.min(480, layout.clientWidth - 420, layout.clientWidth * .48)) });
    const setWidth = value => {
        const { min, max } = limits();
        width = Math.round(Math.max(min, Math.min(max, value)));
        layout.style.setProperty('--sidebar-width', `${width}px`);
        handle.setAttribute('aria-valuemin', min);
        handle.setAttribute('aria-valuemax', max);
        handle.setAttribute('aria-valuenow', width);
        fitTitle();
        resizeMapNow();
    };
    setWidth(width);
    let resizeFrame = 0, pendingWidth = width;
    handle.addEventListener('pointerdown', e => { if (e.button !== 0)
        return; active = true; sidebarResizing = true; clearTimeout(resizeTimer); map?.stop(); clearHover(true); handle.setPointerCapture(e.pointerId); layout.classList.add('resizing'); document.body.classList.add('sidebar-dragging'); e.preventDefault(); });
    handle.addEventListener('pointermove', e => { if (!active) return;
        pendingWidth = e.clientX - layout.getBoundingClientRect().left;
        if (!resizeFrame) resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; setWidth(pendingWidth); });
    });
    const end = () => { if (!active) return; if (resizeFrame) { cancelAnimationFrame(resizeFrame); resizeFrame = 0; setWidth(pendingWidth); } active = false; sidebarResizing = false; layout.classList.remove('resizing'); document.body.classList.remove('sidebar-dragging'); updateNationalLimits(); };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
        handle.addEventListener(event, end);
    handle.addEventListener('keydown', e => { const { min, max } = limits(); if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key))
        return; e.preventDefault(); setWidth(e.key === 'Home' ? min : e.key === 'End' ? max : width + (e.key === 'ArrowRight' ? 12 : -12)); });
    window.addEventListener('resize', () => setWidth(width));
    document.fonts?.ready.then(fitTitle);
}
