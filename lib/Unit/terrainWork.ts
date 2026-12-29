// Generic: a worker's terrain job (civ-clone/web-renderer#234): it picks the tile around the player's cities whose
//  improvement is worth most for the time it takes to get there and do it, by the ruleset's `TerrainPolicy`, claims
//  it, walks there, and does it. Then it picks the next. No two of the player's workers claim the same tile, nor a tile
//  some unit of the player's is heading for, such as a city site, except to help with a job where the rules have workers
//  share their work.
import Memory, { claimedTiles } from '@civ-clone/base-strategy-ai/lib/Memory';
import {
  ActionLookup,
  lookupActions,
} from '@civ-clone/base-strategy-ai/lib/actionLookup';
import Action from '@civ-clone/core-unit/Action';
import City from '@civ-clone/core-city/City';
import Dependencies from '@civ-clone/base-strategy-ai/lib/Dependencies';
import Path from '@civ-clone/core-world-path/Path';
import Player from '@civ-clone/core-player/Player';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { noOrders } from '@civ-clone/base-strategy-ai/lib/Unit/orders';
import reachableTiles, {
  mayEnter,
} from '@civ-clone/base-strategy-ai/lib/Unit/reachable';
import TerrainJobTiles from '../../Rules/TerrainJobTiles';
import TerrainJobs from '../../Rules/TerrainJobs';
import { mayWorkTerrain } from '../../Rules/TerrainWorkSite';
import SharedWork from '@civ-clone/core-unit/Rules/SharedWork';
import { workRate } from '@civ-clone/core-unit/workRate';
import { workWithHelp } from '@civ-clone/core-unit/sharedWork';

// A job's name. The ruleset names its own: an improvement (`irrigation`, `mine`, `railroad`, `road`, which need no
//  `action`) or anything else a worker can do to a tile, such as changing its terrain (civ-clone/web-renderer#353),
//  given with the action it takes.
export type TerrainImprovement = string;

// What doing `improvement` to a tile would be worth, by the ruleset: `value` each turn once it's done, for the
//  `turns` of a worker's work it takes. `action` is the worker's action for it, by its `ActionLookup` name
//  (`clearSwamp`, say); the four improvements above have theirs already.
export interface TerrainJobValue {
  improvement: TerrainImprovement;
  action?: keyof ActionLookup;
  value: number;
  turns: number;
}

// The ruleset's part. `simple-ai-client`'s `Civ1/terrain` has Civ1's.
export interface TerrainPolicy {
  // What each improvement `tile` could still have is worth to `player`, if anything. A tile not worth improving has
  //  none.
  jobs(
    dependencies: Dependencies,
    player: Player,
    tile: Tile
  ): TerrainJobValue[];
  // How many of the player's workers to keep on terrain jobs even while there are city sites for them to settle.
  workersWanted(dependencies: Dependencies, player: Player): number;
  // The tiles a worker may be sent to: the tiles of the player's cities if the ruleset doesn't say. A job that leads to
  //  a better one can be on a tile no city works (civ-clone/web-renderer#426).
  tiles?(dependencies: Dependencies, player: Player): Tile[];
}

// What each improvement `tile` could still have is worth to `player`: by `policy`, and by the `TerrainJobs` rules.
export const jobsOn = (
  dependencies: Dependencies,
  player: Player,
  policy: TerrainPolicy,
  tile: Tile
): TerrainJobValue[] => [
  ...policy.jobs(dependencies, player, tile),
  ...dependencies.ruleRegistry.process(TerrainJobs, tile, player).flat(),
];

export interface TerrainJob {
  improvement: TerrainImprovement;
  action?: keyof ActionLookup;
  tile: Tile;
}

const actionFor: { [improvement: string]: keyof ActionLookup } = {
  irrigation: 'buildIrrigation',
  mine: 'buildMine',
  railroad: 'buildRailroad',
  road: 'buildRoad',
};

// The worker's action for `job`, by its `ActionLookup` name.
const actionOf = ({ action, improvement }: TerrainJob): keyof ActionLookup =>
  action ?? actionFor[improvement] ?? improvement;

// The tiles a worker may be sent to, by `policy`, and by the `TerrainJobTiles` rules: each once.
const candidateTiles = (
  dependencies: Dependencies,
  player: Player,
  policy: TerrainPolicy
): Tile[] => [
  ...new Set<Tile>([
    ...(policy.tiles
      ? policy.tiles(dependencies, player)
      : dependencies.cityRegistry
          .getByPlayer(player)
          .flatMap((city: City): Tile[] => city.tiles().entries())),
    ...dependencies.ruleRegistry.process(TerrainJobTiles, player).flat(),
  ]),
];

