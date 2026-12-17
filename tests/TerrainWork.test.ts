import { Settlers, Warrior } from '@civ-clone/civ1-unit/Units';
import { Irrigation, Mine } from '@civ-clone/civ1-world/TileImprovements';
import {
  TerrainPolicy,
  chooseTerrainJob,
  hasOpenTerrainJob,
  isKnownUndoable,
  rememberUndoableJob,
  terrainJobs,
} from '../lib/Unit/terrainWork';
import testGame, { TestGame, knowledge } from './lib/testGame';
import City from '@civ-clone/core-city/City';
import Effect from '@civ-clone/core-rule/Effect';
import Player from '@civ-clone/core-player/Player';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import TerrainWork from '../Strategies/Unit/TerrainWork';
import TerrainJobTiles from '../Rules/TerrainJobTiles';
import TerrainJobs from '../Rules/TerrainJobs';
import TerrainWorkSite, { isRouteJob } from '../Rules/TerrainWorkSite';
import Tiles from '@civ-clone/core-city/Rules/Tiles';
import Tile from '@civ-clone/core-world/Tile';
import UnitOrder from '@civ-clone/base-strategy-ai/PlayerActions/UnitOrder';
import { expect } from 'chai';
import { instance as memoryRegistryInstance } from '@civ-clone/base-strategy-ai/lib/MemoryRegistry';

const at = (tile: Tile): string => `${tile.x()},${tile.y()}`;

// A road wanted on `x`, `y` alone.
const roadOn = (x: number, y: number): TerrainPolicy => ({
  jobs: (dependencies, player, tile) =>
    tile.x() === x && tile.y() === y
      ? [{ improvement: 'road', value: 10, turns: 2 }]
      : [],
  workersWanted: () => 0,
});

const setUp = async (
  map: string = '49G'
): Promise<TestGame & { player: Player; settlers: Settlers }> => {
  const setup = await testGame(map, 7, 7),
    player = setup.addPlayer();

  // A city's tiles are the ruleset's: here, everything within two tiles.
  setup.game.rules.register(
    new Tiles(new Effect((city: City) => city.tile().getSurroundingArea(2)))
  );

  const city = new City(
    player,
    setup.world.get(3, 3),
    'City',
    setup.game.rules,
    setup.game.workedTiles
  );

  setup.game.cities.register(city);

  return {
    ...setup,
    player,
    settlers: setup.addUnit(Settlers, player, 1, 3),
  };
};

