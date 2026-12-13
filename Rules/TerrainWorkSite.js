"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mayWorkTerrain = exports.isRouteJob = exports.ROUTE_JOBS = exports.TerrainWorkSite = void 0;
const Rule_1 = require("@civ-clone/core-rule/Rule");
// Whether a worker of `Player`'s, working of its own accord (a computer player's, or a player's own on Automate), may do
//  a job (`irrigation`, `mine`, `road`, `railroad`, `cleanPollution`, `clearSwamp`, …, as `TerrainJobValue`
//  names it) on `Tile`. `Unit` is the worker when the rule is asked for one that is choosing or keeping a job, and `null`
//  when it's asked with no worker in hand: judging a player's need for workers, or what a tile is worth working (the
//  computer players' on-the-spot checks). The results are combined with `every`, so with no rule registered every job is
//  allowed, as before. A player's own orders don't ask it.
class TerrainWorkSite extends Rule_1.default {
}
exports.TerrainWorkSite = TerrainWorkSite;
// The jobs that build routes, roads and railroads, by the names `TerrainJobValue` gives them: a rule that keeps workers
//  to some tiles can let routes through, as connections need them.
exports.ROUTE_JOBS = ['railroad', 'road'];
// Whether `job` builds a route (`ROUTE_JOBS`).
const isRouteJob = (job) => exports.ROUTE_JOBS.includes(job);
exports.isRouteJob = isRouteJob;
// Whether no `TerrainWorkSite` rule refuses `player` `job` on `tile`.
const mayWorkTerrain = (ruleRegistry, tile, player, job, unit = null) => ruleRegistry
    .process(TerrainWorkSite, tile, player, job, unit)
    .every((allowed) => allowed);
exports.mayWorkTerrain = mayWorkTerrain;
exports.default = TerrainWorkSite;
//# sourceMappingURL=TerrainWorkSite.js.map