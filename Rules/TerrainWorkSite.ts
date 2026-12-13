import Player from '@civ-clone/core-player/Player';
import Rule from '@civ-clone/core-rule/Rule';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';

// Whether a worker of `Player`'s, working of its own accord (a computer player's, or a player's own on Automate), may do
//  a job (`irrigation`, `mine`, `road`, `railroad`, `cleanPollution`, `clearSwamp`, …, as `TerrainJobValue`
//  names it) on `Tile`. `Unit` is the worker when there is one, and `null` when a player's need for workers is being
//  judged. The results are combined with `every`, so with no rule registered every job is allowed, as before. A player's
//  own orders don't ask it.
export class TerrainWorkSite extends Rule<
  [Tile, Player, string, Unit | null],
  boolean
> {}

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
