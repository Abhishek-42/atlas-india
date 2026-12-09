# Regional data maintenance

The canonical record is `data/info_data/regions/{region_id}.json`. Never duplicate a municipality in multiple district files. `catalog/IN.json` links to `catalog/states/{state_id}.json`, which groups districts and their municipal IDs. Cross-district municipalities link to the same record. `manifest.json` indexes records that actually exist. Geometry stays in `map_data` and is not changed by any of these tools.

`datasets/economy/2025-26/economic-survey-state-nsdp.csv` contains transcribed Tables 1.10A and 1.11A from the official Economic Survey 2025-26, as of 1 August 2025. For each of 34 states/UTs, the latest nonmissing value in those tables is retained (2024-25 or 2023-24). Net state domestic product is not gross state domestic product. `datasets/economy/2026-27/national-q2.csv` contains the latest verified Q2 national GDP release. Each record retains source, unit, fiscal period and method. RBI's newer 2025-26 handbook (30 Nov 2026) has been identified but its tables have not been imported. Do not derive district or city GDP by splitting state GDP. No estimates for missing values.

Run from repo root with Python 3.11+ and `shapely pyproj rasterio numpy` installed:

```
python tools/build_info_catalog.py
python tools/update_info.py raster --level regional --download
python tools/update_info.py wiki --limit 37
python tools/discover_region_descriptions.py
```

The raster remains outside Git. Total population is a 2026 spatial estimate; state/country projections remain separately sourced. `info_update_audit.json` reports failed regions; inspect before release. Description discovery queries Wikidata for typed Indian regions, requires an exact normalized name and coordinate inside the polygon, and skips ambiguous or unmatched identities. It adds short CC0 entity descriptions only, not invented industries, history, population or economic claims. Existing reviewed descriptions are not replaced. District and municipal Wikipedia introductions require reviewed crosswalk entries. The raw source tables are reusable inputs to `tools/import_regional_metrics.py`; add new edition folders rather than silently changing previous sources.

No nationwide city GDP or current district/city literacy source has been verified. Keep these fields absent unless sourced. Public release and real browser testing are still pending.
