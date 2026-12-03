/**
 * Rules the host of a private lobby may add to its games, beyond the format's own. They are fixed for a whole game.
 */
export interface IHouseRules {

    /** Added to the HP of every base */
    extraBaseHp: number;

    /**
     * Twin Suns and Faux Suns: the action phase also has a Credit counter, whose claimer creates a Credit token. It is
     * claimed like the Plan and Blast counters.
     */
    creditCounter: boolean;

    /**
     * Twin Suns and Faux Suns: the action phase also has a Restore counter, whose claimer heals 1 damage from their base.
     * It is claimed like the Plan and Blast counters.
     */
    restoreCounter: boolean;
}

/** The most extra HP a host may give the bases */
export const MaxExtraBaseHp = 50;

export const NoHouseRules: Readonly<IHouseRules> = Object.freeze({
    extraBaseHp: 0,
    creditCounter: false,
    restoreCounter: false,
});

/** Whether a game is played with any house rule */
export function hasAnyHouseRule(houseRules: Readonly<IHouseRules>): boolean {
    return houseRules.extraBaseHp > 0 || houseRules.creditCounter || houseRules.restoreCounter;
}

/** Whether an amount is one a host may give the bases: a whole number from 0 to {@link MaxExtraBaseHp} */
export function isValidExtraBaseHp(amount: unknown): amount is number {
    return Number.isInteger(amount) && (amount as number) >= 0 && (amount as number) <= MaxExtraBaseHp;
}
