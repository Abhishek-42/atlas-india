# India Geo Atlas — V1.3 preview

V1.3 adds responsive Place, Details and Stats panels, sourced 2026 national and state/UT population projections, selected 2025 literacy estimates, demographic charts, a versioned regional JSON data store and offline data-update tools. V1.2.1 municipal geometry is unchanged. District and municipal population imports, detailed descriptions, and economy coverage are pending; missing values are not invented. See [V1.3 information system and update guide](docs/V1.3.md).

V1.1 adds bundled nationwide state and district boundaries, with six levels of detail, shared-edge optimized geometry and full-resolution Explore district isolation. This is an interactive geographical atlas frontend, not yet the complete national settlement database.

## Getting started

Extract the release archive and open its directory. Run:

```bash
python -m http.server 8000
```

Open http://localhost:8000 in a modern WebGL-capable browser. The application is a static multi-page site, served directly from the project root. The About page is provided by `about/index.html`; hosts may serve `/about` directly or redirect it to `/about/`. Python is optional for local preview only; no persistent server process or server-side runtime is required by the application. No npm installation, build step or API key is needed. Internet access is required for the map library and fonts; administrative geometry is bundled.

## Project structure

| Path | Responsibility |
|---|---|
| `index.html`, `about/index.html` | Original page markup and routes |
| `style.css` | Ordered CSS entry point shared by both pages |
| `assets/css/` | Styles separated by area; original cascade order retained |
| `assets/js/core/` | Configuration, shared state and common helpers |
| `assets/js/data/` | Bundled boundary LOD loader and legacy providers |
| `assets/js/map/` | Rendering, camera, grid, picking, hover and navigation |
| `assets/js/ui/` | Sidebar, search, directory, controls and attribution |
| `assets/js/main.js` | Application startup and error handling |
| `data/map_data/`, `data/info_data/` | Bundled boundary assets; information datasets reserved |
| `tools/` | Offline boundary preparation and verification |
| `docs/ARCHITECTURE.md` | Development guide and dependency notes |
| `tests/` | Optional offline browser regression suite |

V1.1 retains the static application architecture. Ordered deferred classic scripts and CSS imports require no bundler or server-side runtime. See [architecture notes](docs/ARCHITECTURE.md) before changing load order.

The application uses plain HTML, CSS and JavaScript with MapLibre GL JS 4.7.1. The custom roof outline projection relies on this pinned MapLibre version; test real rendering before upgrading it.

## Approved behavior

- **India:** navy-and-gold national overview; flat map by default, with a restrained hover highlight. Regional selection retains national context.
- **Explore:** teal detailed map, also flat by default; state, district and settlement selection isolates the selected geography. Back returns to its parent and Reset restores India. Search and the state directory can change regions.
- **3D:** stable, opaque, shallow extrusion with thin black roof outlines. A restrained surface-colour highlight indicates hover in both tabs. No hover glow, tooltip, lifting, duplicated polygons or height changes.
- **2D Explore:** opaque fill emphasis and animated mint boundary glow, without duplicated polygon surfaces.
- The grid follows the map camera, and the sidebar can be resized with a pointer or keyboard. Resize updates are frame-coalesced, with a synchronous map redraw and a single final zoom-floor recalculation. National pan and zoom limits apply throughout. Scrollbars use a slim, theme-matched gold or teal thumb with native scrolling preserved.

## Navigation and search

