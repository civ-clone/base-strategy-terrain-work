import Player from '@civ-clone/core-player/Player';
import Rule from '@civ-clone/core-rule/Rule';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';

// Whether a worker of `Player`'s, working of its own accord (a computer player's, or a player's own on Automate), may do
//  a job (`irrigation`, `mine`, `road`, `railroad`, `cleanPollution`, `clearSwamp`, …, as `TerrainJobValue`
//  names it) on `Tile`. `Unit` is the worker when the rule is asked for one that is choosing or keeping a job, and `null`
//  when it's asked with no worker in hand: judging a player's need for workers, or what a tile is worth working (the
//  computer players' on-the-spot checks). The results are combined with `every`, so with no rule registered every job is
//  allowed, as before. A player's own orders don't ask it.
export class TerrainWorkSite extends Rule<
  [Tile, Player, string, Unit | null],
  boolean
> {}

// The jobs that build routes, roads and railroads, by the names `TerrainJobValue` gives them: a rule that keeps workers
//  to some tiles can let routes through, as connections need them.
export const ROUTE_JOBS: readonly string[] = ['railroad', 'road'];

// Whether `job` builds a route (`ROUTE_JOBS`).
export const isRouteJob = (job: string): boolean => ROUTE_JOBS.includes(job);

// Whether no `TerrainWorkSite` rule refuses `player` `job` on `tile`.
export const mayWorkTerrain = (
  ruleRegistry: RuleRegistry,
  tile: Tile,
  player: Player,
  job: string,
  unit: Unit | null = null
): boolean =>
  ruleRegistry
    .process(TerrainWorkSite, tile, player, job, unit)
    .every((allowed: boolean): boolean => allowed);

export default TerrainWorkSite;
