# VibeBIMBench website

Files of https://bench.vibebim.org. VibeBIMBench measures which BIM programs an AI agent can build with:
the same written brief for every program. Results are grouped by model, reasoning effort and harness.

**Pretest, December 2026.** Few runs per cell, so this is not a ranking.

- `data/runs.csv`: all runs with score, cost and time
- `data/runs/`: measured checks and steps of each run
- `data/ifc/`: the delivered IFC files up to 20 MB, author fields blanked
- `data/models/`: small 3D models made from them for the viewer
- `data/tasks.json`: briefs, checks and weights

Found a mistake? Please open an issue and name the run.

Everything in `data/` is generated; corrections are made in the export, not here.

Code: MIT (`LICENSE`). Data and texts: CC BY 4.0 (`LICENSE-DATA`). three.js: MIT (`vendor/LICENSE-three.txt`).
