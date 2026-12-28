// Workers helping each other, where the rules have those on a tile share their work (civ-clone/web-renderer#1059).
import {
  TerrainPolicy,
  chooseTerrainJob,
  hasOpenTerrainJob,
  terrainJobs,
} from '../lib/Unit/terrainWork';
import testGame, { TestGame, knowledge } from './lib/testGame';
import Busy from '@civ-clone/core-unit/Rules/Busy';
import City from '@civ-clone/core-city/City';
import Effect from '@civ-clone/core-rule/Effect';
import { Mine } from '@civ-clone/civ1-world/TileImprovements';
import Player from '@civ-clone/core-player/Player';
import { Settlers } from '@civ-clone/civ1-unit/Units';
import SharedJob from '@civ-clone/core-unit/Rules/SharedJob';
import SharedWork from '@civ-clone/core-unit/Rules/SharedWork';
import TerrainWork from '../Strategies/Unit/TerrainWork';
import Tile from '@civ-clone/core-world/Tile';
import Tiles from '@civ-clone/core-city/Rules/Tiles';
import Unit from '@civ-clone/core-unit/Unit';
import UnitOrder from '@civ-clone/base-strategy-ai/PlayerActions/UnitOrder';
import { expect } from 'chai';
import { instance as pendingEffectRegistryInstance } from '@civ-clone/core-pending-effect';
import { instance as memoryRegistryInstance } from '@civ-clone/base-strategy-ai/lib/MemoryRegistry';

const at = (tile: Tile): string => `${tile.x()},${tile.y()}`;

// A long mine worth having on 3,1, and any `others`: a road, by its tile, and what it's worth.
const policy = (others: { [tile: string]: number } = {}): TerrainPolicy => ({
  jobs: (dependencies, player, tile) =>
    at(tile) === '3,1'
      ? dependencies.tileImprovementRegistry
          .getByTile(tile)
          .some((improvement) => improvement instanceof Mine)
        ? []
        : [{ improvement: 'mine', value: 10, turns: 10 }]
      : others[at(tile)]
      ? [{ improvement: 'road', value: others[at(tile)], turns: 2 }]
      : [],
  workersWanted: () => 0,
});

// A city amid grass, hills at 3,1, a worker mining them, and another at 1,3.
const setUp = async (
  shared: boolean
): Promise<
  TestGame & {
    player: Player;
    helper: Settlers;
    miner: Settlers;
    order: (unit: Unit, policy: TerrainPolicy) => boolean;
  }
> => {
  const setup = await testGame('10GH38G', 7, 7),
    { addPlayer, addUnit, game, world } = setup,
    // civ1-unit's orders are owed in the package's own registry, not the game's.
    dependencies = {
      ...setup.dependencies,
      pendingEffectRegistry: pendingEffectRegistryInstance,
    },
    player = addPlayer(),
    order = (unit: Unit, policy: TerrainPolicy): boolean =>
      new TerrainWork(
        dependencies,
        knowledge,
        policy,
        (): Promise<void> => Promise.resolve()
      ).order(new UnitOrder(player, unit));

  game.rules.register(
    new Tiles(new Effect((city: City) => city.tile().getSurroundingArea(2)))
  );

  if (shared) {
    game.rules.register(
      new SharedJob(
        new Effect(
          (BusyRule: typeof Busy): boolean => BusyRule.name === 'BuildingMine'
        )
      ),
      new SharedWork(
        new Effect(() => ({
          keepsWork: false,
          takesFrom: (unit: Unit, others: Unit[]): Unit[] => others,
          units: game.units,
        }))
      )
    );
  }

  game.cities.register(
    new City(player, world.get(3, 3), 'City', game.rules, game.workedTiles)
  );

  const miner = addUnit(Settlers, player, 3, 1),
    helper = addUnit(Settlers, player, 1, 3);

  expect(order(miner, policy())).true;
  expect(miner.busy()!.constructor.name).to.equal('BuildingMine');

  return { ...setup, dependencies, helper, miner, order, player };
};