// Each player's workers' jobs, kept beside its memory.
const jobsByMemory: WeakMap<Memory, Map<Unit, TerrainJob>> = new WeakMap();

// How many jobs a worker tries to find a path to in a turn, best first, before giving up until its next turn.
export const PATH_TRIES = 3;

// How long a worker remembers each tile it found no path to, so that it doesn't search for one again each turn.
export const UNPATHABLE_TURNS = 10;

// The tiles each of the player's workers found no path to, each with the turn it found none.
const unpathableByMemory: WeakMap<
  Memory,
  Map<Unit, Map<Tile, number>>
> = new WeakMap();

// The tiles `unit` found no path to in the last `UNPATHABLE_TURNS` turns, each with the turn it found none, to add to.
//  Each is forgotten `UNPATHABLE_TURNS` turns after its own turn, however recently the others were found.
export const unpathableTiles = (
  memory: Memory,
  unit: Unit,
  turn: number
): Map<Tile, number> => {
  let byUnit = unpathableByMemory.get(memory);

  if (!byUnit) {
    byUnit = new Map();

    unpathableByMemory.set(memory, byUnit);
  }

  [...byUnit.keys()]
    .filter((other: Unit): boolean => other.destroyed())
    .forEach((other: Unit): boolean => byUnit!.delete(other));

  let tiles = byUnit.get(unit);

  if (!tiles) {
    tiles = new Map();

    byUnit.set(unit, tiles);
  }

  [...tiles.entries()]
    .filter(([, found]): boolean => turn - found >= UNPATHABLE_TURNS)
    .forEach(([tile]): boolean => tiles!.delete(tile));

  return tiles;
};

// How long the player remembers a job a worker found it had no action for, such as irrigation with no water beside
//  the tile, unless what's around the tile changes sooner (`jobCircumstances`). Only `hasOpenTerrainJob` uses it: at
//  worst, once a period, a city builds a worker for jobs none could do, which finds that out again.
export const UNDOABLE_TURNS = 20;

// A job a worker had no action for: the turn it found that, and the circumstances it found it in.
interface UndoableJob {
  circumstances: string;
  turn: number;
}

// The jobs the player's workers found they had no action for, by tile and improvement.
const undoableByMemory: WeakMap<
  Memory,
  Map<Tile, Map<TerrainImprovement, UndoableJob>>
> = new WeakMap();

const undoableJobsFor = (
  memory: Memory
): Map<Tile, Map<TerrainImprovement, UndoableJob>> => {
  let undoable = undoableByMemory.get(memory);

  if (!undoable) {
    undoable = new Map();

    undoableByMemory.set(memory, undoable);
  }

  return undoable;
};

// What a job's doability could depend on, whatever the ruleset, as a key that changes when any of it does: the terrain
//  and the improvements on the tile and the tiles around it (irrigation from an irrigated neighbour, say, or from a
//  Forest cleared to Plains), each by kind, so that one improvement replacing another counts as a change
//  (civ-clone/web-renderer#255), and the advances the player has (roads on Rivers with Bridge Building, say). Anything
//  else is caught by `UNDOABLE_TURNS`.
const jobCircumstances = (
  dependencies: Dependencies,
  player: Player,
  tile: Tile
): string => {
  const surroundings = [tile, ...tile.getNeighbours()]
      .map((tile: Tile): string =>
        [
          tile.terrain().constructor.name,
          ...dependencies.tileImprovementRegistry
            .getByTile(tile)
            .map((improvement): string => improvement.constructor.name)
            .sort(),
        ].join('+')
      )
      .join(','),
    advances = dependencies.playerResearchRegistry
      .getBy('player', player)
      .reduce(
        (total: number, research: PlayerResearch): number =>
          total + research.complete().length,
        0
      );

  return `${surroundings}:${advances}`;
};

// Notes that a worker of the player's has no action for `improvement` on `tile`.
export const rememberUndoableJob = (
  dependencies: Dependencies,
  player: Player,
  memory: Memory,
  { improvement, tile }: TerrainJob
): void => {
  const undoable = undoableJobsFor(memory);

  if (!undoable.has(tile)) {
    undoable.set(tile, new Map());
  }

  undoable.get(tile)!.set(improvement, {
    circumstances: jobCircumstances(dependencies, player, tile),
    turn: dependencies.turn.value(),
  });
};

