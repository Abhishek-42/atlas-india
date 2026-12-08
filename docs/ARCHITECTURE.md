# Architecture — V1.0 internal refactor

The original UI, data provider URLs, map settings, HTML body, search and camera behavior are retained. No new geography, LOD or database is enabled.

## Responsibilities

- `core/config.js`: provider URLs and national statistics; `core/state.js`: shared state and caches; `core/helpers.js`: common collection/name helpers.
- `data/providers.js`: provider retrieval, boundary normalization and settlement retrieval. Future high-resolution source adapters belong here or beside it, not in UI code.
- `map/camera.js`, `grid.js`, `layers.js`, `roofs.js`: camera constraints, grid, rendering and roof outlines.
- `map/palette.js`, `picking.js`, `pointer.js`, `hover.js`, `rotation.js`, `events.js`: styling and interaction.
- `map/mode.js`, `selection.js`: modes, geographical selection and navigation.
- `ui/`: region details, status, directory, search, sidebar and controls.
- `main.js`: startup; always last.

Classic scripts still share the original lexical state and functions. Separation reduces edit surfaces, but is not full dependency isolation. A future ES module/state interface migration should be tested separately. Script order in index.html is intentional; do not use async or move startup ahead of dependencies.

## CSS

style.css imports styles in the original cascade order. Workspace and responsive rules intentionally override earlier styles. Preserve import order; avoid removing seemingly duplicated selectors without checking both modes and viewport sizes.

## Future data

Separate map_data and info_data. Empty folders use .gitkeep. Keep original source datasets and provenance separate from generated web tiles; verify redistribution rights and reference dates before committing data. tools is for offline scripts, not a runtime backend. Test adapters using fixtures before replacing live providers.

## Local development

Run python -m http.server 8000 or a static preview server from the project root. No build step, package installation or platform-specific config is required. See README for optional tests and current data limitations.