describe('TerrainWork where workers share their work', (): void => {
  const choose = (
    { dependencies, helper, player }: Awaited<ReturnType<typeof setUp>>,
    jobs: TerrainPolicy = policy()
  ): string | null => {
    const job = chooseTerrainJob(
      dependencies,
      player,
      memoryRegistryInstance.memoryFor(player),
      jobs,
      helper
    );

    return job && `${job.improvement} ${at(job.tile)}`;
  };

  it('should help with a long job where there is nothing else to do, only where the rules share the work', async (): Promise<void> => {
    expect(choose(await setUp(true))).to.equal('mine 3,1');
    expect(choose(await setUp(false))).to.equal(null);
  });

  it('should help before doing a job of its own worth less, and not before one worth more', async (): Promise<void> => {
    const shared = await setUp(true),
      off = await setUp(false);

    expect(choose(shared, policy({ '1,4': 0.5 }))).to.equal('mine 3,1');
    expect(choose(off, policy({ '1,4': 0.5 }))).to.equal('road 1,4');
    expect(choose(shared, policy({ '1,4': 10 }))).to.equal('road 1,4');
  });

  it('should not have a third worker at a job', async (): Promise<void> => {
    const game = await setUp(true),
      third = game.addUnit(Settlers, game.player, 4, 3);

    expect(game.order(third, policy())).true;
    expect(
      at(
        terrainJobs(memoryRegistryInstance.memoryFor(game.player)).get(third)!
          .tile
      )
    ).to.equal('3,1');
    expect(choose(game)).to.equal(null);
  });

  it('should leave a job too near its end for the walk to be worth it', async (): Promise<void> => {
    const game = await setUp(true);

    // As if it had been worked on for all but the last turn or two.
    game.dependencies.pendingEffectRegistry.entries().forEach((effect) =>
      effect.setData({
        ...effect.data(),
        work: String(Number(effect.data().cost) - 1),
      })
    );

    expect(choose(game)).to.equal(null);
  });

  it('should leave alone a worker busy at something that is not shared', async (): Promise<void> => {
    const game = await setUp(true),
      jobs = policy({ '5,3': 10 }),
      builder = game.addUnit(Settlers, game.player, 5, 3);

    expect(game.order(builder, jobs)).true;
    expect(builder.busy()!.constructor.name).to.equal('BuildingRoad');
    expect(choose(game, jobs)).to.equal('mine 3,1');
  });

  it('should walk to the other worker, join it, and finish the job sooner, as a standing order', async (): Promise<void> => {
    const [shared, off] = await Promise.all(
      [true, false].map(async (on: boolean): Promise<number> => {
        const { game, helper, miner, order, world } = await setUp(on);

        for (let turns = 1; turns < 40; turns++) {
          game.turn.increment();

          for (const unit of [miner, helper]) {
            unit.moves().set(unit.movement());

            const busy = unit.busy();

            if (!busy) {
              unit.setActive();
            } else if (busy.validate()) {
              busy.process();
            }
          }

          if (
            game.tileImprovements
              .getByTile(world.get(3, 1))
              .some((improvement) => improvement instanceof Mine)
          ) {
            // One mine, and nobody left at it.
            expect(
              game.tileImprovements
                .getByTile(world.get(3, 1))
                .filter((improvement) => improvement instanceof Mine).length
            ).to.equal(1);
            expect(miner.busy()).to.equal(null);
            expect(helper.busy()).to.equal(null);
            expect(at(helper.tile())).to.equal(on ? '3,1' : '1,3');

            return turns;
          }

          if (!helper.busy()) {
            order(helper, policy());
          }
        }

        return Infinity;
      })
    );

    expect(shared).to.be.lessThan(off);
  });

  it('should not count a job to help with as one still open', async (): Promise<void> => {
    const { dependencies, player, world } = await setUp(true);

    expect(
      hasOpenTerrainJob(
        dependencies,
        player,
        memoryRegistryInstance.memoryFor(player),
        policy(),
        new Set(world.entries())
      )
    ).false;
  });
});
