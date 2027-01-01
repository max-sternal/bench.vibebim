# VibeBIMBench website

Files of https://bench.vibebim.org. VibeBIMBench measures which BIM programs an AI agent can build with:
the same written brief for every program. Results are grouped by model, reasoning effort and harness.

**Pretest, 21 to 28 December 2026.** 1,986 runs, 14 programs, 21 tasks, 1 to 4 runs per cell. Not a ranking.

- `data/runs.csv`: all runs with score, cost and time
- `data/runs/`: measured checks and steps of each run
- `data/ifc/`: the delivered IFC files up to 20 MB, author fields blanked
- `data/models/`: small 3D models made from them for the viewer
- `data/tasks.json`: briefs, checks and weights
- `text.json`: check names and run notes in English and German
- `vibebim.css`, `film.js`, `icon.svg`, `film/`: design shared with https://atlas.vibebim.org

Something missing, outdated or wrong? [Report it](https://github.com/max-sternal/bench.vibebim/issues/new/choose).

Everything in `data/` is generated; corrections are made in the export, not here.

Code: MIT (`LICENSE`). Data and texts: CC BY 4.0 (`LICENSE-DATA`). three.js: MIT (`vendor/LICENSE-three.txt`).
Font Inter: SIL Open Font License (`inter-LICENSE.txt`).
