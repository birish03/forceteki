import { Randomness } from '../game/core/Randomness';
import type { ISwuDbFormatDecklist } from '../utils/deck/DeckInterfaces';
import type { SwuSetId } from '../utils/deck/SwuSetData';
import { commonBases, openBooster } from './Boosters';
import type { ILimitedCard, LimitedCardCatalogue } from './LimitedCards';
import { LimitedCardType } from './LimitedCards';
import { buildLimitedDeck, toDecklist } from './LimitedDeckBuilder';
import { boostersPerDrafter, LimitedDraft } from './LimitedDraft';
import { boostersPerSealedPool, LimitedKind, mostPlayers } from './LimitedTable';

/** The decks a table of bots builds from Sealed pools or a draft, for self-play (`scripts/bot-selfplay.js --decks sealed`) */
export async function buildLimitedBotDecksAsync(catalogue: LimitedCardCatalogue, kind: LimitedKind, set: SwuSetId, seed: string): Promise<ISwuDbFormatDecklist[]> {
    const setCards = await catalogue.getSetAsync(set);
    const randomness = new Randomness(seed);
    const boosters = Array.from({ length: mostPlayers }, () =>
        Array.from({ length: kind === LimitedKind.Sealed ? boostersPerSealedPool : boostersPerDrafter }, () => openBooster(set, setCards, randomness)));
    const draft = kind === LimitedKind.Draft ? new LimitedDraft(boosters, [], randomness) : null;

    return boosters.map((opened, seat) => {
        const leaders = draft ? draft.getSeat(seat).leaders : opened.map(({ leader }) => leader);
        const cards: readonly ILimitedCard[] = draft ? draft.getSeat(seat).cards : opened.flatMap((booster) => booster.cards);
        const deck = buildLimitedDeck({
            leaders,
            bases: commonBases(setCards),
            cards: cards.filter(({ type }) => type !== LimitedCardType.Base),
        }, randomness);
        return toDecklist(deck, `Seat ${seat + 1}`, 'Karabast bot');
    });
}