describe('TerrainWork', (): void => {
  it('should walk a worker to its job as a standing order, without settling', async (): Promise<void> => {
    const { dependencies, player, settlers } = await setUp(),
      terrainWork = new TerrainWork(
        dependencies,
        { ...knowledge, shouldBuildCity: (): boolean => true },
        roadOn(3, 1),
        (): Promise<void> => {
          throw new Error('An order walks the unit itself.');
        }
      );

    expect(terrainWork.order(new UnitOrder(player, settlers))).true;
    expect(at(settlers.tile())).to.equal('2,2');
    expect(
      at(
        terrainJobs(memoryRegistryInstance.memoryFor(player)).get(settlers)!
          .tile
      )
    ).to.equal('3,1');
  });

  it('should start the job on its tile', async (): Promise<void> => {
    const { dependencies, player, settlers } = await setUp(),
      terrainWork = new TerrainWork(
        dependencies,
        knowledge,
        roadOn(1, 3),
        (): Promise<void> => Promise.resolve()
      );

    expect(terrainWork.order(new UnitOrder(player, settlers))).true;
    expect(settlers.busy()).to.not.equal(null);
  });

  it('should hand the worker back with no job to do', async (): Promise<void> => {
    const { dependencies, player, settlers } = await setUp();

    expect(
      new TerrainWork(
        dependencies,
        knowledge,
        { jobs: () => [], workersWanted: () => 0 },
        (): Promise<void> => Promise.resolve()
      ).order(new UnitOrder(player, settlers))
    ).false;
    expect(at(settlers.tile())).to.equal('1,3');
  });

  it('should hand the worker back when another player’s unit is near', async (): Promise<void> => {
    const { addPlayer, addUnit, dependencies, player, settlers } =
      await setUp();

    addUnit(Warrior, addPlayer(), 0, 3);

    expect(
      new TerrainWork(
        dependencies,
        knowledge,
        roadOn(3, 1),
        (): Promise<void> => Promise.resolve()
      ).order(new UnitOrder(player, settlers))
    ).false;
    expect(at(settlers.tile())).to.equal('1,3');
  });

  it('should travel the computer players’ way, and settle rather than work on its way to a city site', async (): Promise<void> => {
    const { dependencies, player, settlers, world } = await setUp(),
      memory = memoryRegistryInstance.memoryFor(player),
      travelled: string[] = [];

    expect(
      await new TerrainWork(
        dependencies,
        knowledge,
        roadOn(3, 1),
        async (dependencies, travelPlayer, memory, knowledge, unit) => {
          travelled.push(at(memory.unitPathData.get(unit)!.end()));
        }
      ).attempt(new PlayerAction(player, settlers))
    ).true;
    expect(travelled).to.eql(['3,1']);

    // On its way to a city site.
    memory.unitTargetData.set(settlers, world.get(6, 6));

    expect(
      await new TerrainWork(
        dependencies,
        knowledge,
        roadOn(3, 1),
        (): Promise<void> => Promise.resolve()
      ).attempt(new PlayerAction(player, settlers))
    ).false;
    expect(terrainJobs(memoryRegistryInstance.memoryFor(player)).has(settlers))
      .false;
  });

  it('should only handle workers', async (): Promise<void> => {
    const { addUnit, dependencies, player, settlers } = await setUp(),
      terrainWork = new TerrainWork(
        dependencies,
        knowledge,
        roadOn(3, 1),
        (): Promise<void> => Promise.resolve()
      );

    expect(terrainWork.handles(new PlayerAction(player, settlers))).true;
    expect(
      terrainWork.handles(
        new PlayerAction(player, addUnit(Warrior, player, 5, 5))
      )
    ).false;
  });
  it('should do a job by the action the policy names for it', async (): Promise<void> => {
    // A Swamp on 1,3, where the Settlers stand.
    const { dependencies, player, settlers } = await setUp('22GS26G'),
      terrainWork = new TerrainWork(
        dependencies,
        knowledge,
        {
          jobs: (dependencies, player, tile) =>
            tile.x() === 1 && tile.y() === 3
              ? [
                  {
                    improvement: 'clearSwamp',
                    action: 'clearSwamp',
                    value: 10,
                    turns: 14,
                  },
                ]
              : [],
          workersWanted: () => 0,
        },
        (): Promise<void> => Promise.resolve()
      );

    expect(terrainWork.order(new UnitOrder(player, settlers))).true;
    expect(settlers.busy()?.constructor.name).to.equal('ClearingSwamp');
    expect(
      terrainJobs(memoryRegistryInstance.memoryFor(player)).get(settlers)
    ).to.include({ improvement: 'clearSwamp', action: 'clearSwamp' });
  });

  it('should send a worker only to the tiles the policy names, when it names them', async (): Promise<void> => {
    const { dependencies, player, settlers, world } = await setUp(),
      // 6,0 is outside the city's tiles.
      policy = roadOn(6, 0);

    expect(
      new TerrainWork(
        dependencies,
        knowledge,
        policy,
        (): Promise<void> => Promise.resolve()
      ).order(new UnitOrder(player, settlers))
    ).false;

    expect(
      new TerrainWork(
        dependencies,
        knowledge,
        { ...policy, tiles: () => [world.get(6, 0)] },
        (): Promise<void> => Promise.resolve()
      ).order(new UnitOrder(player, settlers))
    ).true;
    expect(
      at(
        terrainJobs(memoryRegistryInstance.memoryFor(player)).get(settlers)!
          .tile
      )
    ).to.equal('6,0');
  });

  it('should forget a job it had no action for when a neighbour’s improvement is replaced by another', async (): Promise<void> => {
    const { dependencies, game, player, world } = await setUp(),
      memory = memoryRegistryInstance.memoryFor(player),
      job = { improvement: 'irrigation', tile: world.get(1, 1) },
      mine = new Mine(world.get(1, 0));

    game.tileImprovements.register(mine);
    rememberUndoableJob(dependencies, player, memory, job);

    expect(isKnownUndoable(dependencies, player, memory, job)).true;

    game.tileImprovements.unregister(mine);
    game.tileImprovements.register(new Irrigation(world.get(1, 0)));

    expect(isKnownUndoable(dependencies, player, memory, job)).false;
  });

  describe('TerrainJobs', (): void => {
    // An add-on's job on 3,1, done with an action the worker has.
    const ownJob = (asked: Player[] = [], value = 100): TerrainJobs =>
      new TerrainJobs(
        new Effect((tile: Tile, player: Player) => {
          asked.push(player);

          return at(tile) === '3,1'
            ? [{ improvement: 'camp', action: 'buildRoad', value, turns: 2 }]
            : [];
        })
      );

    it("should choose a rule's job beside the policy's, by what each is worth", async (): Promise<void> => {
      const { dependencies, game, player, settlers } = await setUp(),
        memory = memoryRegistryInstance.memoryFor(player),
        asked: Player[] = [],
        choose = () =>
          chooseTerrainJob(
            dependencies,
            player,
            memory,
            roadOn(1, 1),
            settlers
          )!,
        rule = ownJob(asked);

      expect(at(choose().tile)).to.equal('1,1');

      game.rules.register(rule);
      expect(choose().improvement).to.equal('camp');
      expect(choose().action).to.equal('buildRoad');
      expect(at(choose().tile)).to.equal('3,1');
      expect(asked.every((asker): boolean => asker === player)).true;

      // Worth next to nothing, it comes after the policy's.
      game.rules.unregister(rule);
      game.rules.register(ownJob([], 0.001));
      expect(choose().improvement).to.equal('road');
    });

    it('should count as open work, and be refused as any other job is', async (): Promise<void> => {
      const { dependencies, game, player, settlers } = await setUp(),
        memory = memoryRegistryInstance.memoryFor(player),
        nothing: TerrainPolicy = { jobs: () => [], workersWanted: () => 0 },
        open = (): boolean =>
          hasOpenTerrainJob(
            dependencies,
            player,
            memory,
            nothing,
            new Set(settlers.tile().getSurroundingArea(5).entries())
          );

      expect(open()).false;
      game.rules.register(ownJob());
      expect(open()).true;
      game.rules.register(
        new TerrainWorkSite(
          new Effect(
            (tile: Tile, asker: Player, job: string): boolean => job !== 'camp'
          )
        )
      );
      expect(open()).false;
      expect(
        chooseTerrainJob(dependencies, player, memory, nothing, settlers)
      ).to.equal(null);
    });
  });

  it("should keep a worker to a rule's job from turn to turn, and start it by its action", async (): Promise<void> => {
    const { dependencies, game, player, settlers } = await setUp(),
      memory = memoryRegistryInstance.memoryFor(player),
      nothing: TerrainPolicy = { jobs: () => [], workersWanted: () => 0 },
      terrainWork = new TerrainWork(
        dependencies,
        knowledge,
        nothing,
        (): Promise<void> => Promise.resolve()
      ),
      order = (): boolean => {
        // A turn started.
        settlers.moves().set(1);
        settlers.setActive();

        return terrainWork.order(new UnitOrder(player, settlers));
      };

    game.rules.register(
      new TerrainJobs(
        new Effect((tile: Tile) =>
          at(tile) === '3,1'
            ? [{ improvement: 'camp', action: 'buildRoad', value: 5, turns: 2 }]
            : []
        )
      )
    );

    expect(order()).true;

    const job = terrainJobs(memory).get(settlers)!;

    expect(at(job.tile)).to.equal('3,1');
    expect(order()).true;
    // The same job, not one chosen afresh.
    expect(terrainJobs(memory).get(settlers)).to.equal(job);
    expect(at(settlers.tile())).to.equal('3,1');
    order();
    expect(settlers.busy()).to.not.equal(null);
  });

  it('should send a worker to a tile a rule adds, that no city of the player’s has', async (): Promise<void> => {
    const { dependencies, game, player, settlers, world } = await setUp(),
      memory = memoryRegistryInstance.memoryFor(player),
      beyond = roadOn(0, 3),
      asked: Player[] = [],
      open = (): boolean =>
        hasOpenTerrainJob(
          dependencies,
          player,
          memory,
          beyond,
          new Set(settlers.tile().getSurroundingArea(5).entries())
        ),
      choose = () =>
        chooseTerrainJob(dependencies, player, memory, beyond, settlers);

    expect(open()).false;
    expect(choose()).to.equal(null);

    game.rules.register(
      new TerrainJobTiles(
        new Effect((asker: Player) => {
          asked.push(asker);

          return [world.get(0, 3)];
        })
      )
    );

    expect(open()).true;
    expect(at(choose()!.tile)).to.equal('0,3');
    expect(asked.every((asker): boolean => asker === player)).true;
  });

  describe('TerrainWorkSite', (): void => {
    // A road wanted on 3,1 and irrigation on 1,1, worth more.
    const roadAndIrrigation: TerrainPolicy = {
      jobs: (dependencies, player, tile) =>
        tile.x() === 3 && tile.y() === 1
          ? [{ improvement: 'road', value: 10, turns: 2 }]
          : tile.x() === 1 && tile.y() === 1
          ? [{ improvement: 'irrigation', value: 100, turns: 2 }]
          : [],
      workersWanted: () => 0,
    };

    // Refuses every job but roads, everywhere, as Culture does outside a player's borders.
    const roadsOnly = (): TerrainWorkSite =>
      new TerrainWorkSite(
        new Effect(
          (tile: Tile, player: Player, job: string): boolean => job === 'road'
        )
      );

    it('should leave out a job a rule refuses, and take one it allows', async (): Promise<void> => {
      // Ocean along the top, so 1,1 can be irrigated.
      const { dependencies, game, player, settlers } = await setUp('7O42G'),
        memory = memoryRegistryInstance.memoryFor(player),
        choose = () =>
          chooseTerrainJob(
            dependencies,
            player,
            memory,
            roadAndIrrigation,
            settlers
          );

      // The irrigation, worth most, with no rule.
      expect(choose()!.improvement).to.equal('irrigation');

      game.rules.register(roadsOnly());

      const job = choose()!;

      expect(job.improvement).to.equal('road');
      expect(at(job.tile)).to.equal('3,1');
    });

    it('should name roads and railroads as the jobs that build routes, as the jobs name them', (): void => {
      expect(isRouteJob('road')).true;
      expect(isRouteJob('railroad')).true;
      expect(isRouteJob('irrigation')).false;
      expect(isRouteJob('cleanPollution')).false;
    });

    it('should tell the rule the tile, the player, the job and the worker', async (): Promise<void> => {
      const { dependencies, game, player, settlers } = await setUp(),
        asked: string[] = [];

      game.rules.register(
        new TerrainWorkSite(
          new Effect(
            (
              tile: Tile,
              asker: Player,
              job: string,
              unit: unknown
            ): boolean => {
              asked.push(
                `${at(tile)} ${job} ${asker === player} ${unit === settlers}`
              );

              return true;
            }
          )
        )
      );

      new TerrainWork(
        dependencies,
        knowledge,
        roadAndIrrigation,
        (): Promise<void> => Promise.resolve()
      ).order(new UnitOrder(player, settlers));

      expect(asked).to.include('1,1 irrigation true true');
    });

    it('should drop a job once a rule refuses it', async (): Promise<void> => {
      const { dependencies, game, player, settlers } = await setUp(),
        memory = memoryRegistryInstance.memoryFor(player),
        // Roads wanted on 1,1 and, worth less, on 3,1.
        terrainWork = new TerrainWork(
          dependencies,
          knowledge,
          {
            jobs: (dependencies, player, tile) =>
              tile.x() === 1 && tile.y() === 1
                ? [{ improvement: 'road', value: 100, turns: 2 }]
                : tile.x() === 3 && tile.y() === 1
                ? [{ improvement: 'road', value: 10, turns: 2 }]
                : [],
            workersWanted: () => 0,
          },
          (): Promise<void> => Promise.resolve()
        );

      expect(terrainWork.order(new UnitOrder(player, settlers))).true;
      expect(at(terrainJobs(memory).get(settlers)!.tile)).to.equal('1,1');

      // As a border that moves away from 1,1 would.
      game.rules.register(
        new TerrainWorkSite(
          new Effect((tile: Tile): boolean => at(tile) !== '1,1')
        )
      );
      terrainWork.order(new UnitOrder(player, settlers));

      // Its moves spent walking towards 1,1, it can't take up another job until its next turn.
      const job = terrainJobs(memory).get(settlers);

      expect(job && at(job.tile)).to.not.equal('1,1');
    });

    it('should count no open job a rule refuses', async (): Promise<void> => {
      const { dependencies, game, player, world } = await setUp(),
        memory = memoryRegistryInstance.memoryFor(player),
        irrigationOnly: TerrainPolicy = {
          jobs: (dependencies, player, tile) =>
            tile.x() === 1 && tile.y() === 1
              ? [{ improvement: 'irrigation', value: 100, turns: 2 }]
              : [],
          workersWanted: () => 0,
        },
        everywhere = new Set<Tile>(world.entries());

      expect(
        hasOpenTerrainJob(
          dependencies,
          player,
          memory,
          irrigationOnly,
          everywhere
        )
      ).true;

      game.rules.register(roadsOnly());

      expect(
        hasOpenTerrainJob(
          dependencies,
          player,
          memory,
          irrigationOnly,
          everywhere
        )
      ).false;
    });
  });
});
