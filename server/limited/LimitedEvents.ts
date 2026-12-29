import { v4 as uuid } from 'uuid';
import { nextBotName } from '../game/bots/LobbyBots';
import { Randomness } from '../game/core/Randomness';
import type { IScheduler } from '../utils/IScheduler';
import type { ISwuDbFormatDecklist } from '../utils/deck/DeckInterfaces';
import type { SwuSetId } from '../utils/deck/SwuSetData';
import type { IBooster } from './Boosters';
import { commonBases, openBooster } from './Boosters';
import type { ILimitedCard, LimitedCardCatalogue } from './LimitedCards';
import { LimitedCardType, limitedSets } from './LimitedCards';
import type { ILimitedDeck, ILimitedPool } from './LimitedDeckBuilder';
import { buildLimitedDeck, toDecklist } from './LimitedDeckBuilder';
import { boostersPerDrafter, DraftStage, LimitedDraft } from './LimitedDraft';

export enum LimitedKind {
    Sealed = 'sealed',
    Draft = 'draft',
}

/** Boosters each player opens in Sealed */
export const boostersPerSealedPool = 6;

/** A draft table: one person and seven bots. In Sealed too, there are seven bots to play. */
export const seatCount = 8;

/** The person's seat */
const playerSeat = 0;

/** How long an event is kept after its player last used it */
const eventLifetimeMs = 24 * 60 * 60 * 1000;

/** The most events kept: past it, the one unused the longest goes */
const maxEvents = 200;

/** A deck as the client sends it: set codes, one for each copy */
export interface ILimitedDeckChoice {
    leader: string;
    base: string;
    cards: string[];
}

/** Whether what a client sent is a deck: whether its cards are the player's own is checked against their pool */
export function isLimitedDeckChoice(deck: unknown): deck is ILimitedDeckChoice {
    const { leader, base, cards } = (deck ?? {}) as Partial<ILimitedDeckChoice>;
    return typeof leader === 'string' && typeof base === 'string' && Array.isArray(cards) && cards.every((id) => typeof id === 'string');
}

interface ILimitedOpponent {
    name: string;
    deck: ILimitedDeck | null;
    played: boolean;
}

interface ILimitedEvent {
    id: string;
    kind: LimitedKind;
    set: SwuSetId;
    setCards: readonly ILimitedCard[];
    randomness: Randomness;
    lastUsed: number;

    /** The player's boosters, in Sealed */
    boosters: IBooster[] | null;
    draft: LimitedDraft | null;

    /** By seat, from seat 1 */
    opponents: ILimitedOpponent[];
}

/** An event as its player's client is sent it */
export interface ILimitedEventState {
    id: string;
    kind: LimitedKind;
    set: string;
    setName: string;

    /** The player's boosters as they open them, in Sealed */
    boosters?: IBooster[];
    draft?: ILimitedDraftState;

    /** What the player has to build with: all of it in Sealed, what they have picked so far in a draft */
    pool: ILimitedPool;

    /** Whether the player may build a deck and play: always in Sealed, and once the draft is done */
    canBuild: boolean;
    opponents: ILimitedOpponentState[];
}

export interface ILimitedDraftState {
    stage: DraftStage;
    round: number;
    pickNumber: number;
    picksThisRound: number;
    passesLeft: boolean;

    /** What the player picks from now */
    pack: readonly ILimitedCard[];
}

export interface ILimitedOpponentState {

    /** 1 is on the player's left: they pass to them first */
    seat: number;
    name: string;

    /** The leaders they drafted, which everyone sees */
    leaders: ILimitedCard[];
    played: boolean;
}

/**
 * Everyone's Sealed pools and drafts. They are kept in memory, one a player: a new one takes the place of the last, and a
 * restart of the server ends them all.
 */
export class LimitedEvents {
    private readonly events = new Map<string, ILimitedEvent>();

    public constructor(
        private readonly catalogue: LimitedCardCatalogue,
        private readonly scheduler: Pick<IScheduler, 'now'>
    ) {}

