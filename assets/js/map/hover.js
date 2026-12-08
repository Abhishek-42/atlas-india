'use strict';
// Glow and tooltips remain exclusive to 2D Explore.
// 3D uses only a subtle colour change on the existing solid surface.
function glowLayers(target) {
    return target.source === 'places' ? ['places-halo'] : [`${target.source}-glow`, `${target.source}-rim`];
}
function resetGlow() {
    cancelAnimationFrame(hoverFrame);
    if (glowTarget && ready) {
        map.setFeatureState(glowTarget, { emphasis: 0 });
        for (const layer of glowLayers(glowTarget))
            map.setFilter(layer, ['==', ['id'], -1]);
    }
    glowTarget = null;
    glowProgress = 0;
}
function animateGlow(on) {
    cancelAnimationFrame(hoverFrame);
    const target = glowTarget;
    if (!target)
        return;
    const from = glowProgress, to = on ? 1 : 0, start = performance.now(), duration = motion() ? 150 : 0;
    const tick = now => {
        if (!hoverEnabled() || glowTarget !== target) {
            resetGlow();
            return;
        }
        const t = duration ? Math.min(1, (now - start) / duration) : 1;
        glowProgress = from + (to - from) * (1 - Math.pow(1 - t, 3));
        map.setFeatureState(target, { emphasis: glowProgress });
        if (t < 1)
            hoverFrame = requestAnimationFrame(tick);
        else if (!on)
            resetGlow();
    };
    if (duration)
        hoverFrame = requestAnimationFrame(tick);
    else
        tick(start);
}
function beginGlow(target) {
    resetGlow();
    if (!hoverEnabled())
        return;
    glowTarget = target;
    for (const layer of glowLayers(target))
        map.setFilter(layer, ['==', ['id'], target.id]);
    animateGlow(true);
}
function setSurfaceHover(target) {
    if (surfaceHover?.source === target?.source && surfaceHover?.id === target?.id)
        return;
    if (surfaceHover && ready)
        map.setFeatureState(surfaceHover, { hover3D: false });
    surfaceHover = target;
    if (target && ready)
        map.setFeatureState(target, { hover3D: true });
}
function clearHover(immediate = false) {
    setSurfaceHover(null);
    hover = null;
    $('map-tooltip').hidden = true;
    if (immediate || !hoverEnabled())
        resetGlow();
    else if (glowTarget)
        animateGlow(false);
}
