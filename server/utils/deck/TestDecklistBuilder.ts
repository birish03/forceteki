import { CardType } from '../../game/core/Constants';
import type { Aspect, CardPool, SwuGameFormat } from '../../game/core/Constants';
import { Contract } from '../../game/core/utils/Contract';
import type { IDeckbuildingCandidates, IDeckbuildingCardInfo, IDeckValidationFailures, ISwuDbFormatCardEntry, ISwuDbFormatDecklist } from './DeckInterfaces';
import type { DeckValidator } from './DeckValidator';
import type { IFormatRules } from './SwuSetData';
import { formatRules } from './SwuSetData';
import type { IRandomness } from '../../game/core/Randomness';
import { Helpers } from '../../game/core/utils/Helpers';

export interface ITestDecklistOptions {
    format: SwuGameFormat;
    cardPool: CardPool;

    /** Default `Test deck (<format>/<cardPool>)`. */
    name?: string;

    /** Default `Karabast local test`. */
    author?: string;

    /**
     * When given, the leaders, base and cards are picked at random (still legal), for varied decks such as the bots'
     * self-play games. Without it the deck is always the same: the first legal candidates.
     */
    randomness?: IRandomness;

    /**
     * Builds the deck around its leaders and base, as a player would, rather than from whichever legal cards come
     * first: only cards whose aspects they cover (so none costs the aspect penalty) and whose abilities are
     * implemented, in about a constructed deck's mix of units, events and upgrades and of cheap and dear cards. Used
     * for the bots' decks. Should a card pool not have enough such cards, the deck is filled up with others.
     */
    fitToLeaders?: boolean;
}

/** Copies of each card in a format with no copy limit (Limited), which keeps the deck varied. */
const copiesWithoutLimit = 3;

/** The share of a deck built with `fitToLeaders` that is units, events and upgrades, about what a constructed deck runs. */
const fittedTypeShares = new Map<CardType, number>([
    [CardType.BasicUnit, 0.65],
    [CardType.Event, 0.2],
    [CardType.BasicUpgrade, 0.15],
]);

/**
 * How a deck built with `fitToLeaders` spreads over costs, for each of the types above: mostly cards of 2 to 4, so
 * there is something to play from the first round, and a few big ones. The index is the cost, the last entry that
 * cost and above.
 */
const fittedCostCurve = [0.04, 0.08, 0.2, 0.22, 0.18, 0.12, 0.09, 0.07];

/** Whether the candidates hold the leaders and the base a decklist in this format needs. */
function hasLeadersAndBase(candidates: IDeckbuildingCandidates, rules: IFormatRules): boolean {
    return candidates.leaders.length >= rules.leaderCount && candidates.bases.length > 0;
}

/**
 * Whether {@link buildTestDecklist} has the leaders and the base it needs for this format and card pool. A pool with no
 * set at all (Limited's next-set pool outside a preview) has none, and neither does a set in preview before its first
 * base is revealed.
 */
export function hasTestDecklistLeadersAndBase(deckValidator: DeckValidator, format: SwuGameFormat, cardPool: CardPool): boolean {
    const rules = formatRules.get(format);
    Contract.assertNotNullLike(rules, `No format rules found for format '${format}'`);

    try {
        return hasLeadersAndBase(deckValidator.getDeckbuildingCandidates(format, cardPool), rules);
    } catch {
        return false;
    }
}

/**
 * Builds a legal decklist for a format and card pool from the cards the server knows, for local testing: the
 * development-only `/api/test-deck` route and the server specs' deck fixtures. The cards come from
 * {@link DeckValidator.getDeckbuildingCandidates}, so the deck stays legal as sets rotate and uses cards whose
 * abilities are implemented first. The decklist is checked with the validator before it is returned.
 * @throws if no legal decklist can be built for that format and card pool
 */
