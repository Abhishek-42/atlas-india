# Changelog

## 1.0 — 2026-12-08

First finalized frontend release, preserving the user-approved V7 design and map behavior.

- Reformatted JavaScript and CSS; grouped code by responsibility and removed unused variables and obsolete styles.
- Corrected the Back hierarchy when search selects a city outside the currently isolated district.
- Refresh open search results when asynchronously loaded geographical data changes.
- Clear aborted city request references and guard failed map initialization.
- Apply a timeout to the fallback state request and reject empty boundary responses.
- Improve initial navigation and dialog accessibility metadata and map error messages.
- Update version labels and documentation; include an offline regression suite.

Final release corrections:

- Add a restrained colour-only 3D hover highlight while preserving the approved black outlines, extrusion heights and 2D Explore glow.
- Use original visible polygon geometry as a fallback when rendered-feature hit detection misses; use projected roofs in 3D.
- Refresh hover and cursor after camera movement; clear stale hover on movement and mode changes.
- Add regression tests for synthetic Madhya Pradesh picking failures, 3D roof picking and isolation.

- Keep the pointer cursor over selectable geometry during wheel zoom and camera animation; use grab over empty map space and grabbing only while a mouse or pen button is held. Recheck the cursor as the camera renders, and restore it immediately after release.
- Add cursor regression tests for continuous zoom, empty space, and release during camera movement.

- Style scrollbars to match the navy/gold and teal themes: slim rounded thumbs, subtle tracks and no arrow buttons in WebKit-based rendering; retain native scrolling and high-contrast support.

### Final India Geo Atlas branding and interaction polish

- Rename the application to India Geo Atlas and replace only the center of the compass-style emblem with a stylized India silhouette.
- Default both India and Explore to 2D; restore restrained national-map hover highlighting without adding glow or lifting to 3D.
- Use smoothstep camera easing, retain state geometry during district loading, and avoid replaying the sidebar title animation when asynchronous statistics arrive.
- Replace the initially expanded map credit control with a collapsed, theme-matched disclosure; stack credits and legend to avoid overlap.
- Reduce right-drag rotation to 0.12 degrees per pixel, using the selected geography as the pivot. Keep native touch and keyboard controls.
- Coalesce sidebar resize updates into animation frames, use one resize owner and redraw synchronously; recompute national zoom limits after the drag ends.
- Add cached, debounced search with five scope filters and an About us navigation dialog.
- Extend offline regression tests for new defaults, search, credit layout, selection loading, rotation pivot and existing functionality.

The approved themes, map isolation hierarchy, cursor behavior and 3D outline styling remain intact. Live WebGL and network data retrieval require browser verification.

### Attribution, About and search corrections

- Pin the credits icon and legend independently of the expanded attribution popover; close credits on outside click or Escape.
- Replace the About dialog with a separate responsive `/about` page and shared navigation. Add a standard-library local server for the exact route.
- Add animated search progress, explicit network failure status, a 50 ms debounce, cached cross-state search and deduplication of in-flight district requests. Add bounded provider timeouts.
- Preserve the approved map rendering, camera controls and design. Search remains limited to retrieved geographical records until the full database is imported.

### Platform-neutral static structure

- Remove the custom local routing server from the release; serve the existing root and About directory as ordinary static assets.
- Keep the About navigation at `/about`; directory-index hosts may redirect to `/about/`.
- Use a standard static server in offline regression tests. Python remains optional for local testing only.
- Preserve the HTML, CSS, JavaScript and approved design unchanged. No platform-specific deployment configuration is included.

## V1.0 — internal architecture refactor

- Split JavaScript and CSS by responsibility, retaining statement and cascade order.
- Reserved folders for future map and information data and offline processing.
- Updated regression tests to exercise individual assets in manifest order and check static HTTP paths.
- No intended changes to appearance, functionality, data providers or public version.
