import Player from '@civ-clone/core-player/Player';
import Rule from '@civ-clone/core-rule/Rule';
import { TerrainJobValue } from '../lib/Unit/terrainWork';
import Tile from '@civ-clone/core-world/Tile';
export declare class TerrainJobs extends Rule<
  [Tile, Player],
  TerrainJobValue[]
> {}
export default TerrainJobs;