export function buildTestDecklist(deckValidator: DeckValidator, options: ITestDecklistOptions): ISwuDbFormatDecklist {
    const { format, cardPool } = options;
    const rules = formatRules.get(format);
    Contract.assertNotNullLike(rules, `No format rules found for format '${format}'`);

    const candidates = deckValidator.getDeckbuildingCandidates(format, cardPool);
    if (!hasLeadersAndBase(candidates, rules)) {
        throw new Error(`No legal leader or base for ${format}/${cardPool}`);
    }

    const pick = (setCodes: string[]) => (options.randomness ? Helpers.shuffle(setCodes, options.randomness) : setCodes);
    const leaders = pick(candidates.leaders);
    const bases = pick(candidates.bases);
    const deckCards = pick(candidates.deckCards);

    if (options.fitToLeaders) {
        return buildFittedDecklist(deckValidator, options, rules, { leaders, bases, deckCards });
    }

    const base = bases[0];
    const deckSize = deckValidator.getMinimumSideboardedDeckSize(base, format);
    const copiesPerCard = rules.maxCardCopies ?? copiesWithoutLimit;

    const deck: ISwuDbFormatCardEntry[] = [];
    let cardCount = 0;
    for (const setCode of deckCards) {
        if (cardCount >= deckSize) {
            break;
        }

        const count = Math.min(copiesPerCard, deckSize - cardCount);
        deck.push({ id: setCode, count });
        cardCount += count;
    }
    if (cardCount < deckSize) {
        throw new Error(`Only ${cardCount} legal cards for ${format}/${cardPool}, a deck needs ${deckSize}`);
    }

    // a second leader must be a different card and not mix Heroism with Villainy, so the first one that validates is used
    const secondLeaderChoices = rules.leaderCount === 2 ? leaders.slice(1) : [undefined];
    let failures: IDeckValidationFailures = {};
    for (const secondLeader of secondLeaderChoices) {
        const decklist = assembleDecklist(options, secondLeader ? [leaders[0], secondLeader] : [leaders[0]], base, deck);
        failures = deckValidator.validateSwuDbDeck(decklist, { format, cardPool });
        if (Object.keys(failures).length === 0) {
            return decklist;
        }
    }

    throw new Error(`Could not build a legal test deck for ${format}/${cardPool}: ${JSON.stringify(failures)}`);
}

function assembleDecklist(options: ITestDecklistOptions, leaderIds: string[], base: string, deck: ISwuDbFormatCardEntry[]): ISwuDbFormatDecklist {
    return {
        metadata: {
            name: options.name ?? `Test deck (${options.format}/${options.cardPool})`,
            author: options.author ?? 'Karabast local test',
        },
        leader: { id: leaderIds[0], count: 1 },
        ...(leaderIds.length > 1 ? { secondleader: { id: leaderIds[1], count: 1 } } : {}),
        base: { id: base, count: 1 },
        deck: deck.map((entry) => ({ ...entry })),
    };
}

/** See {@link ITestDecklistOptions.fitToLeaders}. The candidates are already in the order to try them. */
function buildFittedDecklist(
    deckValidator: DeckValidator,
    options: ITestDecklistOptions,
    rules: IFormatRules,
    candidates: IDeckbuildingCandidates
): ISwuDbFormatDecklist {
    const { format, cardPool } = options;
    const infoBySetCode = new Map<string, IDeckbuildingCardInfo>();
    for (const setCode of [...candidates.leaders, ...candidates.bases, ...candidates.deckCards]) {
        infoBySetCode.set(setCode, deckValidator.getDeckbuildingCardInfo(setCode));
    }

    const implementedFirst = (setCodes: string[]) => [
        ...setCodes.filter((setCode) => infoBySetCode.get(setCode).implemented),
        ...setCodes.filter((setCode) => !infoBySetCode.get(setCode).implemented),
    ];
    const leaders = implementedFirst(candidates.leaders);
    const bases = implementedFirst(candidates.bases);
    const copiesPerCard = rules.maxCardCopies ?? copiesWithoutLimit;

    let failures: IDeckValidationFailures = {};
    for (const leaderIds of leaderChoices(leaders, rules.leaderCount)) {
        const leaderAspects = leaderIds.flatMap((setCode) => infoBySetCode.get(setCode).aspects);
        const base = bases.find((setCode) => infoBySetCode.get(setCode).implemented) ?? bases[0];
        const deckAspects = [...leaderAspects, ...infoBySetCode.get(base).aspects];
        const deckSize = deckValidator.getMinimumSideboardedDeckSize(base, format);

        const deck = pickFittedDeckCards(candidates.deckCards, infoBySetCode, deckAspects, deckSize, copiesPerCard);
        if (deck == null) {
            throw new Error(`Only ${candidates.deckCards.length} legal cards for ${format}/${cardPool}, a deck needs ${deckSize}`);
        }

        const decklist = assembleDecklist(options, leaderIds, base, deck);
        failures = deckValidator.validateSwuDbDeck(decklist, { format, cardPool });
        if (Object.keys(failures).length === 0) {
            return decklist;
        }
    }

    throw new Error(`Could not build a legal test deck for ${format}/${cardPool}: ${JSON.stringify(failures)}`);
}

