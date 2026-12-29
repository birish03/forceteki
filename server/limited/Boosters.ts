import type { IRandomness } from '../game/core/Randomness';
import { Aspect } from '../game/core/Constants';
import { Helpers } from '../game/core/utils/Helpers';
import type { SwuSetId } from '../utils/deck/SwuSetData';
import { SwuSetId as SetId } from '../utils/deck/SwuSetData';
import type { ILimitedCard } from './LimitedCards';
import { LimitedCardType } from './LimitedCards';
import { Rarity } from './SetRarities';

// What is in a booster. FFG says how many cards of each kind a booster holds, but not the exact odds within them, so the
// odds here are approximate, from the numbers it has given and what players have opened. Hyperspace and the other
// treatments only change a card's look, so they are left out, except that the last card is a foil of any rarity.

const commonsPerBooster = 9;
const uncommonsPerBooster = 3;

/** One booster in about 8 has a Legendary in place of its Rare */
const legendaryOdds = 1 / 8;

/** One leader in about 6 is a Rare one */
const rareLeaderOdds = 1 / 6;

/** One base in about 6 is a Rare one, in the sets that open them in the base's place */
const rareBaseOdds = 1 / 6;

/** The foil's rarity, by how often it is each */
const foilOdds: readonly [Rarity, number][] = [
    [Rarity.Common, 0.68],
    [Rarity.Uncommon, 0.2],
    [Rarity.Rare, 0.07],
    [Rarity.Special, 0.03],
    [Rarity.Legendary, 0.02],
];

/** The sets before A Lawless Time: their Rare bases are opened as the booster's Rare, not in the base's place */
const setsWithBasesAmongRares: ReadonlySet<SwuSetId> = new Set([SetId.SOR, SetId.SHD, SetId.TWI, SetId.JTL, SetId.LOF, SetId.SEC]);

/** The aspects with a colour of their own: every booster has commons of all four */
export const colorAspects = [Aspect.Vigilance, Aspect.Command, Aspect.Aggression, Aspect.Cunning] as const;
export type ColorAspect = typeof colorAspects[number];

export interface IBooster {
    leader: ILimitedCard;
    base: ILimitedCard;

    /** The rest, in the order a player opens them: commons, uncommons, the foil, then the Rare or Legendary */
    cards: ILimitedCard[];

    /** Where the foil is among {@link cards} */
    foilIndex: number;
}

function pickOne(cards: readonly ILimitedCard[], randomness: IRandomness): ILimitedCard {
    return cards[Math.floor(randomness.next() * cards.length)];
}

/** `count` different cards */
function pickSome(cards: readonly ILimitedCard[], count: number, randomness: IRandomness): ILimitedCard[] {
    return Helpers.shuffle([...cards], randomness).slice(0, count);
}

/** The booster's commons: all different, at least one of each colour, as FFG's print runs make sure of */
function pickCommons(commons: readonly ILimitedCard[], randomness: IRandomness): ILimitedCard[] {
    const picked = new Set<ILimitedCard>();
    for (const color of colorAspects) {
        const ofColor = commons.filter((card) => card.aspects.includes(color) && !picked.has(card));
        if (ofColor.length > 0) {
            picked.add(pickOne(ofColor, randomness));
        }
    }
    const rest = commons.filter((card) => !picked.has(card));
    return Helpers.shuffle([...picked, ...pickSome(rest, commonsPerBooster - picked.size, randomness)], randomness);
}

function pickFoilRarity(randomness: IRandomness): Rarity {
    let roll = randomness.next();
    for (const [rarity, odds] of foilOdds) {
        if (roll < odds) {
            return rarity;
        }
        roll -= odds;
    }
    return Rarity.Common;
}

/** Opens one booster of the set whose cards are given */
export function openBooster(set: SwuSetId, cards: readonly ILimitedCard[], randomness: IRandomness): IBooster {
    const ofRarity = (rarity: Rarity, ...types: LimitedCardType[]) => cards.filter((card) => card.rarity === rarity && types.includes(card.type));
    const deckTypes = [LimitedCardType.Unit, LimitedCardType.Event, LimitedCardType.Upgrade];

    const leaderRarity = randomness.next() < rareLeaderOdds ? Rarity.Rare : Rarity.Common;
    const leader = pickOne(ofRarity(leaderRarity, LimitedCardType.Leader), randomness);

    const basesAmongRares = setsWithBasesAmongRares.has(set);
    const rareBases = basesAmongRares ? [] : ofRarity(Rarity.Rare, LimitedCardType.Base);
    const hasRareBase = randomness.next() < rareBaseOdds && rareBases.length > 0;
    const base = pickOne(hasRareBase ? rareBases : ofRarity(Rarity.Common, LimitedCardType.Base), randomness);

    const isLegendary = randomness.next() < legendaryOdds;
    const rare = pickOne(
        isLegendary
            ? ofRarity(Rarity.Legendary, ...deckTypes)
            : ofRarity(Rarity.Rare, ...deckTypes, ...(basesAmongRares ? [LimitedCardType.Base] : [])),
        randomness
    );

    const commons = pickCommons(ofRarity(Rarity.Common, ...deckTypes), randomness);
    const uncommons = pickSome(ofRarity(Rarity.Uncommon, ...deckTypes), uncommonsPerBooster, randomness);
    const foil = pickOne(ofRarity(pickFoilRarity(randomness), ...deckTypes), randomness);

    return {
        leader,
        base,
        cards: [...commons, ...uncommons, foil, rare],
        foilIndex: commonsPerBooster + uncommonsPerBooster,
    };
}

/** The bases anyone may use in the set's Sealed and Draft decks, opened or not (Comprehensive Rules, Limited Formats) */
export function commonBases(cards: readonly ILimitedCard[]): ILimitedCard[] {
    return cards.filter((card) => card.type === LimitedCardType.Base && card.rarity === Rarity.Common);
}
