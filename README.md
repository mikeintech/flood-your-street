# Flood Your Street

[Open the app](https://mikeintech.github.io/flood-your-street/)

**Illustration, not a flood forecast. Ignores drains, sea walls, and tides.** Never use this for emergency, property or evacuation decisions.

![Lower Manhattan](evidence/cinematic.jpg)

[Watch the ten-second film](https://mikeintech.github.io/flood-your-street/Lower-Manhattan.mp4) or use the Manhattan play button. The web version streams at 720p on demand. To render the 1080p master locally, start the dev preview on port 5173 and run `bash film/build.sh` with Chrome, Python 3 and FFmpeg available. The output goes to renders. The film uses 300 fixed frames at 30 fps, with 19 simulation steps per frame. The boundary level rises from 3.6 to 10 m. The value on screen shows the imposed level, not local water depth. Sound is synthesized.

A mirrored Three.js camera renders buildings, rooftop equipment, street lights and vehicles into a texture every frame. The water samples this image using a projected coordinate distorted by flow and several scales of waves. The film uses a full-resolution mirror and the interactive version uses 65% of each drawing-buffer dimension. A single horizontal reference plane approximates a varying water surface. Steep slopes and moving fronts can misalign reflections. The streets, traffic, rooftop units and façade materials are procedural illustrations. They are not surveys of individual properties.

Search by submitting an address or select a preset. Drag to look around and scroll or pinch to zoom. In Walk mode use WASD or tap open ground. Tap a building to sample nearby depth. In Breach mode a tap also moves the source and restarts flow. Expand the plus on phones for controls. Share copies a location and settings link. Record captures the canvas with credits for ten seconds.

## Reproduce

Use Node 22. Run `npm ci` and `npm run dev`. With Chrome installed and the dev preview on port 5173, use `npm test` for the numerical checks, `npm run bench` for the five scenes and phone viewport, and `node interactions.js` for sharing and recording. The logs contain pass flags. Run `npm run build` and serve the contents of dist from any HTTPS static host. No runtime server, credentials, downloaded artwork or game engine. The query flag `?gl` forces WebGL2.

## Measurements from the original release

These benchmarks predate the extra reflection pass. They do not predict frame rates for this revision.

Chrome headless on Apple M1 Max with Metal. [Raw numerical checks](evidence/physics.txt) and [frame measurements](evidence/results.json). Each desktop screenshot links to the production preview at 1280 × 800 as captured locally. FPS counts animation callbacks over three seconds after a 3.3 second warmup. First steps measure elapsed navigation time until the solver returns data, including local asset loading. No remote startup guarantee.

| Scene and capture | Scenario | Grid | FPS | First steps |
|---|---|---:|---:|---:|
| [Dense Lower Manhattan](evidence/0.jpg) | Sea +7 m | 256² | 60.3 | 681 ms |
| [Flat Miami Beach](evidence/3.jpg) | Sea +7 m | 400² | 60.3 | 373 ms |
| [Hilly Lombard Street, San Francisco](evidence/6.jpg) | Cloudburst | 256² | 60.2 | 965 ms |
| [Thames at Tower Bridge](evidence/7.jpg) | Sea +7 m | 400² | 60.2 | 368 ms |
| [Rural Iowa](evidence/8.jpg) | Cloudburst | 400² | 60.2 | 183 ms |
| [390 × 844 viewport on the same Mac](evidence/9.jpg) | Sea +7 m | 256² | 60.1 | 404 ms |

I inspected both rounds of screenshots. I fixed unreadable active presets, overlapping phone buttons, excessive rain foam and repetitive waves, and collapsed the mobile panel initially. Iowa had no building features. The square edges of the simulation remain visible. These are coordinate-based scenes, not five independently geocoded house numbers. A separate live search for the Eiffel Tower returned 372 building parts. Chrome copied and restored a Venice breach link. The local recording test produced a 1280 × 720 VP8 WebM of 9.93 s. The [live Chrome check](evidence/live.jpg) reached its first solver result in 926 ms on the first deployed build. A building click showed 2.29 m in a nearby exterior cell. Photon initially mapped 350 Fifth Avenue to 650. After street normalization and house number filtering the deployed Chrome build returned the Empire State Building. [Firefox 162](evidence/firefox.jpg) using WebGL2 with WebGL explicitly enabled and [WebKit 27.2](evidence/webkit.jpg) using WebGPU both rendered Manhattan locally and advanced Cloudburst in Playwright. These were smoke tests. Safari itself, physical phones and lower-powered laptop GPUs were not verified. No session billing or token meter was available.

| Numerical experiment | WebGPU | WebGL2 |
|---|---:|---:|
| Still lake, max absolute change in depth or discharge | 0 | 0 |
| Moving closed basin, relative volume drift | 0.00007038% | 0.00006583% |
| Dry-bed Ritter dam break, mean absolute depth error | 0.00622141 m | 0.00622140 m |

Both 32² basin tests ran 10,000 steps with a sinusoidal bed rounded to 1/64 m, including dry cells. The mass test added a 0.5 m head on one side. The 512 × 1 dam test starts at 1 m on the left, dry on the right and compares all cell centers at 30 s after 3,000 steps of 0.01 s on a 1 m grid. With c = √9.81 and r = x/t, the fan depth is (2c − r)² / (9 × 9.81) between −c and 2c. This is whole-domain error. The numerical front is diffuse. I chose tolerances of 0.0001 for rest and 0.03 m for dam MAE.

## Implementation decisions and limits

- Three.js handles WebGL rendering, extrusions, picking, shadows and orbit controls. Vite bundles static files. A single shader stencil produces WGSL compute and GLSL ES fragment passes. Both use float32 ping-pong buffers, Rusanov fluxes, hydrostatic reconstruction and reflecting walls. Momentum is zeroed below 0.1 mm and velocity limited to 20 m/s. The fixed dt/dx ratio is 0.01. Extremely deep, steep or prolonged scenarios may exceed stability limits. The tests do not guarantee stability everywhere.
- A GPU readback feeds the rendered surface, drifting objects and depth probe. Eight steps per WebGPU batch or four per WebGL batch mean elapsed simulation time depends on device speed. Cells start at 2 m desktop or 3.125 m narrow screen. A 2.2 s FPS check can reduce to 256² or 160² and lower rendering resolution. Nearest-neighbor transfers can change mass during resizing. The closed-basin checks use fixed resolution.
- Sea mode starts with a connected prefill up to 2 m below the chosen level. Low perimeter cells and mapped water supply the target absolute elevation. This can admit inland water without an ocean connection. Changing the level resets the scenario. Cloudburst adds an exaggerated 4 mm per simulation second. Breach injects water within about 10 m of one open point. These are illustrative forcing choices. Mapped water also colors the ground independently of simulated depth. No bathymetric reconstruction, friction calibration, actual rainfall, plumbing, tides or protective works.
- OpenFreeMap vector data at zoom 14 is cropped to 800 m. Road widths are stylized. Tile splits, overlapping parts and small gaps are possible. Footprints with minimum height below 1 m become solid, with a conservative border. Elevated parts can pass flow underneath. Doors are unavailable, so the nearest open cell near a clicked façade is a proxy. Missing height defaults to 6 m. OpenFreeMap exposes rendered height but no raw height provenance or floor counts here. Cool tint flags 6 and 10 m as possible defaults and can misclassify them. Other heights are unverified.
- AWS Terrarium zoom 13 has much coarser native resolution than the solver. Bilinear samples on an 8 m lattice are interpolated again. Outliers beyond 12 m from a local 5 × 5 median are replaced by the median, with tails clipped 15 m below the fifth percentile and 20 m above the 95th. Raw Manhattan samples below −700 m motivated this filter. It can suppress genuine cliffs. Vertical datum and shore elevations are uncertain.
- Procedural windows, roof color variation, contact darkening, shadow maps, gradient sky, fog and a stylized 05–21 hour light cycle replace physical sky and ambient occlusion models. The current version uses the scene reflection pass above and an approximate distorted ground texture for refraction. Rain streaks are particles. Cars and debris sample road segments and follow velocity visually, without buoyancy physics or displacement. The camera eases into each newly loaded scene. It does not traverse a continuous globe. Street mode can intersect buildings or submerge.
- Share restores the selected configuration and camera, then restarts flow and orbit. It does not serialize fluid state. Recording depends on MediaRecorder and canvas capture support. Keep the tab visible. The clip includes the legend and credits, excluding interactive controls.
- [Photon](https://photon.komoot.io/) receives submitted queries with a 450 ms debounce, 1.5 s per-client spacing and local caching. Leading house numbers must match one of the first five results. English ordinals one to ten before Street or Avenue are normalized for numbered addresses. Other queries use the first result. Ambiguity is still possible. Public demo capacity is limited. Use a dedicated endpoint for heavy traffic. Addresses go to a third party and are cached in local storage. Live locations also depend on CORS, connectivity, coverage and map service availability. Presets and check scenes are bundled to reduce startup delays. To regenerate missing snapshots use `node prepare.js` with curl available.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL, via [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/). Elevation via [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). The extracted datasets are included under public/data for inspection and reuse subject to their source terms.