/** The leaders to try, in order: each leader alone, or for two leaders each pair, the first leader's pairs first. */
function *leaderChoices(leaders: string[], leaderCount: number): Generator<string[]> {
    for (let first = 0; first < leaders.length; first++) {
        if (leaderCount === 1) {
            yield [leaders[first]];
            continue;
        }

        for (let second = first + 1; second < leaders.length; second++) {
            yield [leaders[first], leaders[second]];
        }
    }
}

/**
 * Picks the deck cards for {@link buildFittedDecklist}: the cards the deck's aspects cover and whose abilities are
 * implemented, filling whichever type and cost has fallen furthest behind {@link fittedTypeShares} and
 * {@link fittedCostCurve}. When those run out it takes, in order, covered cards that are not implemented, then
 * implemented cards that cost the aspect penalty, then any. Returns `null` if there are too few cards for a deck.
 */
function pickFittedDeckCards(
    deckCards: string[],
    infoBySetCode: Map<string, IDeckbuildingCardInfo>,
    deckAspects: Aspect[],
    deckSize: number,
    copiesPerCard: number
): ISwuDbFormatCardEntry[] | null {
    const isCovered = (setCode: string) => Helpers.getPenaltyAspects(infoBySetCode.get(setCode).aspects, deckAspects).length === 0;
    const isImplemented = (setCode: string) => infoBySetCode.get(setCode).implemented;

    // the cards the curve picks from, by type and cost
    const costBucket = (cost: number) => Math.min(Math.max(cost, 0), fittedCostCurve.length - 1);
    const slots = new Map<string, { target: number; count: number; cards: string[] }>();
    for (const [type, share] of fittedTypeShares) {
        fittedCostCurve.forEach((weight, bucket) => slots.set(`${type}/${bucket}`, { target: deckSize * share * weight, count: 0, cards: [] }));
    }
    for (const setCode of deckCards) {
        const info = infoBySetCode.get(setCode);
        if (isCovered(setCode) && isImplemented(setCode)) {
            slots.get(`${info.type}/${costBucket(info.cost)}`)?.cards.push(setCode);
        }
    }

    const deck: ISwuDbFormatCardEntry[] = [];
    const picked = new Set<string>();
    let cardCount = 0;
    const add = (setCode: string) => {
        const count = Math.min(copiesPerCard, deckSize - cardCount);
        deck.push({ id: setCode, count });
        picked.add(setCode);
        cardCount += count;
        return count;
    };

    while (cardCount < deckSize) {
        let neediest: { target: number; count: number; cards: string[] } = null;
        for (const slot of slots.values()) {
            if (slot.cards.length > 0 && (neediest == null || slot.target - slot.count > neediest.target - neediest.count)) {
                neediest = slot;
            }
        }
        if (neediest == null) {
            break;
        }

        neediest.count += add(neediest.cards.shift());
    }

    const fallbacks = [
        (setCode: string) => isCovered(setCode),
        (setCode: string) => isImplemented(setCode),
        () => true,
    ];
    for (const fallback of fallbacks) {
        for (const setCode of deckCards) {
            if (cardCount >= deckSize) {
                return deck;
            }
            if (!picked.has(setCode) && fallback(setCode)) {
                add(setCode);
            }
        }
    }

    return cardCount >= deckSize ? deck : null;
}