    public async startAsync(userId: string, kind: LimitedKind, set: SwuSetId, seed: string = uuid()): Promise<ILimitedEventState> {
        const setCards = await this.catalogue.getSetAsync(set);
        const randomness = new Randomness(seed);
        const open = (count: number) => Array.from({ length: count }, () => openBooster(set, setCards, randomness));

        const names: string[] = [];
        while (names.length < seatCount - 1) {
            names.push(nextBotName(names));
        }

        const isSealed = kind === LimitedKind.Sealed;
        const event: ILimitedEvent = {
            id: uuid(),
            kind,
            set,
            setCards,
            randomness,
            lastUsed: this.scheduler.now(),
            boosters: isSealed ? open(boostersPerSealedPool) : null,
            draft: isSealed ? null : new LimitedDraft(Array.from({ length: seatCount }, () => open(boostersPerDrafter)), [playerSeat], randomness),
            opponents: names.map((name) => ({ name, deck: null, played: false })),
        };

        this.events.delete(userId);
        this.dropOldEvents();
        this.events.set(userId, event);
        return this.stateOf(event);
    }

    public getState(userId: string): ILimitedEventState | null {
        const event = this.find(userId);
        return event ? this.stateOf(event) : null;
    }

    /**
     * The player picks a card. `pickNumber` says which pick it is for, so that one sent twice, or from another tab that is
     * behind, is not taken for the next: that changes nothing. Null if they have no such draft.
     */
    public pick(userId: string, eventId: string, pickNumber: number, cardId: string): ILimitedEventState | null {
        const event = this.find(userId, eventId);
        if (!event?.draft) {
            return null;
        }
        if (event.draft.pickNumber === pickNumber) {
            event.draft.pick(playerSeat, cardId);
        }
        return this.stateOf(event);
    }

    /** The deck a bot would build from the player's pool; null if they have no such event, or are still drafting */
    public suggestDeck(userId: string, eventId: string): ILimitedDeckChoice | null {
        const event = this.find(userId, eventId);
        if (!event || !this.canBuild(event)) {
            return null;
        }
        const deck = buildLimitedDeck(this.poolOf(event), event.randomness);
        return { leader: deck.leader.id, base: deck.base.id, cards: deck.cards.map(({ id }) => id) };
    }

    /**
     * The player's deck as a decklist, with what is left of their pool as its sideboard. Null if it is not made from their
     * pool: whether it is big enough is for the deck validator.
     */
    public buildDecklist(userId: string, eventId: string, choice: ILimitedDeckChoice): ISwuDbFormatDecklist | null {
        const event = this.find(userId, eventId);
        if (!event || !this.canBuild(event)) {
            return null;
        }
        const pool = this.poolOf(event);
        const leader = pool.leaders.find(({ id }) => id === choice.leader);
        const base = pool.bases.find(({ id }) => id === choice.base);
        if (!leader || !base) {
            return null;
        }

        const left = [...pool.cards];
        const cards: ILimitedCard[] = [];
        for (const id of choice.cards) {
            const index = left.findIndex((card) => card.id === id);
            if (index < 0) {
                return null;
            }
            cards.push(...left.splice(index, 1));
        }

        const { name } = limitedSets.find(({ id }) => id === event.set);
        const decklist = toDecklist({ leader, base, cards }, `${name} ${event.kind === LimitedKind.Sealed ? 'Sealed' : 'Draft'}`, 'Limited');
        const { deck: sideboard } = toDecklist({ leader, base, cards: left }, '', '');
        return { ...decklist, sideboard };
    }

    /** The bot in the seat given, with the deck it built, to play; null if there is none */
    public getOpponent(userId: string, eventId: string, seat: number): { name: string; decklist: ISwuDbFormatDecklist } | null {
        const event = this.find(userId, eventId);
        const opponent = event && this.canBuild(event) ? event.opponents[seat - 1] : undefined;
        if (!opponent) {
            return null;
        }
        opponent.deck ??= this.buildOpponentDeck(event, seat);
        return { name: opponent.name, decklist: toDecklist(opponent.deck, `${opponent.name}'s deck`, 'Karabast bot') };
    }

