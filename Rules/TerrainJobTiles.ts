import Player from '@civ-clone/core-player/Player';
import Rule from '@civ-clone/core-rule/Rule';
import Tile from '@civ-clone/core-world/Tile';

// The tiles `Player`'s workers may be sent to besides the ones the ruleset's `TerrainPolicy` names, which are mostly
//  its cities' own: land within its borders that no city works, say, where an add-on has a job for them. What's worth
//  doing there is for the policy and the `TerrainJobs` rules to say, as on any other tile.
export class TerrainJobTiles extends Rule<[Player], Tile[]> {}

export default TerrainJobTiles;