- Right-drag rotates at 0.12 degrees per horizontal pixel; vertical right-drag adjusts pitch in 3D at 0.10 degrees per pixel. The selected state or district bounding-box center (or selected settlement coordinate) is the rotation pivot; without selection, rotation uses the viewport center. Native touch gestures and keyboard controls remain available. Map constraints can limit pivot behavior near geographical limits.
- Selection uses an eased camera transition and retains the state while its district source loads, subject to provider availability.
- Search scopes are All, States, Districts, Cities / towns and Selected region. Search uses cached normalized names, a 50 ms input debounce, shared in-flight district requests and a 12-result cap. Previously retrieved districts and settlements remain searchable across state changes during the session. A spinner indicates pending data, partial matches appear as soon as available, and provider errors are distinct from no matches in available records. The full nationwide district/city index is not yet installed: choose a state to retrieve districts and use Explore to retrieve its mapped settlements. External provider response times cannot be guaranteed. Selected region limits results to the selected state, district or settlement.
- About us is a separate static page at `/about` (or `/about/`, depending on the host); its navigation links open India or Explore (in 2D). The emblem retains its rings and uses a stylized India silhouette, not a survey-grade boundary.
- Map credits start collapsed and open in an anchored popover without shifting the legend, information icon or map controls; the Sources dialog remains available in the footer. Verify attribution requirements before a public release.

## Region picking

Hover and click share a single picking routine. Rendered-feature queries are preferred; a missed query falls back to the visible original polygon geometry (projected roof rings in 3D and geographical point-in-polygon in 2D). A small edge tolerance is used last. Isolated-away regions remain unselectable. Projected rings are cached per camera position. The cursor remains a selection pointer over visible selectable geometry during wheel zoom; empty map space uses grab, and a held mouse or pen button uses grabbing. Hover visuals are deferred until camera movement settles.

## Data and limitations

- Default state and district geometry: Survey of India-derived July 2024 community mirror, 1:1,000,000 source scale. LOD 1–5 use matching shared-edge coverage; LOD 6 preserves isolated district source geometry. See [boundary release notes](docs/BOUNDARY_RELEASE.md) for provenance, limits and publication status. Legacy providers are available with `?boundaryPreview=0`.
- V1.2.1 adds 3,343 municipal preview polygons visible only in Explore after district selection. Source accuracy, overlaps and redistribution permissions remain subject to review. Legacy mode can retrieve OSM settlement coordinates.
- National statistics: historical Census 2011 figures. Missing regional demographic records remain unavailable.
- Municipal isolation is available for imported preview polygons; a comprehensive settlement database is not yet available.
- Decorative 3D height is not terrain elevation or population. External data availability, coverage, accuracy and licensing must be checked before public deployment.

### Recommended geospatial resource

- [Bharatlas](https://bharatlas.com/) — an independent open atlas of India for exploring and downloading administrative boundaries, city wards, villages and thematic geospatial layers, including transport and water. Useful for geographical research and future data exploration. Review each layer’s provenance and licence before reuse. This recommendation does not imply that every dataset is used by India Geo Atlas.

## Verification

The release passed JavaScript syntax validation and Chromium regression tests with synthetic boundaries and a mocked MapLibre API. Tests additionally cover both 2D defaults, national hover, scoped search, loading/error statuses, fixed attribution positioning on desktop and mobile, the static HTTP About route and page layout, selected-region right-drag rotation, and delayed district-source loading. Tests cover missed rendered-feature queries with synthetic Madhya Pradesh geometry, projected 3D roof picking, cursor recovery after camera movement, navigation, state/district/place isolation, back/reset, hover restrictions, grid redraw, sidebar resizing, mobile width and cross-district search. Live network retrieval and real WebGL rendering were not revalidated in the release environment.

To reproduce the optional offline tests:

```bash
python -m pip install playwright
python -m playwright install chromium
python tests/test_interactions.py
```

If using a system Chromium installation, set the `CHROMIUM_PATH` environment variable to its executable path. Tests use synthetic fixtures only; they never become production map data.

## V1.1 boundary verification

The optimized tiers passed nationwide coverage and parent-child consistency checks; the owner reported successful final local browser acceptance. Source gaps and administrative currency remain limitations. Run `node tests/test_boundary_lod.cjs` for the mocked LOD state-machine regression suite, and `python tools/verify_boundary_release.py` with the boundary-tool dependencies for geometry validation.