// Whether a worker of the player's found it had no action for `improvement` on `tile`, in the last `UNDOABLE_TURNS`
//  turns and with nothing around the tile changed since. Anything older or changed is forgotten.
export const isKnownUndoable = (
  dependencies: Dependencies,
  player: Player,
  memory: Memory,
  { improvement, tile }: TerrainJob
): boolean => {
  const byImprovement = undoableJobsFor(memory).get(tile),
    found = byImprovement?.get(improvement);

  if (!found) {
    return false;
  }

  if (
    dependencies.turn.value() - found.turn < UNDOABLE_TURNS &&
    found.circumstances === jobCircumstances(dependencies, player, tile)
  ) {
    return true;
  }

  byImprovement!.delete(improvement);

  return false;
};

// The player's workers' jobs, less those of workers that have since been destroyed.
export const terrainJobs = (memory: Memory): Map<Unit, TerrainJob> => {
  let jobs = jobsByMemory.get(memory);

  if (!jobs) {
    jobs = new Map();

    jobsByMemory.set(memory, jobs);
  }

  [...jobs.keys()]
    .filter((unit: Unit): boolean => unit.destroyed())
    .forEach((unit: Unit): boolean => jobs!.delete(unit));

  return jobs;
};

// Whether `job` is still worth doing: the policy, or a rule (`TerrainJobs`), still values that improvement of its tile.
const stillWorthDoing = (
  dependencies: Dependencies,
  player: Player,
  policy: TerrainPolicy,
  unit: Unit,
  job: TerrainJob
): boolean =>
  jobsOn(dependencies, player, policy, job.tile).some(
    ({ improvement, value }: TerrainJobValue): boolean =>
      improvement === job.improvement && value > 0
  ) &&
  // Nor once the rules refuse it: a border that has moved away from the tile, say (`TerrainWorkSite`).
  mayWorkTerrain(
    dependencies.ruleRegistry,
    job.tile,
    player,
    job.improvement,
    unit
  );

// The jobs `unit` could help another of the player's workers finish, where the rules have workers on a tile share their
//  work (`SharedWork`, civ-clone/web-renderer#1059), each with what it's worth for the turns, as a job of its own has:
//  the part of the job the help saves, for the turns the helper spends walking there and working. So a walk long enough
//  to leave little to do is worth little, and a job of its own nearby, worth as much, comes first.
//
// Only a job one worker is at, by itself: another on its way there is help enough, and a third would add less. With no
//  such rule there are none, and nothing else is asked.
const jobsToHelpWith = (
  dependencies: Dependencies,
  player: Player,
  jobs: Map<Unit, TerrainJob>,
  policy: TerrainPolicy,
  unit: Unit,
  allowed: (tile: Tile) => boolean
): [TerrainJob, number][] => {
  if (dependencies.ruleRegistry.get(SharedWork).length === 0) {
    return [];
  }

  const context = {
      pendingEffects: dependencies.pendingEffectRegistry,
      ruleRegistry: dependencies.ruleRegistry,
      turn: dependencies.turn,
    },
    rate = workRate(unit, dependencies.ruleRegistry),
    others = [...jobs.entries()].filter(([other]): boolean => other !== unit);

  return others
    .filter(
      ([worker, { tile }]): boolean =>
        worker.tile() === tile &&
        others.filter(([, job]): boolean => job.tile === tile).length === 1 &&
        allowed(tile)
    )
    .flatMap(([worker, job]): [TerrainJob, number][] => {
      const help = workWithHelp(
        worker,
        unit,
        job.tile.distanceFrom(unit.tile()),
        context
      );

      if (!help || help.helped >= help.alone) {
        return [];
      }

      const worth = jobsOn(dependencies, player, policy, job.tile).find(
        ({ improvement }: TerrainJobValue): boolean =>
          improvement === job.improvement
      );

      if (
        !worth ||
        worth.value <= 0 ||
        !mayWorkTerrain(
          dependencies.ruleRegistry,
          job.tile,
          player,
          job.improvement,
          unit
        )
      ) {
        return [];
      }

      return [
        [
          { ...job },
          // A policy's `turns` are a worker's at a rate of 1, so a faster one's are weighed as the same here.
          (worth.value * (help.alone - help.helped)) /
            help.job /
            (Math.max(1, help.helped) * rate),
        ],
      ];
    });
};

