import Player from '@civ-clone/core-player/Player';
import Rule from '@civ-clone/core-rule/Rule';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
export declare class TerrainWorkSite extends Rule<
  [Tile, Player, string, Unit | null],
  boolean
> {}
export declare const ROUTE_JOBS: readonly string[];
export declare const isRouteJob: (job: string) => boolean;
export declare const mayWorkTerrain: (
  ruleRegistry: RuleRegistry,
  tile: Tile,
  player: Player,
  job: string,
  unit?: Unit | null
) => boolean;
export default TerrainWorkSite;
