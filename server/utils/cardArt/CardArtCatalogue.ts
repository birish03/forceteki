import fs from 'fs';
import { logger } from '../../logger';
import { Contract } from '../../game/core/utils/Contract';

/**
 * Which art a player's cards show (the Twin Suns fork's alternate arts: roadmap Phase 6b.2, step 3). The art is picked
 * once for each card, when its deck is loaded or the token is made, so a card never changes art during a game.
 */
export enum CardArtChoice {

    /** Every card in its standard printing */
    Standard = 'standard',

    /** Each card in its finest art: a leader's Showcase, another card's Prestige, else its Hyperspace art */
    BestAvailable = 'best',

    /** Each copy in one of its arts at random, the promos included, or in its standard printing */
    Random = 'random',
}

/** What a player who never chose gets: the server has the arts so that they are seen */
export const DefaultCardArtChoice = CardArtChoice.BestAvailable;

/** The kinds of alternate art the catalogue lists (`selfhost/card-art-tool/build-variant-map.js`) */
export enum CardArtFamily {
    Hyperspace = 'hyperspace',
    Showcase = 'showcase',
    Prestige = 'prestige',
    WeeklyPlay = 'weeklyPlay',
    Promo = 'promo',
}

/** One of a card's alternate arts in the catalogue */
export interface ICatalogueArt {
    id: string;
    family: CardArtFamily;
    variantType: string;
}

/**
 * An alternate art as a card sends it to the client. Its images are `<root>/<format>/<id><suffix>.webp`, with the
 * formats and suffixes of the standard card images (`standard` or `truncated`; `-base`, `-base2` for a leader's sides).
 */
export interface ICardArt {
    root: string;
    id: string;
}

/** Best available takes the first family in this order that a card has: Showcase is only ever a leader's, and Prestige never is */
const bestAvailableOrder: readonly CardArtFamily[] = [CardArtFamily.Showcase, CardArtFamily.Prestige, CardArtFamily.Hyperspace];

/** What may appear in a link the client builds: a root-relative path, and a plain id */
const imageRootPattern = /^\/[A-Za-z0-9/_.-]*$/;
const artIdPattern = /^[A-Za-z0-9_-]+$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The alternate arts this server has images of, by the engine's card id: the catalogue the deploy writes
 * (`selfhost/card-art-tool/build-card-art.js`). A server without one, as upstream Karabast and the tests, has none, and
 * every card shows its standard art.
 */
export class CardArtCatalogue {
    public static readonly Empty = new CardArtCatalogue('', new Map());

    /** A choice as a client sent it, or undefined for anything that isn't one */
    public static parseChoice(value: unknown): CardArtChoice | undefined {
        return Object.values(CardArtChoice).find((choice) => choice === value);
    }

    /**
     * The catalogue in a file, read once when the server starts. No path or no file means no alternate arts; neither does
     * a file that can't be read, which is logged but never stops the server.
     */
    public static loadFile(path: string | undefined): CardArtCatalogue {
        if (!path) {
            return CardArtCatalogue.Empty;
        }
        if (!fs.existsSync(path)) {
            logger.info(`CardArtCatalogue: no catalogue at ${path}, so cards show their standard art`);
            return CardArtCatalogue.Empty;
        }
        try {
            const catalogue = CardArtCatalogue.fromJson(JSON.parse(fs.readFileSync(path, 'utf8')));
            logger.info(`CardArtCatalogue: alternate arts for ${catalogue.cardCount} cards, from ${path}`);
            return catalogue;
        } catch (error) {
            logger.error(`CardArtCatalogue: could not read ${path}, so cards show their standard art`, error);
            return CardArtCatalogue.Empty;
        }
    }

    /**
     * The catalogue from its JSON, keeping only the arts that are well formed. An image root that isn't a plain
     * root-relative path gives no arts at all, since every link would be built from it.
     */
    public static fromJson(json: unknown): CardArtCatalogue {
        if (!isRecord(json) || typeof json.imageRoot !== 'string' || !imageRootPattern.test(json.imageRoot) || !isRecord(json.cards)) {
            logger.error('CardArtCatalogue: the catalogue has no valid image root or card list, so cards show their standard art');
            return CardArtCatalogue.Empty;
        }

        const families = new Set<unknown>(Object.values(CardArtFamily));
        const isArt = (art: unknown): art is ICatalogueArt => isRecord(art) &&
          typeof art.id === 'string' && artIdPattern.test(art.id) &&
          families.has(art.family) &&
          typeof art.variantType === 'string';

        const artsByCardId = new Map<string, readonly ICatalogueArt[]>();
        for (const [cardId, arts] of Object.entries(json.cards)) {
            const valid = Array.isArray(arts)
                ? arts.filter(isArt).map((art) => ({ id: art.id, family: art.family, variantType: art.variantType }))
                : [];
            if (valid.length > 0) {
                artsByCardId.set(cardId, valid);
            }
        }
        return new CardArtCatalogue(json.imageRoot.replace(/\/+$/, ''), artsByCardId);
    }

    private constructor(
        private readonly imageRoot: string,
        private readonly artsByCardId: ReadonlyMap<string, readonly ICatalogueArt[]>
    ) {}

    /** How many cards have an alternate art */
    public get cardCount(): number {
        return this.artsByCardId.size;
    }

    /** Where the arts' images are: `<root>/<format>/<art id>.webp` */
    public get root(): string {
        return this.imageRoot;
    }

    /** Every alternate art of a card, by the engine's card id; none for a card that has only its standard art */
    public artsOf(cardId: string): readonly ICatalogueArt[] {
        return this.artsByCardId.get(cardId) ?? [];
    }

    /**
     * The art a copy of a card shows for a player's choice, or undefined for its standard art.
     * @param cardId the engine's card id (`card.id`)
     * @param random a number in [0, 1), for Random
     */
    public pickArt(cardId: string, choice: CardArtChoice, random: () => number): ICardArt | undefined {
        const arts = this.artsByCardId.get(cardId);
        if (!arts) {
            return undefined;
        }

        switch (choice) {
            case CardArtChoice.Standard:
                return undefined;
            case CardArtChoice.BestAvailable: {
                const family = bestAvailableOrder.find((candidate) => arts.some((art) => art.family === candidate));
                return family ? this.cardArtFor(arts.find((art) => art.family === family)) : undefined;
            }
            case CardArtChoice.Random: {
                // the standard art is one of the choices too
                const index = Math.floor(random() * (arts.length + 1));
                return index < arts.length ? this.cardArtFor(arts[index]) : undefined;
            }
            default:
                Contract.fail(`Unknown card art choice: ${choice}`);
        }
    }

    /** The card's art of the family given, or undefined if it has none */
    public artOf(cardId: string, family: CardArtFamily): ICardArt | undefined {
        const art = this.artsByCardId.get(cardId)?.find((candidate) => candidate.family === family);
        return art && this.cardArtFor(art);
    }

    private cardArtFor(art: ICatalogueArt): ICardArt {
        return { root: this.imageRoot, id: art.id };
    }
}