// The best job for `unit` on the tiles of the player's cities: worth most for the turns it takes to walk there and do
//  it, on a tile it can reach that no other unit of the player's has claimed, and that it could actually do there; or
//  helping another worker with its job, where that's worth more (`jobsToHelpWith`). Not on any of `excluded`.
export const chooseTerrainJob = (
  dependencies: Dependencies,
  player: Player,
  memory: Memory,
  policy: TerrainPolicy,
  unit: Unit,
  excluded: Set<Tile> = new Set()
): TerrainJob | null => {
  const jobs = terrainJobs(memory),
    reachable = reachableTiles(unit),
    // Where the player's other units are heading, or working.
    claimed = new Set<Tile>([
      ...[...memory.unitTargetData.entries()]
        .filter(([other]): boolean => other !== unit)
        .map(([, tile]): Tile => tile),
      ...[...memory.unitPathData.entries()]
        .filter(([other]): boolean => other !== unit)
        .map(([, path]): Tile => path.end()),
      ...[...jobs.entries()]
        .filter(([other]): boolean => other !== unit)
        .map(([, job]): Tile => job.tile),
    ]),
    tiles = candidateTiles(dependencies, player, policy),
    // `unit.actions` creates `Action`s, so each tile is asked about once at most.
    possible = new Map<Tile, ActionLookup>(),
    actionsAt = (tile: Tile): ActionLookup => {
      if (!possible.has(tile)) {
        possible.set(tile, lookupActions(unit.actions(tile, tile)));
      }

      return possible.get(tile)!;
    },
    mayGoTo = (tile: Tile): boolean =>
      !excluded.has(tile) &&
      (reachable === null || reachable.has(tile)) &&
      // Nor a tile the rules keep the worker off (`CanEnter`, civ-clone/web-renderer#1897).
      mayEnter(unit, tile, dependencies.ruleRegistry);

  const ranked = tiles
    .filter(
      (tile: Tile): boolean =>
        tile.isLand() &&
        dependencies.cityRegistry.getByTile(tile) === null &&
        !claimed.has(tile) &&
        mayGoTo(tile)
    )
    .flatMap((tile: Tile): [TerrainJob, number][] =>
      jobsOn(dependencies, player, policy, tile)
        .filter(
          ({ improvement, value }: TerrainJobValue): boolean =>
            value > 0 &&
            // Nor a job the rules refuse the player there (`TerrainWorkSite`): asked last, as most jobs have no value.
            mayWorkTerrain(
              dependencies.ruleRegistry,
              tile,
              player,
              improvement,
              unit
            )
        )
        .map(
          ({
            improvement,
            action,
            value,
            turns,
          }: TerrainJobValue): [TerrainJob, number] => [
            action ? { improvement, action, tile } : { improvement, tile },
            value / (turns + tile.distanceFrom(unit.tile())),
          ]
        )
    )
    // Last, so that a job of its own worth as much comes first.
    .concat(jobsToHelpWith(dependencies, player, jobs, policy, unit, mayGoTo))
    .sort(([, a], [, b]): number => b - a);

  // Best first, until one the worker could do: each tile is asked about once however many of its jobs are ranked.
  for (const [job] of ranked) {
    if (actionsAt(job.tile)[actionOf(job)]) {
      return job;
    }

    // With no moves left a unit is offered no actions at all, which says nothing about the job.
    if (unit.moves().value() >= 0.1) {
      rememberUndoableJob(dependencies, player, memory, job);
    }
  }

  return null;
};

// Whether a worker on `reachable` tiles would find a terrain job no unit of the player's has claimed, by the policy, on
//  the tiles it names (`TerrainPolicy#tiles`): for production, whether a worker built now would have something to do
//  (`lib/Civ1/buildItemInCity`). It can't ask whether a worker could do the job there, as `chooseTerrainJob` does, which takes a unit with moves left, so it
//  leaves out the jobs the player's workers have found they have no action for (`isKnownUndoable`).
export const hasOpenTerrainJob = (
  dependencies: Dependencies,
  player: Player,
  memory: Memory,
  policy: TerrainPolicy,
  reachable: Set<Tile>
): boolean => {
  const claimed = claimedTiles(memory);

  terrainJobs(memory).forEach((job: TerrainJob): void => {
    claimed.add(job.tile);
  });

  return candidateTiles(dependencies, player, policy).some(
    (tile: Tile): boolean =>
      reachable.has(tile) &&
      !claimed.has(tile) &&
      dependencies.cityRegistry.getByTile(tile) === null &&
      jobsOn(dependencies, player, policy, tile).some(
        ({ improvement, value }: TerrainJobValue): boolean =>
          value > 0 &&
          !isKnownUndoable(dependencies, player, memory, {
            improvement,
            tile,
          }) &&
          mayWorkTerrain(dependencies.ruleRegistry, tile, player, improvement)
      )
  );
};

