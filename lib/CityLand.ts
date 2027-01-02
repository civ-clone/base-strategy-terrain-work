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
export class CityLand<Weights> {
  #game: CityLandGame;
  #isWorker: (unit: Unit) => boolean;
  #turn: number | null = null;
  #waiting: Map<City, [Player, boolean]> = new Map();
  #wantsWork: (tile: Tile, player: Player) => boolean;
  #weights: Map<City, Weights> = new Map();
  #weightsOf: (city: City) => Weights;

  constructor(
    game: CityLandGame,
    weightsOf: (city: City) => Weights,
    isWorker: (unit: Unit) => boolean,
    wantsWork: (tile: Tile, player: Player) => boolean
  ) {
    this.#game = game;
    this.#weightsOf = weightsOf;
    this.#isWorker = isWorker;
    this.#wantsWork = wantsWork;
  }

  /** The city of `player`'s that works `tile`, or else the nearest that could, and whether it is worked. */
  cityFor(tile: Tile, player: Player): [city: City, worked: boolean] | null {
    const worked = this.#game.workedTiles.getByTile(tile);

    if (worked !== null) {
      return worked.city().player() === player ? [worked.city(), true] : null;
    }

    const [city] = this.#game.cities
      .getByPlayer(player)
      .filter((city) => !city.destroyed() && city.tiles().includes(tile))
      .sort(
        (a, b) => a.tile().distanceFrom(tile) - b.tile().distanceFrom(tile)
      );

    return city === undefined ? null : [city, false];
  }

  /** What `city` is short of, as it was when first asked this turn. */
  weights(city: City): Weights {
    this.forgetLastTurn();

    const weights = this.#weights.get(city) ?? this.#weightsOf(city);

    this.#weights.set(city, weights);

    return weights;
  }

  /**
   * Whether a tile `city`'s citizens work wanted something done to it when first asked this turn, with nobody there to see
   *  to it: not one across the water, which nobody can walk to.
   */
  isWaiting(city: City): boolean {
    this.forgetLastTurn();

    const player = city.player(),
      known = this.#waiting.get(city);

    // One taken this turn is another's to judge.
    if (known !== undefined && known[0] === player) {
      return known[1];
    }

    const land = this.#game.landMasses.getByTile(city.tile()),
      waiting = this.#game.workedTiles
        .getByCity(city)
        .map((worked) => worked.tile())
        .some(
          (tile) =>
            tile !== city.tile() &&
            tile.isLand() &&
            this.#game.landMasses.getByTile(tile) === land &&
            !this.#game.units.getByTile(tile).some(this.#isWorker) &&
            this.#wantsWork(tile, player)
        );

    this.#waiting.set(city, [player, waiting]);

    return waiting;
  }

  private forgetLastTurn(): void {
    const turn = this.#game.turn.value();

    if (this.#turn !== turn) {
      this.#turn = turn;
      this.#waiting.clear();
      this.#weights.clear();
    }
  }
}

export default CityLand;
