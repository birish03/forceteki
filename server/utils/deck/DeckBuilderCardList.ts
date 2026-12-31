import { SwuGameFormat } from '../../game/core/Constants';
import { Contract } from '../../game/core/utils/Contract';
import type { CardArtCatalogue, ICatalogueArt } from '../cardArt/CardArtCatalogue';
import type { CardDataGetter } from '../cardData/CardDataGetter';
import type { ICardDataJson, ISetCode } from '../cardData/CardDataInterfaces';
import type { DeckValidator } from './DeckValidator';
import { findSwuSet, formatRules, isReleased, nonRotatingSets, rotationBlocks } from './SwuSetData';

/** A card as the client's deck builder shows, searches and checks it */
export interface IDeckBuilderCard {
    id: string;
    title: string;
    subtitle?: string;

    /** `unit`, `event`, `upgrade`, `leader` or `base` */
    type: string;

    /** An aspect the card has twice is listed twice */
    aspects: string[];
    traits: string[];
    keywords: string[];
    arena?: string;
    cost?: number;
    power?: number;
    hp?: number;
    unique: boolean;

    /** Everything printed on the card's sides, for searching and for reading a card whose image is missing */
    text: string;

    /** The printing a decklist names the card by */
    setId: ISetCode;

    /** Every numbered place the card has in the sets the server knows, for flipping through a set */
    setCodes: ISetCode[];

    /** The alternate arts this server has images of */
    arts: readonly ICatalogueArt[];

    /** How many copies a deck may hold, where that isn't the format's usual number */
    maxCopies?: number;

    /** What this base adds to the smallest deck allowed, where it changes it */
    deckSizeModifier?: number;

    /** Set when the engine can't play the card's abilities yet */
    unimplemented?: true;
}

export interface IDeckBuilderCardList {
    minDeckSize: number;
    maxCardCopies: number;

    /** Where the alternate arts' images are: `<root>/standard/<art id>.webp` */
    artRoot: string;

    /** The sets that have a card in the list, in release order */
    sets: { code: string; released: boolean }[];
    cards: IDeckBuilderCard[];
}

/**
 * Every card a Twin Suns deck may use, for the client's deck builder (the Twin Suns fork's `/DeckBuilder` page). It comes
 * from the same card data and rules a deck is checked against when it is played, and the same catalogue of arts.
 */
export async function buildDeckBuilderCardListAsync(
    cardDataGetter: CardDataGetter,
    deckValidator: DeckValidator,
    cardArtCatalogue: CardArtCatalogue
): Promise<IDeckBuilderCardList> {
    const format = SwuGameFormat.TwinSuns;
    const rules = formatRules.get(format);
    Contract.assertNotNullLike(rules?.maxCardCopies, `No copy limit found for format '${format}'`);

    const cards: IDeckBuilderCard[] = [];
    for (const cardId of cardDataGetter.cardIds) {
        const cardRules = deckValidator.getDeckbuildingRules(cardId, format);
        if (!cardRules) {
            continue;
        }
        cards.push({
            ...describeCard(await cardDataGetter.getCardAsync(cardId)),
            arts: cardArtCatalogue.artsOf(cardId),
            ...(cardRules.maxCopies !== rules.maxCardCopies ? { maxCopies: cardRules.maxCopies } : {}),
            ...(cardRules.deckSizeModifier ? { deckSizeModifier: cardRules.deckSizeModifier } : {}),
            ...(cardRules.implemented ? {} : { unimplemented: true as const }),
        });
    }

    const setsWithCards = new Set(cards.flatMap((card) => card.setCodes.map((setCode) => setCode.set.toLowerCase())));
    const sets = [...rotationBlocks.flatMap((block) => block.sets), ...nonRotatingSets]
        .filter((set) => setsWithCards.has(set.id))
        .map((set) => ({ code: set.id.toUpperCase(), released: isReleased(set) }));

    return { minDeckSize: rules.minDeckSize, maxCardCopies: rules.maxCardCopies, artRoot: cardArtCatalogue.root, sets, cards };
}

function describeCard(card: ICardDataJson): Omit<IDeckBuilderCard, 'arts'> {
    const printings = new Map([...(card.setCodes ?? []), card.setId]
        .filter((setCode) => findSwuSet(setCode.set))
        .map((setCode) => [`${setCode.set}_${setCode.number}`, { set: setCode.set, number: setCode.number }]));

    return {
        id: card.id,
        title: card.title,
        ...(card.subtitle ? { subtitle: card.subtitle } : {}),
        type: card.types[0],
        aspects: card.aspects ?? [],
        traits: card.traits ?? [],
        keywords: card.keywords ?? [],
        ...(card.arena ? { arena: card.arena } : {}),
        // the card data has null for a number the card doesn't print
        ...(card.cost != null ? { cost: card.cost } : {}),
        ...(card.power != null ? { power: card.power } : {}),
        ...(card.hp != null ? { hp: card.hp } : {}),
        unique: !!card.unique,
        text: [card.text, card.pilotText, card.epicAction, card.deployBox].filter(Boolean).join('\n'),
        setId: { set: card.setId.set, number: card.setId.number },
        setCodes: [...printings.values()],
    };
}
