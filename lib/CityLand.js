"use strict";
var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var __classPrivateFieldGet = (this && this.__classPrivateFieldGet) || function (receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
};
var _CityLand_game, _CityLand_isWorker, _CityLand_turn, _CityLand_waiting, _CityLand_wantsWork, _CityLand_weights, _CityLand_weightsOf;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CityLand = void 0;
/**
 * Whose each tile is to work, and what those cities are short of, for a rule set that judges the work on its land for
 *  itself (`TerrainJobs`, `TerrainWorkSite`). `weightsOf` says what a city needs most, in whatever shape the rule set
 *  weighs a tile by, `isWorker` knows a unit that works the land, and `wantsWork` whether there's something to do to a
 *  tile for a player. What it's asked about a city is worked out once a turn.
 */
class CityLand {
    constructor(game, weightsOf, isWorker, wantsWork) {
        _CityLand_game.set(this, void 0);
        _CityLand_isWorker.set(this, void 0);
        _CityLand_turn.set(this, null);
        _CityLand_waiting.set(this, new Map());
        _CityLand_wantsWork.set(this, void 0);
        _CityLand_weights.set(this, new Map());
        _CityLand_weightsOf.set(this, void 0);
        __classPrivateFieldSet(this, _CityLand_game, game, "f");
        __classPrivateFieldSet(this, _CityLand_weightsOf, weightsOf, "f");
        __classPrivateFieldSet(this, _CityLand_isWorker, isWorker, "f");
        __classPrivateFieldSet(this, _CityLand_wantsWork, wantsWork, "f");
    }
    /** The city of `player`'s that works `tile`, or else the nearest that could, and whether it is worked. */
    cityFor(tile, player) {
        const worked = __classPrivateFieldGet(this, _CityLand_game, "f").workedTiles.getByTile(tile);
        if (worked !== null) {
            return worked.city().player() === player ? [worked.city(), true] : null;
        }
        const [city] = __classPrivateFieldGet(this, _CityLand_game, "f").cities
            .getByPlayer(player)
            .filter((city) => !city.destroyed() && city.tiles().includes(tile))
            .sort((a, b) => a.tile().distanceFrom(tile) - b.tile().distanceFrom(tile));
        return city === undefined ? null : [city, false];
    }
    /** What `city` is short of, as it was when first asked this turn. */
    weights(city) {
        var _a;
        this.forgetLastTurn();
        const weights = (_a = __classPrivateFieldGet(this, _CityLand_weights, "f").get(city)) !== null && _a !== void 0 ? _a : __classPrivateFieldGet(this, _CityLand_weightsOf, "f").call(this, city);
        __classPrivateFieldGet(this, _CityLand_weights, "f").set(city, weights);
        return weights;
    }
    /**
     * Whether a tile `city`'s citizens work wanted something done to it when first asked this turn, with nobody there to see
     *  to it: not one across the water, which nobody can walk to.
     */
    isWaiting(city) {
        this.forgetLastTurn();
        const player = city.player(), known = __classPrivateFieldGet(this, _CityLand_waiting, "f").get(city);
        // One taken this turn is another's to judge.
        if (known !== undefined && known[0] === player) {
            return known[1];
        }
        const land = __classPrivateFieldGet(this, _CityLand_game, "f").landMasses.getByTile(city.tile()), waiting = __classPrivateFieldGet(this, _CityLand_game, "f").workedTiles
            .getByCity(city)
            .map((worked) => worked.tile())
            .some((tile) => tile !== city.tile() &&
            tile.isLand() &&
            __classPrivateFieldGet(this, _CityLand_game, "f").landMasses.getByTile(tile) === land &&
            !__classPrivateFieldGet(this, _CityLand_game, "f").units.getByTile(tile).some(__classPrivateFieldGet(this, _CityLand_isWorker, "f")) &&
            __classPrivateFieldGet(this, _CityLand_wantsWork, "f").call(this, tile, player));
        __classPrivateFieldGet(this, _CityLand_waiting, "f").set(city, [player, waiting]);
        return waiting;
    }
    forgetLastTurn() {
        const turn = __classPrivateFieldGet(this, _CityLand_game, "f").turn.value();
        if (__classPrivateFieldGet(this, _CityLand_turn, "f") !== turn) {
            __classPrivateFieldSet(this, _CityLand_turn, turn, "f");
            __classPrivateFieldGet(this, _CityLand_waiting, "f").clear();
            __classPrivateFieldGet(this, _CityLand_weights, "f").clear();
        }
    }
}
exports.CityLand = CityLand;
_CityLand_game = new WeakMap(), _CityLand_isWorker = new WeakMap(), _CityLand_turn = new WeakMap(), _CityLand_waiting = new WeakMap(), _CityLand_wantsWork = new WeakMap(), _CityLand_weights = new WeakMap(), _CityLand_weightsOf = new WeakMap();
exports.default = CityLand;
//# sourceMappingURL=CityLand.js.map