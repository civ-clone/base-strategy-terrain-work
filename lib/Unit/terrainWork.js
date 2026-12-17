"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.terrainWork = exports.finishTerrainJob = exports.planTerrainJob = exports.dropTerrainJob = exports.hasOpenTerrainJob = exports.chooseTerrainJob = exports.terrainJobs = exports.isKnownUndoable = exports.rememberUndoableJob = exports.UNDOABLE_TURNS = exports.unpathableTiles = exports.UNPATHABLE_TURNS = exports.PATH_TRIES = exports.jobsOn = void 0;
// Generic: a worker's terrain job (civ-clone/web-renderer#234): it picks the tile around the player's cities whose
//  improvement is worth most for the time it takes to get there and do it, by the ruleset's `TerrainPolicy`, claims
//  it, walks there, and does it. Then it picks the next. No two of the player's workers claim the same tile, nor a tile
//  some unit of the player's is heading for, such as a city site.
const Memory_1 = require("@civ-clone/base-strategy-ai/lib/Memory");
const actionLookup_1 = require("@civ-clone/base-strategy-ai/lib/actionLookup");
const Path_1 = require("@civ-clone/core-world-path/Path");
const orders_1 = require("@civ-clone/base-strategy-ai/lib/Unit/orders");
const reachable_1 = require("@civ-clone/base-strategy-ai/lib/Unit/reachable");
const TerrainJobTiles_1 = require("../../Rules/TerrainJobTiles");
const TerrainJobs_1 = require("../../Rules/TerrainJobs");
const TerrainWorkSite_1 = require("../../Rules/TerrainWorkSite");
// What each improvement `tile` could still have is worth to `player`: by `policy`, and by the `TerrainJobs` rules.
const jobsOn = (dependencies, player, policy, tile) => [
    ...policy.jobs(dependencies, player, tile),
    ...dependencies.ruleRegistry.process(TerrainJobs_1.default, tile, player).flat(),
];
exports.jobsOn = jobsOn;
const actionFor = {
    irrigation: 'buildIrrigation',
    mine: 'buildMine',
    railroad: 'buildRailroad',
    road: 'buildRoad',
};
// The worker's action for `job`, by its `ActionLookup` name.
const actionOf = ({ action, improvement }) => { var _a; return (_a = action !== null && action !== void 0 ? action : actionFor[improvement]) !== null && _a !== void 0 ? _a : improvement; };
// The tiles a worker may be sent to, by `policy`, and by the `TerrainJobTiles` rules: each once.
const candidateTiles = (dependencies, player, policy) => [
    ...new Set([
        ...(policy.tiles
            ? policy.tiles(dependencies, player)
            : dependencies.cityRegistry
                .getByPlayer(player)
                .flatMap((city) => city.tiles().entries())),
        ...dependencies.ruleRegistry.process(TerrainJobTiles_1.default, player).flat(),
    ]),
];
// Each player's workers' jobs, kept beside its memory.
const jobsByMemory = new WeakMap();
// How many jobs a worker tries to find a path to in a turn, best first, before giving up until its next turn.
exports.PATH_TRIES = 3;
// How long a worker remembers each tile it found no path to, so that it doesn't search for one again each turn.
exports.UNPATHABLE_TURNS = 10;
// The tiles each of the player's workers found no path to, each with the turn it found none.
const unpathableByMemory = new WeakMap();
// The tiles `unit` found no path to in the last `UNPATHABLE_TURNS` turns, each with the turn it found none, to add to.
//  Each is forgotten `UNPATHABLE_TURNS` turns after its own turn, however recently the others were found.
const unpathableTiles = (memory, unit, turn) => {
    let byUnit = unpathableByMemory.get(memory);
    if (!byUnit) {
        byUnit = new Map();
        unpathableByMemory.set(memory, byUnit);
    }
    [...byUnit.keys()]
        .filter((other) => other.destroyed())
        .forEach((other) => byUnit.delete(other));
    let tiles = byUnit.get(unit);
    if (!tiles) {
        tiles = new Map();
        byUnit.set(unit, tiles);
    }
    [...tiles.entries()]
        .filter(([, found]) => turn - found >= exports.UNPATHABLE_TURNS)
        .forEach(([tile]) => tiles.delete(tile));
    return tiles;
};
exports.unpathableTiles = unpathableTiles;
// How long the player remembers a job a worker found it had no action for, such as irrigation with no water beside
//  the tile, unless what's around the tile changes sooner (`jobCircumstances`). Only `hasOpenTerrainJob` uses it: at
//  worst, once a period, a city builds a worker for jobs none could do, which finds that out again.
exports.UNDOABLE_TURNS = 20;
// The jobs the player's workers found they had no action for, by tile and improvement.
const undoableByMemory = new WeakMap();
const undoableJobsFor = (memory) => {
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
const jobCircumstances = (dependencies, player, tile) => {
    const surroundings = [tile, ...tile.getNeighbours()]
        .map((tile) => [
        tile.terrain().constructor.name,
        ...dependencies.tileImprovementRegistry
            .getByTile(tile)
            .map((improvement) => improvement.constructor.name)
            .sort(),
    ].join('+'))
        .join(','), advances = dependencies.playerResearchRegistry
        .getBy('player', player)
        .reduce((total, research) => total + research.complete().length, 0);
    return `${surroundings}:${advances}`;
};
// Notes that a worker of the player's has no action for `improvement` on `tile`.
const rememberUndoableJob = (dependencies, player, memory, { improvement, tile }) => {
    const undoable = undoableJobsFor(memory);
    if (!undoable.has(tile)) {
        undoable.set(tile, new Map());
    }
    undoable.get(tile).set(improvement, {
        circumstances: jobCircumstances(dependencies, player, tile),
        turn: dependencies.turn.value(),
    });
};
exports.rememberUndoableJob = rememberUndoableJob;
// Whether a worker of the player's found it had no action for `improvement` on `tile`, in the last `UNDOABLE_TURNS`
//  turns and with nothing around the tile changed since. Anything older or changed is forgotten.
const isKnownUndoable = (dependencies, player, memory, { improvement, tile }) => {
    const byImprovement = undoableJobsFor(memory).get(tile), found = byImprovement === null || byImprovement === void 0 ? void 0 : byImprovement.get(improvement);
    if (!found) {
        return false;
    }
    if (dependencies.turn.value() - found.turn < exports.UNDOABLE_TURNS &&
        found.circumstances === jobCircumstances(dependencies, player, tile)) {
        return true;
    }
    byImprovement.delete(improvement);
    return false;
};
exports.isKnownUndoable = isKnownUndoable;
// The player's workers' jobs, less those of workers that have since been destroyed.
const terrainJobs = (memory) => {
    let jobs = jobsByMemory.get(memory);
    if (!jobs) {
        jobs = new Map();
        jobsByMemory.set(memory, jobs);
    }
    [...jobs.keys()]
        .filter((unit) => unit.destroyed())
        .forEach((unit) => jobs.delete(unit));
    return jobs;
};
exports.terrainJobs = terrainJobs;
// Whether `job` is still worth doing: the policy, or a rule (`TerrainJobs`), still values that improvement of its tile.
const stillWorthDoing = (dependencies, player, policy, unit, job) => (0, exports.jobsOn)(dependencies, player, policy, job.tile).some(({ improvement, value }) => improvement === job.improvement && value > 0) &&
    // Nor once the rules refuse it: a border that has moved away from the tile, say (`TerrainWorkSite`).
    (0, TerrainWorkSite_1.mayWorkTerrain)(dependencies.ruleRegistry, job.tile, player, job.improvement, unit);
// The best job for `unit` on the tiles of the player's cities: worth most for the turns it takes to walk there and do
//  it, on a tile it can reach that no other unit of the player's has claimed, and that it could actually do there. Not
//  on any of `excluded`.
const chooseTerrainJob = (dependencies, player, memory, policy, unit, excluded = new Set()) => {
    const jobs = (0, exports.terrainJobs)(memory), reachable = (0, reachable_1.default)(unit), 
    // Where the player's other units are heading, or working.
    claimed = new Set([
        ...[...memory.unitTargetData.entries()]
            .filter(([other]) => other !== unit)
            .map(([, tile]) => tile),
        ...[...memory.unitPathData.entries()]
            .filter(([other]) => other !== unit)
            .map(([, path]) => path.end()),
        ...[...jobs.entries()]
            .filter(([other]) => other !== unit)
            .map(([, job]) => job.tile),
    ]), tiles = candidateTiles(dependencies, player, policy), 
    // `unit.actions` creates `Action`s, so each tile is asked about once at most.
    possible = new Map(), actionsAt = (tile) => {
        if (!possible.has(tile)) {
            possible.set(tile, (0, actionLookup_1.lookupActions)(unit.actions(tile, tile)));
        }
        return possible.get(tile);
    };
    const ranked = tiles
        .filter((tile) => tile.isLand() &&
        dependencies.cityRegistry.getByTile(tile) === null &&
        !claimed.has(tile) &&
        !excluded.has(tile) &&
        (reachable === null || reachable.has(tile)) &&
        // Nor a tile the rules keep the worker off (`CanEnter`, civ-clone/web-renderer#1897).
        (0, reachable_1.mayEnter)(unit, tile, dependencies.ruleRegistry))
        .flatMap((tile) => (0, exports.jobsOn)(dependencies, player, policy, tile)
        .filter(({ improvement, value }) => value > 0 &&
        // Nor a job the rules refuse the player there (`TerrainWorkSite`): asked last, as most jobs have no value.
        (0, TerrainWorkSite_1.mayWorkTerrain)(dependencies.ruleRegistry, tile, player, improvement, unit))
        .map(({ improvement, action, value, turns, }) => [
        action ? { improvement, action, tile } : { improvement, tile },
        value / (turns + tile.distanceFrom(unit.tile())),
    ]))
        .sort(([, a], [, b]) => b - a);
    // Best first, until one the worker could do: each tile is asked about once however many of its jobs are ranked.
    for (const [job] of ranked) {
        if (actionsAt(job.tile)[actionOf(job)]) {
            return job;
        }
        // With no moves left a unit is offered no actions at all, which says nothing about the job.
        if (unit.moves().value() >= 0.1) {
            (0, exports.rememberUndoableJob)(dependencies, player, memory, job);
        }
    }
    return null;
};
exports.chooseTerrainJob = chooseTerrainJob;
// Whether a worker on `reachable` tiles would find a terrain job no unit of the player's has claimed, by the policy, on
//  the tiles it names (`TerrainPolicy#tiles`): for production, whether a worker built now would have something to do
//  (`lib/Civ1/buildItemInCity`). It can't ask whether a worker could do the job there, as `chooseTerrainJob` does, which takes a unit with moves left, so it
//  leaves out the jobs the player's workers have found they have no action for (`isKnownUndoable`).
const hasOpenTerrainJob = (dependencies, player, memory, policy, reachable) => {
    const claimed = (0, Memory_1.claimedTiles)(memory);
    (0, exports.terrainJobs)(memory).forEach((job) => {
        claimed.add(job.tile);
    });
    return candidateTiles(dependencies, player, policy).some((tile) => reachable.has(tile) &&
        !claimed.has(tile) &&
        dependencies.cityRegistry.getByTile(tile) === null &&
        (0, exports.jobsOn)(dependencies, player, policy, tile).some(({ improvement, value }) => value > 0 &&
            !(0, exports.isKnownUndoable)(dependencies, player, memory, {
                improvement,
                tile,
            }) &&
            (0, TerrainWorkSite_1.mayWorkTerrain)(dependencies.ruleRegistry, tile, player, improvement)));
};
exports.hasOpenTerrainJob = hasOpenTerrainJob;
// Forgets `unit`'s job, and the path to it, so nothing sends the unit on to a job it no longer has.
const dropTerrainJob = (memory, unit) => {
    var _a;
    const jobs = (0, exports.terrainJobs)(memory), job = jobs.get(unit);
    if (!job) {
        return;
    }
    jobs.delete(unit);
    if (((_a = memory.unitPathData.get(unit)) === null || _a === void 0 ? void 0 : _a.end()) === job.tile) {
        memory.unitPathData.delete(unit);
    }
};
exports.dropTerrainJob = dropTerrainJob;
// Starts `job` if `unit` is on its tile and can. Returns whether it did.
const startJob = (unit, job, actions) => {
    const action = actions[actionOf(job)];
    if (unit.tile() !== job.tile || !action) {
        return false;
    }
    unit.action(action);
    return true;
};
// Carries on with `unit`'s job, or picks one, up to where the worker sets off for it: starts the job if it stands on
//  the job's tile, otherwise finds a path there (the next best job each time there's none, up to `PATH_TRIES`
//  searches). `actions` are what the unit can do where it stands.
const planTerrainJob = (dependencies, player, memory, policy, unit, actions) => {
    var _a, _b;
    const jobs = (0, exports.terrainJobs)(memory), turn = dependencies.turn.value(), 
    // A job's tile can be reachable by its terrain and still have no path to it: those are tried no more for a while.
    unpathable = (0, exports.unpathableTiles)(memory, unit, turn);
    let job = jobs.get(unit);
    if (job && !stillWorthDoing(dependencies, player, policy, unit, job)) {
        (0, exports.dropTerrainJob)(memory, unit);
        job = undefined;
    }
    // The job, and a path to it: the next best each time there's none, up to `PATH_TRIES` searches.
    for (let searches = 0;;) {
        if (!job) {
            job =
                (_a = (0, exports.chooseTerrainJob)(dependencies, player, memory, policy, unit, new Set(unpathable.keys()))) !== null && _a !== void 0 ? _a : undefined;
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
            (0, exports.dropTerrainJob)(memory, unit);
            return false;
        }
        if (((_b = memory.unitPathData.get(unit)) === null || _b === void 0 ? void 0 : _b.end()) === job.tile) {
            return job;
        }
        const path = Path_1.default.for(unit, unit.tile(), job.tile, dependencies.pathFinderRegistry);
        if (path) {
            memory.unitPathData.set(unit, path);
            return job;
        }
        unpathable.set(job.tile, turn);
        jobs.delete(unit);
        job = undefined;
        if (++searches >= exports.PATH_TRIES) {
            return false;
        }
    }
};
exports.planTerrainJob = planTerrainJob;
// Once the worker has walked as far towards `job` as it will this turn: starts the job if it's there with moves left,
//  or stands it down for the turn.
const finishTerrainJob = (dependencies, unit, job) => {
    if (unit.active() &&
        unit.moves().value() >= 0.1 &&
        !startJob(unit, job, (0, actionLookup_1.lookupActions)(unit.actions()))) {
        (0, orders_1.noOrders)(dependencies, unit);
    }
};
exports.finishTerrainJob = finishTerrainJob;
// Carries on with `unit`'s job, or picks one: walks it towards its job's tile (`travel`), or does the job there.
//  Returns whether it had a job to get on with. `actions` are what the unit can do where it stood at the start of its
//  turn.
const terrainWork = async (dependencies, player, memory, policy, unit, actions, travel) => {
    const plan = (0, exports.planTerrainJob)(dependencies, player, memory, policy, unit, actions);
    if (typeof plan === 'boolean') {
        return plan;
    }
    await travel();
    (0, exports.finishTerrainJob)(dependencies, unit, plan);
    return true;
};
exports.terrainWork = terrainWork;
exports.default = exports.terrainWork;
//# sourceMappingURL=terrainWork.js.map