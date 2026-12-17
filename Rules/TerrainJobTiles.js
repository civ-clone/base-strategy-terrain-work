"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TerrainJobTiles = void 0;
const Rule_1 = require("@civ-clone/core-rule/Rule");
// The tiles `Player`'s workers may be sent to besides the ones the ruleset's `TerrainPolicy` names, which are mostly
//  its cities' own: land within its borders that no city works, say, where an add-on has a job for them. What's worth
//  doing there is for the policy and the `TerrainJobs` rules to say, as on any other tile.
class TerrainJobTiles extends Rule_1.default {
}
exports.TerrainJobTiles = TerrainJobTiles;
exports.default = TerrainJobTiles;
//# sourceMappingURL=TerrainJobTiles.js.map