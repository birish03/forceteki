import type { Aspect } from '../game/core/Constants';
import { Contract } from '../game/core/utils/Contract';
import type { CardArtFamily, ICardArt } from '../utils/cardArt/CardArtCatalogue';
import type { CardDataGetter } from '../utils/cardData/CardDataGetter';
import { SwuSetId } from '../utils/deck/SwuSetData';
import type { DeckValidator } from '../utils/deck/DeckValidator';
import type { Rarity } from './SetRarities';
import { setRarities } from './SetRarities';

export enum LimitedCardType {
    Leader = 'leader',
    Base = 'base',
    Unit = 'unit',
    Event = 'event',
    Upgrade = 'upgrade',
}

/** A card as Sealed and Draft handle it, and as the client is sent it */
export interface ILimitedCard {

    /** Its set code in the set it was opened in, e.g. `HMW_012`: what a decklist calls it */
    id: string;

    /** The engine's id for it, whatever set it is opened in */
    cardId: string;
    set: string;
    number: number;
    internalName: string;
    title: string;
    subtitle?: string;
    type: LimitedCardType;
    aspects: Aspect[];
    cost: number;
    power?: number;
    hp?: number;
    arena?: string;
    traits: string[];
    keywords: string[];
    text: string;
    rarity: Rarity;

    /** Whether the engine plays its abilities */
    implemented: boolean;
}

/** The special printings a pack may hold: a leader's Showcase, or another card's Prestige */
export type PulledFamily = CardArtFamily.Showcase | CardArtFamily.Prestige;

/** A copy of a card that came out of a booster */
export interface IOpenedCard extends ILimitedCard {

    /** The special printing this copy is, if it is one */
    pull: { family: PulledFamily; art: ICardArt } | null;

    /** In [0, 1): which of the card's arts this copy has for a player who wants them at random */
    roll: number;
}

/** The sets sold in boosters, newest first, with the names they go by */
export const limitedSets: readonly { id: SwuSetId; name: string }[] = [
    { id: SwuSetId.HMW, name: 'Homeworlds' },
    { id: SwuSetId.ASH, name: 'Ashes of the Empire' },
    { id: SwuSetId.LAW, name: 'A Lawless Time' },
    { id: SwuSetId.SEC, name: 'Secrets of Power' },
    { id: SwuSetId.LOF, name: 'Legends of the Force' },
    { id: SwuSetId.JTL, name: 'Jump to Lightspeed' },
    { id: SwuSetId.TWI, name: 'Twilight of the Republic' },
    { id: SwuSetId.SHD, name: 'Shadows of the Galaxy' },
    { id: SwuSetId.SOR, name: 'Spark of Rebellion' },
];

export function isLimitedSet(set: unknown): set is SwuSetId {
    return limitedSets.some(({ id }) => id === set);
}

/** The card's set code, as decklists write it */
export function setCodeOf(set: SwuSetId, number: number): string {
    return `${set.toUpperCase()}_${String(number).padStart(3, '0')}`;
}

/** Every card of each set sold in boosters, with its rarity. A set is read the first time it is asked for. */
export class LimitedCardCatalogue {
    private readonly sets = new Map<SwuSetId, Promise<readonly ILimitedCard[]>>();

    public constructor(
        private readonly cardDataGetter: CardDataGetter,
        private readonly deckValidator: DeckValidator
    ) {}

    public getSetAsync(set: SwuSetId): Promise<readonly ILimitedCard[]> {
        let cards = this.sets.get(set);
        if (!cards) {
            cards = this.readSetAsync(set);
            this.sets.set(set, cards);
            // a set that could not be read is read again the next time
            cards.catch(() => this.sets.delete(set));
        }
        return cards;
    }

    private readSetAsync(set: SwuSetId): Promise<ILimitedCard[]> {
        const rarities = setRarities[set];
        Contract.assertNotNullLike(rarities, `No booster rarities for set '${set}'`);
        return Promise.all([...rarities].map((rarity, index) => this.readCardAsync(set, index + 1, rarity as Rarity)));
    }

    private async readCardAsync(set: SwuSetId, number: number, rarity: Rarity): Promise<ILimitedCard> {
        const id = setCodeOf(set, number);
        const data = await this.cardDataGetter.getCardBySetCodeAsync(id);
        return {
            id,
            cardId: data.id,
            set: set.toUpperCase(),
            number,
            internalName: data.internalName,
            title: data.title,
            ...(data.subtitle ? { subtitle: data.subtitle } : {}),
            type: LimitedCardCatalogue.typeOf(data.types, id),
            aspects: data.aspects as Aspect[],
            cost: data.cost ?? 0,
            ...(data.power != null ? { power: data.power } : {}),
            ...(data.hp != null ? { hp: data.hp } : {}),
            ...(data.arena ? { arena: data.arena } : {}),
            traits: data.traits,
            keywords: data.keywords ?? [],
            text: data.text ?? '',
            rarity,
            implemented: this.deckValidator.getDeckbuildingCardInfo(id)?.implemented ?? false,
        };
    }

    private static typeOf(types: string[], id: string): LimitedCardType {
        const type = Object.values(LimitedCardType).find((candidate) => types.includes(candidate));
        Contract.assertNotNullLike(type, `${id} is of no type found in a booster: ${types.join(' ')}`);
        return type;
    }
}
