# base-strategy-terrain-work

Workers improving the terrain around a player's cities (civ-clone/web-renderer#234), as the computer players do it and
as a standing order for one of a player's units ("automate Settlers", civ-clone/web-renderer#200). Built on
[`base-strategy-ai`](https://github.com/civ-clone/base-strategy-ai).

- `lib/Unit/terrainWork`: the `TerrainPolicy` a ruleset supplies (what each job on a tile is worth, how many workers
  it wants on terrain jobs, and optionally which tiles they may be sent to), choosing a job (`chooseTerrainJob`, `hasOpenTerrainJob`), and doing it:
  `planTerrainJob` starts the job or finds a path to it, the caller walks the worker there, and `finishTerrainJob`
  starts it on arrival. `terrainWork` is the three together, with the walk passed in. A job is an improvement
  (`irrigation`, `mine`, `railroad`, `road`) or anything else a worker can do to a tile, such as clearing a Swamp,
  named by the policy together with the worker's action for it (`{ improvement: 'clearSwamp', action: 'clearSwamp' }`).
- `Rules/TerrainJobs`: rules that add jobs of their own to the policy's, for a tile and a player: an add-on's own
  improvement, say, with the worker's action that builds it.
- `Rules/TerrainJobTiles`: rules that add tiles to the policy's for a player's workers to be sent to: land in its
  borders that no city works, say. The policy and `TerrainJobs` say what's worth doing on them.
- `lib/CityLand`: whose each tile is to work, what those cities are short of and whether their land waits for a worker
  (each worked out once a turn), for a rule set that judges the work on its land for itself.
- `Rules/TerrainWorkSite`: rules that refuse a job on a tile, wherever it came from.
- `Strategies/Unit/TerrainWork`: `new TerrainWork(dependencies, knowledge, policy, travel)`. For a computer player's
  worker, `attempt` keeps it for settling when it should settle, and otherwise does its job, walking there with
  `travel` (the client's own move executor). `order(new UnitOrder(player, unit))` does the next job as a standing
  order, never settling, walking there peacefully (`followPath`); it returns `false` to hand the unit back when there's
  no job it can do or another player's unit is near.
