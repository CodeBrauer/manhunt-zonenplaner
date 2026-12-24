# Manhunt Zonenplaner

An unofficial fan project for the YouTube show [Manhunt](https://manhunt.at/). It shows the play areas of
the first four seasons as they were at the start of the game, lets you put them on any other city in true
size, and helps the community to plan the next one.

**[manhunt.codebrauer.com](https://manhunt.codebrauer.com)** (in German)

![The play area of Saigon on top of Istanbul, with the calculated values next to the map](docs/screenshot.webp)

This project is not affiliated with or endorsed by Manhunt Media GmbH.

## What it does

- **Seasons:** the zones of Vienna, Bangkok, New York and Saigon, with optional layers for headquarters,
  start position, no-go areas and public transport.
- **Plan:** search a city, put an old play area on it, move and rotate it, or draw your own zone. A plan
  is shared as a link.
- **Values:** streets, water, green areas, population, stations, height differences and how winding the
  streets are. Your browser calculates them for any area up to 2,500 km².
- **Compare:** two places side by side, or all 97 cities in one table, including 93 ideas from the community.

## Setup

You need Node.js 24 (22.13 or newer works too) and [pnpm](https://pnpm.io/).

```bash
pnpm install
cp .env.example .env
pnpm setup:data
pnpm dev
```

The app then runs at <http://127.0.0.1:8791>. `pnpm setup:data` downloads the population tiles (about
80 MB) from the [`population-2025` release](https://github.com/CodeBrauer/manhunt-zonenplaner/releases/tag/population-2025).
Without them everything but the calculation of your own zones works.

| Command       | Purpose                                                                            |
| ------------- | ---------------------------------------------------------------------------------- |
| `pnpm build`  | builds the static site into `dist/`                                                |
| `pnpm test`   | unit tests, without network access                                                 |
| `pnpm lint`   | ESLint and Prettier                                                                |
| `pnpm format` | fixes the formatting                                                               |
| `pnpm data`   | measures new cities from `scripts/cities.json`, add `--force` to measure all again |

## Architecture

A static site with four pages, built with Vite and plain JavaScript modules. There is no backend.

| Module                                | Responsibility                                                              |
| ------------------------------------- | --------------------------------------------------------------------------- |
| `src/main.js`                         | state of the map page, connects the other modules                           |
| `src/map.js`                          | MapLibre map, layers, switch to the fallback basemap                        |
| `src/layers.js`                       | season zones, moved play area, own zone, places, transit                    |
| `src/draw.js`                         | drawing and editing with Terra Draw                                         |
| `src/values.js`, `src/calculation.js` | values panel, runs the calculation in a worker and retries it               |
| `src/stats.js`                        | measures an area from vector tiles, with `population.js` and `elevation.js` |
| `src/geo.js`, `src/scanline.js`       | geometry on the globe, areas and overlaps                                   |
| `src/share.js`                        | plan as a link; it stays behind the `#` and never reaches the server        |
| `src/compare.js`                      | comparison page                                                             |

The basemap comes from OpenFreeMap. If it fails, the map switches to VersaTiles. The values of the seasons
and community cities are calculated in advance with the same code the browser uses.

## How accurate are the zones?

There is no official geodata. The borders were traced from maps shown in the episodes: known streets and
rivers in the picture were matched with a real map, the perspective was removed, and the result was checked
against OpenStreetMap, other pictures and the sizes named in the show.

| Season   | Area                        | Accuracy                                                                                       |
| -------- | --------------------------- | ---------------------------------------------------------------------------------------------- |
| Vienna   | 376 km²                     | two pictures differ by about 30 m in most places, by more than 130 m in some                   |
| Bangkok  | 548 km²                     | three pictures agree within about 100 m                                                        |
| New York | 612 km²                     | not reconstructed, taken unchanged from [manhuntmap.at](https://manhuntmap.at/)                |
| Saigon   | 667 km² without the airport | the show names 672 or 675 km², the eastern corner is the least certain and may be off by 600 m |

The [info page](https://manhunt.codebrauer.com/info.html) shows the pictures and explains every step (in German).

## Data sources

- Map, streets, water, green areas and transit: © [OpenStreetMap](https://www.openstreetmap.org/copyright)
  contributors, processed by [OpenMapTiles](https://openmaptiles.org/), served by
  [OpenFreeMap](https://openfreemap.org/) or [VersaTiles](https://versatiles.org/)
- City search: [Nominatim](https://nominatim.org/)
- Population: [WorldPop](https://www.worldpop.org/) Global2 R2025A, 2025, CC BY 4.0, split into tiles and rounded
- Heights: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
- English: [EF English Proficiency Index](https://www.ef.com/wwen/epi/) 2026
- Crime: [Numbeo](https://www.numbeo.com/) Crime Index, a user survey and not a police statistic

<details>
<summary>Rebuilding the population tiles</summary>

Download the WorldPop grid named in `scripts/build-population.py` and run the script. It needs Python with
`rasterio` and `numpy`:

```bash
python scripts/build-population.py worldpop.tif public/pop
```

For a new release, pack the folder with `tar -cf population-<year>.tar -C public pop` and update the
address and checksum in `scripts/fetch-population.mjs`.

</details>

## Licenses

- **Code:** [GNU GPLv3](LICENSE)
- **Zones and places in Vienna, Bangkok and Saigon, transit lines:** [ODbL 1.0](public/data/LICENSE.txt).
  Please credit "Manhunt Zonenplaner (ODbL), contains data © OpenStreetMap contributors".
- **Not covered:** the New York data, the values from WorldPop, EF, Numbeo and Terrain Tiles, and the
  pictures in `public/info/`. The rights to the episode pictures belong to the show, the photo of the Saigon
  map is by [etienne.paff](https://www.instagram.com/p/DffFz3CiGxU/).

[public/data/README.md](public/data/README.md) lists the license of every data file.

## Thanks

A big thank you to **mindphlux** and the community for the complete New York map at
[manhuntmap.at](https://manhuntmap.at/), presented [on Reddit](https://www.reddit.com/r/manhuntmedia/comments/1pe10fm/karte_der_spielerbewegungen_erstellt_per/)
by [u/Pristine-Tonight-411](https://www.reddit.com/user/Pristine-Tonight-411/).

Thanks also to [u/CheapJoey](https://www.reddit.com/user/CheapJoey/) for the
[Manhunt Tracker](https://manhunt-tracker.netlify.app/) for Bangkok ([Reddit post](https://www.reddit.com/r/manhuntmedia/comments/1i16qxf/interaktiver_manhunt_location_tracker/)) and to
[r/manhuntmedia](https://www.reddit.com/r/manhuntmedia/) for hints, cities and criteria.

## How this was made

Claude Code wrote most of the code. The idea, the decisions and the final approval are mine: I have been
developing software full-time for more than 13 years and tested the app myself. You can check that for
yourself: tests and lint run in CI, and the info page shows how the zones were reconstructed and how
accurate they are.

Found a mistake or a better picture? Please open an [issue](https://github.com/CodeBrauer/manhunt-zonenplaner/issues/new/choose).
