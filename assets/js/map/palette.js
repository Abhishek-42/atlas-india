'use strict';
const PALETTES = { national: { selected: '#efd6a3', hover: '#e3c48e', outline: '#31404d', shades: ['#a89570', '#b6a17a', '#8e805f', '#c2ac81', '#a08e6c'] }, explore: { selected: '#548d89', hover: '#72aaa2', outline: '#83b6b3', shades: ['#37636b', '#47787a', '#2e5965', '#508481', '#3b6e75'] } };
// --- Map styling ---
function hoverEnabled() { return mode === 'explore' && !is3D; }
function colorFor(interactive = false, surface = false) {
    const p = PALETTES[mode];
    const shades = ['match', ['get', 'shadeIndex'], 0, p.shades[0], 1, p.shades[1], 2, p.shades[2], 3, p.shades[3], p.shades[4]];
    const base = ['case', ['boolean', ['feature-state', 'selected'], false], p.selected, shades];
    // A small colour-only response in 3D; no glow, height change or additional geometry.
    if (surface)
        return ['interpolate', ['linear'], ['case', ['boolean', ['feature-state', 'hover3D'], false], .24, 0], 0, base, 1, p.hover];
    if (interactive && mode === 'national')
        return ['interpolate', ['linear'], ['case', ['boolean', ['feature-state', 'hover3D'], false], .65, 0], 0, base, 1, p.hover];
    return interactive && hoverEnabled() ? ['interpolate', ['linear'], ['number', ['feature-state', 'emphasis'], 0], 0, base, 1, p.hover] : base;
}
