# Atlas India V1.1 — boundary release

## What changed

- Nationwide state/district polygons, stable IDs and six levels of detail. Optimized LOD 1–5 are generated from one nationwide district coverage. Every optimized state is the exact dissolve of its corresponding districts, eliminating the independent-simplification seam mismatch.
- The coverage pipeline nodes source linework on a 1-metre projected grid, polygonizes faces, and assigns faces covered by multiple source records to the first source record (deterministic source order). Unowned faces are not assigned: they may represent water, gaps, or source omissions. No speculative coastline or territory is filled. For optimized tiers only, the normalized geometry differs from the source by ~68.9 km² summed per-feature symmetric difference, with maximum per-feature relative area change ~0.182%. Simplification is a further intentional generalization at each LOD.
- Two disputed-area records, IDs 10704 and 10705, are moved from parent 1012 to parent 1011 because they lie wholly within the latter source geometry. Original names, IDs and full coordinates are preserved; only their parent routing changes. This is a source metadata correction, not a political boundary determination.
- INDIA mode uses common LOD 1–5 tiers on both visible administrative layers; zoom thresholds 3.5, 5.5, 7.5, 9.5. EXPLORE overview uses the same thresholds, then selected-state district tiers use 5, 7, 9, 11. Selecting a district in EXPLORE requests LOD 6 once; no downgrade or repeated request due to zoom/pan. Back/tab/state navigation restores optimized data. MapLibre GeoJSON tolerance is zero in V1.1; low zoom still has physical pixel/tile quantization limits.
- Bundled V1.1 boundaries activate by default on all hosts (legacy-provider opt out with `?boundaryPreview=0`); About/navigation retains the default boundary mode. Approved SVG logo is applied to both pages.

## Validation

`data/map_data/topology-repair-audit.json` is the measured repair result; `pre-repair-topology-audit.jsonl` is the independent original asset audit. The old `lod-audit.json` describes the initial generator, not these repaired optimized tiers. Coverage validity means polygons have no overlapping interiors and shared edges match, not that every hole is an error-free real-world boundary. The 100 m gap-width check remains false, and source gaps/holes are deliberately preserved. LOD 6 has original source coordinates and original small inter-feature topology defects; those features are only loaded individually, not as a coverage. `tools/verify_boundary_release.py` verifies the serialized asset hierarchy independently. `tests/test_boundary_lod.cjs` exercises real data with a mocked MapLibre model; not a real GPU/browser integration test. `tools/benchmark_preview.js` provides an optional 10-second browser frame-cadence diagnostic; this is not a hardware-utilization benchmark.

## Sources and publishing

- Source: Survey of India-derived July 2024 community mirror, 1:1,000,000 scale: https://github.com/surajreddyr/India-State-District-Administrative-Boundaries-Shapefiles . Mirror describes corrections but has no explicit redistribution licence. Attribution to Survey of India and the mirror is retained.
- Official guidelines permit digital display and printing of SOI political maps: https://onlinemaps.surveyofindia.gov.in/GeospatialGuidelines.aspx . This is not proof of permission for worldwide redistribution of the derived downloadable GeoJSON files. Current portal conditions restrict sharing with foreign persons/entities except as permitted by applicable law: https://onlinemaps.surveyofindia.gov.in/addtocart.aspx . Obtain dataset-specific confirmation from the rights holder (portal lists mtr.soi@gov.in) before public hosting, including GitHub releases, Pages, or raw public repository files.
- Current official LGD inventory: https://data.gov.in/resource/local-government-directory-lgd-districts . The full current roster could not be retrieved and reconciled. 731 unique source LGD district codes plus 11 other records, not a claim of current district count. The supplied OSM district export was truncated and is not used to invent missing boundaries. No verified city/town polygons in the source.
- Publication is at the project owner’s direction. The owner reports permission to use and redistribute the data; the scope and authority of that permission have not been independently verified. No new licence is asserted over the underlying source data. Keep the original attribution and permission correspondence; consult the rights holder about downstream redistribution.

## Rebuild (offline, from the original shapefiles)

Use `tools/build_boundaries.py` with the two original shapefiles to create the initial preview assets in a separate directory. Then run the following in order (requires `tools/requirements-boundaries.txt`; use a new trusted temporary work directory because the pipeline reads its own intermediate pickle files). Run stages in separate processes to bound GEOS memory usage:

```
python tools/repair_boundary_lods.py --stage prepare --districts DISTRICT_SHAPEFILE --work WORK
python tools/repair_boundary_lods.py --stage node --work WORK
python tools/repair_boundary_lods.py --stage polygonize --work WORK
python tools/repair_boundary_lods.py --stage assign --work WORK
python tools/repair_boundary_lods.py --source INITIAL_ASSETS --districts DISTRICT_SHAPEFILE --output REPAIRED_OVERLAY --work WORK
```

Replace the placeholder district path on the first command with the actual file path (quote if it contains spaces). Output is an overlay: copy optimized files, manifest, audit and the two moved full records onto a copy of initial assets, then remove the two old full paths listed in `topology-repair-audit.json`. Verify with `python tools/verify_boundary_release.py PATH_TO_MERGED_ASSETS`. Do not overwrite raw input shapefiles. The source-scale and publication limitations remain even after repair.
