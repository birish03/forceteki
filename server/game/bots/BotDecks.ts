import type { CardPool, SwuGameFormat } from '../core/Constants';
import type { IRandomness } from '../core/Randomness';
import { Helpers } from '../core/utils/Helpers';
import type { ISwuDbFormatDecklist } from '../../utils/deck/DeckInterfaces';
import type { DeckValidator } from '../../utils/deck/DeckValidator';
import { buildTestDecklist } from '../../utils/deck/TestDecklistBuilder';
import { twinSunsPreconDecks } from './TwinSunsPrecons';

/**
 * Track B: the ready-made decks a bot plays when one is legal in its lobby's format and card pool: the four 2026 Twin
 * Suns precons. Each decklist's `metadata.name` names it, and must be unique.
 */
export const readyMadeBotDecks: readonly ISwuDbFormatDecklist[] = twinSunsPreconDecks;

export interface IBotDeckOptions {
    format: SwuGameFormat;
    cardPool: CardPool;

    /** Names a deck built for the bot; a ready-made deck keeps its own name */
    name: string;
    randomness: IRandomness;

    /** The names of the decks the lobby's other bots play, so that each bot gets a different ready-made deck while there are enough */
    decksInUse?: readonly string[];

    /** Default {@link readyMadeBotDecks} */
    readyMadeDecks?: readonly ISwuDbFormatDecklist[];
}

/**
 * Track B: the deck a bot plays: a {@link readyMadeBotDecks ready-made deck} legal in the format and card pool, one the
 * lobby's other bots are not playing if there is one, or else a deck built around a random pair of leaders (see
 * `fitToLeaders` in {@link buildTestDecklist}).
 */
export function chooseBotDecklist(deckValidator: DeckValidator, options: IBotDeckOptions): ISwuDbFormatDecklist {
    const { format, cardPool } = options;
    // validating a decklist tidies its set codes in place, so a copy is checked
    const legalDecks = (options.readyMadeDecks ?? readyMadeBotDecks)
        .filter((decklist) => Object.keys(deckValidator.validateSwuDbDeck(structuredClone(decklist), { format, cardPool })).length === 0);
    const unusedDecks = legalDecks.filter((decklist) => !(options.decksInUse ?? []).includes(decklist.metadata?.name));

    const readyMade = Helpers.randomItem(unusedDecks.length > 0 ? unusedDecks : legalDecks, options.randomness);
    if (readyMade) {
        return structuredClone(readyMade);
    }

    return buildTestDecklist(deckValidator, {
        format,
        cardPool,
        name: options.name,
        author: 'Karabast bot',
        randomness: options.randomness,
        fitToLeaders: true,
    });
}
