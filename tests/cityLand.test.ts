import City from '@civ-clone/core-city/City';
import CityLand from '../lib/CityLand';
import Player from '@civ-clone/core-player/Player';
import { Settlers } from '@civ-clone/civ1-unit/Units';
import Tile from '@civ-clone/core-world/Tile';
import WorkedTile from '@civ-clone/core-city/WorkedTile';
import { expect } from 'chai';
import testGame from './lib/testGame';

const ours = {} as Player,
  theirs = {} as Player;

// Two cities of ours and one of theirs on a strip of land with the sea across its eighth column, where a city can work
//  what's within two tiles.
const setUp = async (wants: (x: number) => boolean = () => true) => {
  const setup = await testGame('7GO2G'.repeat(3), 3, 10),
    { game, world } = setup,
    asked: City[] = [],
    found = (player: Player, x: number): City => {
      const tile = world.get(x, 1);
      let owner = player;

      return {
        destroyed: () => false,
        player: () => owner,
        tile: () => tile,
        tiles: () => tile.getSurroundingArea(2),
        taken: (by: Player) => (owner = by),
      } as unknown as City;
    },
    west = found(ours, 1),
    east = found(ours, 5),
    cities = [west, east, found(theirs, 3)],
    works = (city: City, x: number, y: number): Tile => {
      const tile = world.get(x, y);

      game.workedTiles.register(new WorkedTile(tile, city));

      return tile;
    };

  return {
    ...setup,
    asked,
    west,
    east,
    their: cities[2],
    works,
    land: new CityLand<number>(
      {
        cities: {
          getByPlayer: (player: Player) =>
            cities.filter((city) => city.player() === player),
        },
        landMasses: {
          getByTile: (tile: Tile) => (tile.x() < 7 ? 'west' : 'east'),
        },
        turn: game.turn,
        units: game.units,
        workedTiles: game.workedTiles,
      } as any,
      (city) => asked.push(city),
      (unit) => unit instanceof Settlers,
      (tile) => wants(tile.x())
    ),
  };
};

describe('CityLand', (): void => {
  it('should give a tile to the city that works it, and no other player’s', async (): Promise<void> => {
    const { east, land, their, works } = await setUp(),
      tile = works(east, 3, 0),
      taken = works(their, 3, 2);

    expect(land.cityFor(tile, ours)?.[0] === east).to.equal(true);
    expect(land.cityFor(tile, ours)?.[1]).to.equal(true);
    expect(land.cityFor(tile, theirs)).to.equal(null);
    expect(land.cityFor(taken, ours)).to.equal(null);
  });

  it('should give one nobody works to the nearest city that could', async (): Promise<void> => {
    const { east, land, west, world } = await setUp();

    expect(land.cityFor(world.get(2, 0), ours)?.[0] === west).to.equal(true);
    expect(land.cityFor(world.get(4, 0), ours)?.[0] === east).to.equal(true);
    expect(land.cityFor(world.get(4, 0), ours)?.[1]).to.equal(false);
    expect(land.cityFor(world.get(9, 0), theirs)).to.equal(null);
  });

  it('should ask what a city is short of once a turn', async (): Promise<void> => {
    const { asked, game, land, west } = await setUp();

    expect([land.weights(west), land.weights(west)]).to.eql([1, 1]);
    game.turn.increment();
    expect(land.weights(west)).to.equal(2);
    expect(asked.length).to.equal(2);
  });

  it('should know a city whose land waits for somebody to work it', async (): Promise<void> => {
    const { addPlayer, addUnit, game, land, west, works } = await setUp(
      (x) => x === 2
    );

    works(west, 2, 0);
    works(west, 1, 0);

    expect(land.isWaiting(west)).to.equal(true);
    // As it was when first asked this turn.
    addUnit(Settlers, addPlayer(), 2, 0);
    expect(land.isWaiting(west)).to.equal(true);
    game.turn.increment();
    expect(land.isWaiting(west)).to.equal(false);
  });

  it('should ask again for whoever takes the city', async (): Promise<void> => {
    let wanted = false;

    const { land, west, works } = await setUp(() => wanted);

    works(west, 2, 0);
    expect(land.isWaiting(west)).to.equal(false);
    wanted = true;
    expect(land.isWaiting(west)).to.equal(false);
    (west as any).taken(theirs);
    expect(land.isWaiting(west)).to.equal(true);
  });

  it('should not wait for anybody across the water, nor at sea', async (): Promise<void> => {
    const { east, land, works } = await setUp();

    works(east, 7, 1);
    works(east, 8, 1);

    expect(land.isWaiting(east)).to.equal(false);
  });
});
