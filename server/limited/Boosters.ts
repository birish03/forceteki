import type { IRandomness } from '../game/core/Randomness';
import { Aspect } from '../game/core/Constants';
import { Helpers } from '../game/core/utils/Helpers';
import type { SwuSetId } from '../utils/deck/SwuSetData';
import { SwuSetId as SetId } from '../utils/deck/SwuSetData';
import { CardArtCatalogue, CardArtFamily } from '../utils/cardArt/CardArtCatalogue';
import type { ILimitedCard, IOpenedCard, PulledFamily } from './LimitedCards';
import { LimitedCardType } from './LimitedCards';
import { Rarity } from './SetRarities';

// What is in a booster. FFG says how many cards of each kind a booster holds, but not the exact odds within them, so the
// odds here are approximate, from the numbers it has given and what players have opened. Of the treatments, there is the
// foil, of any rarity, and on a server with the alternate arts the two that are the most fun to open, far more often than
// in a real pack: a leader's Showcase, and a Prestige card in the foil's place.

const commonsPerBooster = 9;
const uncommonsPerBooster = 3;

/** One booster in about 8 has a Legendary in place of its Rare */
const legendaryOdds = 1 / 8;

/** One leader in about 6 is a Rare one */
const rareLeaderOdds = 1 / 6;

/** One base in about 6 is a Rare one, in the sets that open them in the base's place */
const rareBaseOdds = 1 / 6;

/** One leader in 4 is a Showcase, if it has one */
const showcaseOdds = 1 / 4;

/** One booster in 3 has a Prestige card for its foil, in the sets that have them */
const prestigeOdds = 1 / 3;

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

export interface IBooster<TCard = IOpenedCard> {
    leader: TCard;
    base: TCard;

    /** The rest, in the order a player opens them: commons, uncommons, the foil, then the Rare or Legendary */
    cards: TCard[];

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

/** One of these cards, by the foil's odds for their rarities */
function pickFoil(cards: readonly ILimitedCard[], randomness: IRandomness): ILimitedCard {
    const byRarity = foilOdds
        .map(([rarity, odds]) => ({ odds, ofRarity: cards.filter((card) => card.rarity === rarity) }))
        .filter(({ ofRarity }) => ofRarity.length > 0);
    let roll = randomness.next() * byRarity.reduce((sum, { odds }) => sum + odds, 0);
    const drawn = byRarity.find(({ odds }) => {
        roll -= odds;
        return roll < 0;
    });
    return pickOne((drawn ?? byRarity[0]).ofRarity, randomness);
}

/** A copy of the card, in its special printing if there is a `family` to have it in */
export function openCard(card: ILimitedCard, arts: CardArtCatalogue, randomness: IRandomness, family: PulledFamily | null = null): IOpenedCard {
    const art = family && arts.artOf(card.cardId, family);
    return { ...card, pull: art ? { family, art } : null, roll: arts.cardCount > 0 ? randomness.next() : 0 };
}

/**
 * Opens one booster of the set whose cards are given.
 * @param arts the server's alternate arts: without any, no card is a special printing
 */
export function openBooster(set: SwuSetId, cards: readonly ILimitedCard[], randomness: IRandomness, arts = CardArtCatalogue.Empty): IBooster {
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

    const showsArts = arts.cardCount > 0;
    const isShowcase = showsArts && randomness.next() < showcaseOdds;
    const deckCards = cards.filter(({ type }) => deckTypes.includes(type));
    const prestigeCards = showsArts ? deckCards.filter(({ cardId }) => arts.artOf(cardId, CardArtFamily.Prestige)) : [];
    const isPrestige = prestigeCards.length > 0 && randomness.next() < prestigeOdds;
    const foil = pickFoil(isPrestige ? prestigeCards : deckCards, randomness);

    const open = (card: ILimitedCard, family?: PulledFamily) => openCard(card, arts, randomness, family);
    return {
        leader: open(leader, isShowcase ? CardArtFamily.Showcase : null),
        base: open(base),
        cards: [
            ...[...commons, ...uncommons].map((card) => open(card)),
            open(foil, isPrestige ? CardArtFamily.Prestige : null),
            open(rare),
        ],
        foilIndex: commonsPerBooster + uncommonsPerBooster,
    };
}

/** The bases anyone may use in the set's Sealed and Draft decks, opened or not (Comprehensive Rules, Limited Formats) */
export function commonBases(cards: readonly ILimitedCard[]): ILimitedCard[] {
    return cards.filter((card) => card.type === LimitedCardType.Base && card.rarity === Rarity.Common);
}
