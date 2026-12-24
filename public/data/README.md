# Data licences

Unless listed as an exception, the data in this folder is available under the
[Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/), full text in `LICENSE.txt`.
Please credit it as: "Manhunt Zonenplaner (ODbL), contains data © OpenStreetMap contributors".

| File | Covered by the ODbL | Not covered |
|---|---|---|
| `zones.geojson` | Vienna, Bangkok, Saigon | features with `"city": "newyork"` |
| `overlays.geojson` | Vienna, Bangkok, Saigon | features with `"city": "newyork"` |
| `transit-*.geojson` | all files, extracted from OpenStreetMap | |
| `cities.json` | place list and values measured from map data (area, roads, water, green, winding, stations) | `population`, `english`, `crime`, `heightRangeM`, `slope` |

The exceptions keep the terms of their sources:

- New York: by mindphlux and the community, <https://manhuntmap.at/>. Ask there before you reuse it.
- `population` and the tiles in `../pop/`: WorldPop Global2 R2025A, CC BY 4.0, <https://www.worldpop.org/>
- `english`: EF English Proficiency Index 2026, <https://www.ef.com/wwen/epi/>
- `crime`: Numbeo, <https://www.numbeo.com/>
- `heightRangeM`, `slope`: Terrain Tiles, <https://registry.opendata.aws/terrain-tiles/>

The images in `../info/` are not licensed for reuse. They show excerpts from the show and a photo by etienne.paff.
