/**
 * What leans a thinking bot's choices one way, on top of what it makes of the board itself: for an LLM bot, the plan its
 * model made (Track L). Every part is optional in effect: an empty map changes nothing.
 */
export interface IBotBias {

    /**
     * By player id: how much an opponent's base and units count against another's (1: as usual). Only how they compare
     * matters: the same weight for every opponent changes nothing.
     */
    playerWeights: ReadonlyMap<string, number>;

    /** By card uuid: points a unit in play is worth to its side beyond its value: one to keep alive, or one to remove */
    unitBonuses: ReadonlyMap<string, number>;

    /** By card uuid: points for an action that plays this card from the bot's hand (below 0: for holding it back) */
    handCardBonuses: ReadonlyMap<string, number>;
}