    public markPlayed(userId: string, eventId: string, seat: number): void {
        const opponent = this.find(userId, eventId)?.opponents[seat - 1];
        if (opponent) {
            opponent.played = true;
        }
    }

    private buildOpponentDeck(event: ILimitedEvent, seat: number): ILimitedDeck {
        if (event.draft) {
            const { leaders, cards } = event.draft.getSeat(seat);
            return buildLimitedDeck(LimitedEvents.poolFrom(event, leaders, cards), event.randomness);
        }
        const boosters = Array.from({ length: boostersPerSealedPool }, () => openBooster(event.set, event.setCards, event.randomness));
        return buildLimitedDeck(LimitedEvents.sealedPool(event, boosters), event.randomness);
    }

    private poolOf(event: ILimitedEvent): ILimitedPool {
        if (event.draft) {
            const { leaders, cards } = event.draft.getSeat(playerSeat);
            return LimitedEvents.poolFrom(event, leaders, cards);
        }
        return LimitedEvents.sealedPool(event, event.boosters);
    }

    private static sealedPool(event: ILimitedEvent, boosters: readonly IBooster[]): ILimitedPool {
        return LimitedEvents.poolFrom(
            event,
            boosters.map(({ leader }) => leader),
            boosters.flatMap(({ base, cards }) => [base, ...cards])
        );
    }

    /** Sorts what a player opened or picked into a pool, whose bases are their own and the set's common ones */
    private static poolFrom(event: ILimitedEvent, leaders: readonly ILimitedCard[], cards: readonly ILimitedCard[]): ILimitedPool {
        const bases = [...commonBases(event.setCards), ...cards.filter(({ type }) => type === LimitedCardType.Base)];
        return {
            leaders,
            bases: [...new Map(bases.map((base) => [base.id, base])).values()],
            cards: cards.filter(({ type }) => type !== LimitedCardType.Base),
        };
    }

    private canBuild(event: ILimitedEvent): boolean {
        return !event.draft || event.draft.stage === DraftStage.Done;
    }

    private stateOf(event: ILimitedEvent): ILimitedEventState {
        const { draft } = event;
        return {
            id: event.id,
            kind: event.kind,
            set: event.set.toUpperCase(),
            setName: limitedSets.find(({ id }) => id === event.set).name,
            ...(event.boosters ? { boosters: event.boosters } : {}),
            ...(draft ? {
                draft: {
                    stage: draft.stage,
                    round: draft.round,
                    pickNumber: draft.pickNumber,
                    picksThisRound: draft.picksThisRound,
                    passesLeft: draft.passesLeft,
                    pack: draft.packFor(playerSeat),
                }
            } : {}),
            pool: this.poolOf(event),
            canBuild: this.canBuild(event),
            opponents: event.opponents.map(({ name, played }, index) => ({
                seat: index + 1,
                name,
                leaders: draft ? draft.getSeat(index + 1).leaders : [],
                played,
            })),
        };
    }

    /** The player's event, if it is the one asked for and not too old; finding it keeps it */
    private find(userId: string, eventId?: string): ILimitedEvent | null {
        const event = this.events.get(userId);
        if (!event || (eventId != null && event.id !== eventId)) {
            return null;
        }
        const now = this.scheduler.now();
        if (now - event.lastUsed > eventLifetimeMs) {
            this.events.delete(userId);
            return null;
        }
        event.lastUsed = now;
        return event;
    }

    /** Lets go of the events nobody has used for a day, and makes room for one more */
    private dropOldEvents(): void {
        const now = this.scheduler.now();
        const byLastUse = [...this.events].sort(([, a], [, b]) => a.lastUsed - b.lastUsed);
        byLastUse.forEach(([userId, event], index) => {
            if (now - event.lastUsed > eventLifetimeMs || byLastUse.length - index >= maxEvents) {
                this.events.delete(userId);
            }
        });
    }
}