// Forgets `unit`'s job, and the path to it, so nothing sends the unit on to a job it no longer has.
export const dropTerrainJob = (memory: Memory, unit: Unit): void => {
  const jobs = terrainJobs(memory),
    job = jobs.get(unit);

  if (!job) {
    return;
  }

  jobs.delete(unit);

  if (memory.unitPathData.get(unit)?.end() === job.tile) {
    memory.unitPathData.delete(unit);
  }
};

// Starts `job` if `unit` is on its tile and can. Returns whether it did.
const startJob = (
  unit: Unit,
  job: TerrainJob,
  actions: ActionLookup
): boolean => {
  const action = actions[actionOf(job)];

  if (unit.tile() !== job.tile || !action) {
    return false;
  }

  unit.action(action as Action);

  return true;
};

// What a worker does next with its terrain job (`planTerrainJob`): `true`, it has started the job where it stands;
//  `false`, it has no job to get on with; or the job, whose tile it has a path to in its player's memory.
export type TerrainJobPlan = boolean | TerrainJob;

// Carries on with `unit`'s job, or picks one, up to where the worker sets off for it: starts the job if it stands on
//  the job's tile, otherwise finds a path there (the next best job each time there's none, up to `PATH_TRIES`
//  searches). `actions` are what the unit can do where it stands.
export const planTerrainJob = (
  dependencies: Dependencies,
  player: Player,
  memory: Memory,
  policy: TerrainPolicy,
  unit: Unit,
  actions: ActionLookup
): TerrainJobPlan => {
  const jobs = terrainJobs(memory),
    turn = dependencies.turn.value(),
    // A job's tile can be reachable by its terrain and still have no path to it: those are tried no more for a while.
    unpathable = unpathableTiles(memory, unit, turn);

  let job = jobs.get(unit);

  if (job && !stillWorthDoing(dependencies, player, policy, unit, job)) {
    dropTerrainJob(memory, unit);

    job = undefined;
  }

  // The job, and a path to it: the next best each time there's none, up to `PATH_TRIES` searches.
  for (let searches = 0; ; ) {
    if (!job) {
      job =
        chooseTerrainJob(
          dependencies,
          player,
          memory,
          policy,
          unit,
          new Set(unpathable.keys())
        ) ?? undefined;

      if (!job) {
        return false;
      }

      jobs.set(unit, job);
    }

    if (startJob(unit, job, actions)) {
      return true;
    }

    if (unit.tile() === job.tile) {
      // It can't do the job after all.
      dropTerrainJob(memory, unit);

      return false;
    }

    if (memory.unitPathData.get(unit)?.end() === job.tile) {
      return job;
    }

    const path = Path.for(
      unit,
      unit.tile(),
      job.tile,
      dependencies.pathFinderRegistry
    );

    if (path) {
      memory.unitPathData.set(unit, path);

      return job;
    }

    unpathable.set(job.tile, turn);
    jobs.delete(unit);
    job = undefined;

    if (++searches >= PATH_TRIES) {
      return false;
    }
  }
};

// Once the worker has walked as far towards `job` as it will this turn: starts the job if it's there with moves left,
//  or stands it down for the turn.
export const finishTerrainJob = (
  dependencies: Dependencies,
  unit: Unit,
  job: TerrainJob
): void => {
  if (
    unit.active() &&
    unit.moves().value() >= 0.1 &&
    !startJob(unit, job, lookupActions(unit.actions()))
  ) {
    noOrders(dependencies, unit);
  }
};

// Walks the worker towards its job's tile along the path in its player's memory, stopping where the path ends. The
//  computer players' is their move executor.
export type TerrainTravel = () => Promise<void>;

// Carries on with `unit`'s job, or picks one: walks it towards its job's tile (`travel`), or does the job there.
//  Returns whether it had a job to get on with. `actions` are what the unit can do where it stood at the start of its
//  turn.
export const terrainWork = async (
  dependencies: Dependencies,
  player: Player,
  memory: Memory,
  policy: TerrainPolicy,
  unit: Unit,
  actions: ActionLookup,
  travel: TerrainTravel
): Promise<boolean> => {
  const plan = planTerrainJob(
    dependencies,
    player,
    memory,
    policy,
    unit,
    actions
  );

  if (typeof plan === 'boolean') {
    return plan;
  }

  await travel();

  finishTerrainJob(dependencies, unit, plan);

  return true;
};

export default terrainWork;
