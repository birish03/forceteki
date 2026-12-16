import type { Card } from '../../core/card/Card';
import { KeywordName } from '../../core/Constants';
import type { ICardProfile } from './CardProfile';
import { CardThreat, KeepValue, KillPriority, NEUTRAL_CARD_PROFILE, PlayTiming } from './CardProfile';
import { CARD_PROFILE_CORRECTIONS } from './CardProfileCorrections';
import { CARD_PROFILES } from './CardProfileData';

/**
 * A card's profile (Track B, B6): what the model read in its text (CardProfileData.ts), with people's corrections over it
 * (CardProfileCorrections.ts). A card with neither, a token say, has the neutral profile: nothing beyond its stats.
 */
export function cardProfile(internalName: string): Readonly<ICardProfile> {
    const read = CARD_PROFILES[internalName];
    const corrected = CARD_PROFILE_CORRECTIONS[internalName];
    if (!corrected) {
        return read ?? NEUTRAL_CARD_PROFILE;
    }
    return { ...(read ?? NEUTRAL_CARD_PROFILE), ...corrected };
}

/**
 * What a unit's lasting abilities are worth in play beyond its stats, in the points of `unitValue` (2 a point of power,
 * 1 a point of HP), for whichever side it is on: a vanilla 3/3 is worth 9
 */
export const THREAT_POINTS: Readonly<Record<CardThreat, number>> = {
    [CardThreat.None]: 0,
    [CardThreat.Minor]: 1,
    [CardThreat.Moderate]: 2.5,
    [CardThreat.Major]: 4,
    [CardThreat.Severe]: 6,
};

/**
 * How much more than its value an enemy unit is worth defeating, in the same points: a unit to avoid defeating (its When
 * Defeated hurts whoever does, K-2SO, Cassian's Counterpart) is worth about nothing, a 4/4 being worth 12
 */
export const KILL_POINTS: Readonly<Record<KillPriority, number>> = {
    [KillPriority.Avoid]: -12,
    [KillPriority.Normal]: 0,
    [KillPriority.High]: 3,
    [KillPriority.Urgent]: 6,
};

/** What a card in hand is worth beyond any card, in the same points: a card in hand is worth 2 (`handCard`) */
export const KEEP_POINTS: Readonly<Record<KeepValue, number>> = {
    [KeepValue.Resource]: -1,
    [KeepValue.Low]: -0.5,
    [KeepValue.Medium]: 0,
    [KeepValue.High]: 1,
    [KeepValue.Key]: 2,
};

/** How much sooner a card is resourced (`resourcePreference`, whose stages are 40 apart) by how much it is worth keeping */
export const RESOURCE_SHIFT: Readonly<Record<KeepValue, number>> = {
    [KeepValue.Resource]: 30,
    [KeepValue.Low]: 15,
    [KeepValue.Medium]: 0,
    [KeepValue.High]: -25,
    [KeepValue.Key]: -50,
};

/** {@link THREAT_POINTS} for a unit in play */
export function threatPoints(card: Card): number {
    return THREAT_POINTS[cardProfile(card.internalName).threat];
}

/** {@link KILL_POINTS} for an enemy unit */
export function killPoints(card: Card): number {
    return KILL_POINTS[cardProfile(card.internalName).kill];
}

/** {@link KEEP_POINTS} for a card in hand */
export function keepPoints(card: Card): number {
    return KEEP_POINTS[cardProfile(card.internalName).keep];
}

/**
 * Whether a card is one to play as soon as it can be paid for: not one to hold for later, for a target or in answer to
 * something (its profile's timing)
 */
export function isPlayedEarly(card: Card): boolean {
    const timing = cardProfile(card.internalName).timing;
    return timing === PlayTiming.Early || timing === PlayTiming.Any;
}

/**
 * {@link RESOURCE_SHIFT} for a card in hand. A Plot or Smuggle card can still be played from the resources, so it goes there
 * first unless it is key to its deck, whatever the model read.
 */
export function resourceShift(card: Card): number {
    const keep = cardProfile(card.internalName).keep;
    if (keep !== KeepValue.Key && card.hasSomeKeyword([KeywordName.Plot, KeywordName.Smuggle])) {
        return RESOURCE_SHIFT[KeepValue.Resource];
    }
    return RESOURCE_SHIFT[keep];
}
