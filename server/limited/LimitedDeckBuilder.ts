import type { Aspect } from '../game/core/Constants';
import type { IRandomness } from '../game/core/Randomness';
import { Contract } from '../game/core/utils/Contract';
import { Helpers } from '../game/core/utils/Helpers';
import type { ISwuDbFormatCardEntry, ISwuDbFormatDecklist } from '../utils/deck/DeckInterfaces';
import type { ColorAspect } from './Boosters';
import { colorAspects } from './Boosters';
import { rateCard } from './CardRating';
import type { ILimitedCard } from './LimitedCards';
import { LimitedCardType } from './LimitedCards';

/** Cards in a Sealed or Draft deck, beside the leader and the base: the fewest allowed, since more only thins it */
export const limitedDeckSize = 30;

/** How many cards of each cost a deck wants, up to 1, 2, 3, 4, 5, and 6 or more */
const costCurve = [3, 7, 7, 6, 4, 3];

/** Most of the deck has to be units: they win the game */
const mostNonUnits = 9;

/** What a missing aspect takes off a card's rating: it costs 2 more to play for each */
const penaltyPoints = 2.4;

/** What a card gains or loses by how far its cost is below or above what the curve wants, for each card */
const curvePoints = 0.45;

export interface ILimitedDeck {
    leader: ILimitedCard;
    base: ILimitedCard;
    cards: ILimitedCard[];
}

export interface ILimitedPool<TCard = ILimitedCard> {
    leaders: readonly TCard[];

    /** The bases to choose from: every common base of the set, and any Rare one in the pool */
    bases: readonly TCard[];
    cards: readonly TCard[];
}

/** How many of the card's aspects the deck's leader and base do not have */
export function missingAspects(card: ILimitedCard, deckAspects: readonly Aspect[]): number {
    return Helpers.getPenaltyAspects(card.aspects, deckAspects).length;
}

const costBucket = (cost: number) => Math.min(Math.max(cost, 1), costCurve.length) - 1;

/** The best cards for these aspects, one at a time, each weighed with the curve and the units picked so far */
function pickCards(cards: readonly ILimitedCard[], deckAspects: readonly Aspect[]): { cards: ILimitedCard[]; score: number } {
    const left = cards.map((card) => ({ card, rating: rateCard(card) - penaltyPoints * missingAspects(card, deckAspects) }));
    const picked: ILimitedCard[] = [];
    const counts = costCurve.map(() => 0);
    let nonUnits = 0;
    let score = 0;

    while (picked.length < limitedDeckSize && left.length > 0) {
        let best = 0;
        let bestValue = -Infinity;
        left.forEach(({ card, rating }, index) => {
            const bucket = costBucket(card.cost);
            const isExtraNonUnit = card.type !== LimitedCardType.Unit && nonUnits >= mostNonUnits;
            const value = rating + curvePoints * (costCurve[bucket] - counts[bucket]) - (isExtraNonUnit ? 3 : 0);
            if (value > bestValue) {
                best = index;
                bestValue = value;
            }
        });
        const [{ card }] = left.splice(best, 1);
        picked.push(card);
        counts[costBucket(card.cost)]++;
        nonUnits += card.type === LimitedCardType.Unit ? 0 : 1;
        score += bestValue;
    }

    return { cards: picked, score };
}

/**
 * Builds a deck from a pool, as the bots do, and for a player who asks for a suggestion: every leader is tried with every
 * colour of base, and the pair with the best 30 cards wins.
 */
export function buildLimitedDeck(pool: ILimitedPool, randomness: IRandomness): ILimitedDeck {
    Contract.assertTrue(pool.leaders.length > 0 && pool.bases.length > 0, 'A Limited pool needs a leader and a base');

    let best: { leader: ILimitedCard; color: ColorAspect; cards: ILimitedCard[]; score: number } | null = null;
    const leaders = [...new Map(pool.leaders.map((leader) => [leader.id, leader])).values()];
    const colors = colorAspects.filter((color) => pool.bases.some((base) => base.aspects.includes(color)));
    for (const leader of leaders) {
        for (const color of colors) {
            const { cards, score } = pickCards(pool.cards, [...leader.aspects, color]);
            const total = score + 3 * rateCard(leader);
            if (!best || total > best.score) {
                best = { leader, color, cards, score: total };
            }
        }
    }
    Contract.assertNotNullLike(best, 'No base in the pool has a colour');

    const bases = pool.bases.filter((base) => base.aspects.includes(best.color));
    return { leader: best.leader, base: Helpers.randomItem(bases, randomness), cards: best.cards };
}

/** The deck as a decklist, which every lobby takes */
export function toDecklist(deck: ILimitedDeck, name: string, author: string): ISwuDbFormatDecklist {
    const counts = new Map<string, number>();
    for (const card of deck.cards) {
        counts.set(card.id, (counts.get(card.id) ?? 0) + 1);
    }
    return {
        metadata: { name, author },
        leader: { id: deck.leader.id, count: 1 },
        base: { id: deck.base.id, count: 1 },
        deck: [...counts].map(([id, count]): ISwuDbFormatCardEntry => ({ id, count })),
    };
}
