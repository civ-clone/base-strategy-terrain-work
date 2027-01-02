import City from '@civ-clone/core-city/City';
import { Game } from '@civ-clone/core-game';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
export type CityLandGame = Pick<
  Game,
  'cities' | 'landMasses' | 'turn' | 'units' | 'workedTiles'
>;
/**
 * Whose each tile is to work, and what those cities are short of, for a rule set that judges the work on its land for
 *  itself (`TerrainJobs`, `TerrainWorkSite`). `weightsOf` says what a city needs most, in whatever shape the rule set
 *  weighs a tile by, `isWorker` knows a unit that works the land, and `wantsWork` whether there's something to do to a
 *  tile for a player. What it's asked about a city is worked out once a turn.
 */
export declare class CityLand<Weights> {
  #private;
  constructor(
    game: CityLandGame,
    weightsOf: (city: City) => Weights,
    isWorker: (unit: Unit) => boolean,
    wantsWork: (tile: Tile, player: Player) => boolean
  );
  /** The city of `player`'s that works `tile`, or else the nearest that could, and whether it is worked. */
  cityFor(tile: Tile, player: Player): [city: City, worked: boolean] | null;
  /** What `city` is short of, as it was when first asked this turn. */
  weights(city: City): Weights;
  /**
   * Whether a tile `city`'s citizens work wanted something done to it when first asked this turn, with nobody there to see
   *  to it: not one across the water, which nobody can walk to.
   */
  isWaiting(city: City): boolean;
  private forgetLastTurn;
}
export default CityLand;
