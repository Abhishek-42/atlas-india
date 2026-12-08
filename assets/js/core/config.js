'use strict';
// India Geo Atlas v1.0 — approved map behavior from V7.
// Data providers and application state.
const DATA_MODULES = [
    'https://esm.sh/vardhan-maps@0.21.0/data',
    'https://cdn.jsdelivr.net/npm/vardhan-maps@0.21.0/data/+esm'
];
const FALLBACK_STATES = 'https://static.geodataviewer.com/datasets/india-states.geojson';
const EMPTY = { type: 'FeatureCollection', features: [] };
const NATIONAL_STATS = [
    ['1.21B', 'Population · 2011'],
    ['641K', 'Villages, approximately · 2011'],
    ['7,933', 'Towns · 2011']
];
