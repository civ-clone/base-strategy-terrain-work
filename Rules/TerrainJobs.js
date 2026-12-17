"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TerrainJobs = void 0;
const Rule_1 = require("@civ-clone/core-rule/Rule");
// The jobs worth doing on `Tile` for `Player` besides the ones the ruleset's `TerrainPolicy` names: an add-on's own
//  improvement, say. Each names the `action` it takes, by its `ActionLookup` name, unless it's one of the four
//  improvements that have theirs. Every rule's jobs are added to the policy's, and each is valued, refused
//  (`TerrainWorkSite`) and done as the policy's are. It's asked often, of every tile a worker could be sent to, so it
//  should be quick to answer; and only of those: the policy's, and any the `TerrainJobTiles` rules add.
class TerrainJobs extends Rule_1.default {
}
exports.TerrainJobs = TerrainJobs;
exports.default = TerrainJobs;
//# sourceMappingURL=TerrainJobs.js.map