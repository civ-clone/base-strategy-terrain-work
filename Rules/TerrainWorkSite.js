"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mayWorkTerrain = exports.TerrainWorkSite = void 0;
const Rule_1 = require("@civ-clone/core-rule/Rule");
// Whether a worker of `Player`'s, working of its own accord (a computer player's, or a player's own on Automate), may do
//  a job (`irrigation`, `mine`, `road`, `railroad`, `cleanPollution`, `clearSwamp`, …, as `TerrainJobValue`
//  names it) on `Tile`. `Unit` is the worker when there is one, and `null` when a player's need for workers is being
//  judged. The results are combined with `every`, so with no rule registered every job is allowed, as before. A player's
//  own orders don't ask it.
class TerrainWorkSite extends Rule_1.default {
}
exports.TerrainWorkSite = TerrainWorkSite;
// Whether no `TerrainWorkSite` rule refuses `player` `job` on `tile`.
const mayWorkTerrain = (ruleRegistry, tile, player, job, unit = null) => ruleRegistry
    .process(TerrainWorkSite, tile, player, job, unit)
    .every((allowed) => allowed);
exports.mayWorkTerrain = mayWorkTerrain;
exports.default = TerrainWorkSite;
//# sourceMappingURL=TerrainWorkSite.js.map