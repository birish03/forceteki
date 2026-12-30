import { createHash } from 'crypto';
import { v4 as uuid } from 'uuid';
import { nextBotName } from '../game/bots/LobbyBots';
import type { IRandomness } from '../game/core/Randomness';
import { Helpers } from '../game/core/utils/Helpers';
import type { ISwuDbFormatDecklist } from '../utils/deck/DeckInterfaces';
import type { SwuSetId } from '../utils/deck/SwuSetData';
import type { User } from '../utils/user/User';
import type { IBooster } from './Boosters';
import { commonBases, openBooster } from './Boosters';
import type { ILimitedCard } from './LimitedCards';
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

/** A table: up to this many people, with bots in the seats that are left */
export const seatCount = 8;

/** How long after their client last asked for the table a person counts as away */
export const awayAfterMs = 20 * 1000;

/** Something a person asked for that cannot be done, with a message for them and the HTTP status that goes with it */
export class LimitedRefusal extends Error {
    public constructor(message: string, public readonly status = 400) {
        super(message);
    }
}

export interface ILimitedPerson {
    id: string;
    name: string;
}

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

/** A person with the deck they play */
export interface ILimitedPlayer {
    user: User;
    decklist: ISwuDbFormatDecklist;
}

/** The games the people at the tables are in, which the server knows and a table does not */
export interface ILimitedGames {

    /** The game (or lobby) the person is in that is not over, or null */
    gameOf(userId: string): ILimitedGameState | null;
}

export interface ILimitedGameState {

    /** Whom they play; null while nobody else is there */
    opponent: string | null;

    /** Whether the game waits for them to come to it for the first time */
    isNew: boolean;
}

export enum LimitedPresence {
    Here = 'here',
    Away = 'away',
    Playing = 'playing',
}

/** An event as one of the people at its table is sent it */
export interface ILimitedEventState {

    /** Also the invitation to the table: whoever has it can join */
    id: string;

    /** Stands for all of this: a client that sends it back is told whether anything has changed */
    version: string;
    kind: LimitedKind;
    set: string;
    setName: string;

    /** Whether the packs are open; until then people can join */
    isStarted: boolean;

    /** Whether this player is the one to start it */
    isHost: boolean;
    name: string;
    wins: number;
    losses: number;

    /** Whether a bot picks for this player in the draft */
    letsBotPick: boolean;

    /** The game this player has not finished, or has yet to come to */
    game: ILimitedGameState | null;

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

    /** What the player picks from now: nothing while others have yet to pick */
    pack: readonly ILimitedCard[];
}

export interface ILimitedOpponentState {

    /** 1 is on the player's left: they pass to them first */
    seat: number;
    name: string;
    isBot: boolean;
    isHost: boolean;

    /** The leaders they drafted, which everyone sees */
    leaders: ILimitedCard[];
    presence: LimitedPresence;

    /** Whether the draft waits for them to pick */
    isPicking: boolean;
    letsBotPick: boolean;

    /** Whether this player has asked them for a game, or they have asked this player */
    challenge: 'sent' | 'received' | null;

    /** This player's games against them */
    won: number;
    lost: number;
    drawn: number;
}

interface ISeat {

    /** The person's user id, or one of the bot's own */
    id: string;
    name: string;

    /** Null for a bot */
    person: { lastSeen: number; letsBotPick: boolean } | null;

    /** What they opened, once the event has started */
    boosters: IBooster[];

    /** What a bot has built, once somebody plays it */
    botDeck: ILimitedDeck | null;
}

interface IChallenge {
    from: string;
    to: string;
    player: ILimitedPlayer;
}

interface IGameResult {
    gameId: string;
    players: readonly string[];
    winners: readonly string[];
}

/**
 * One Sealed event or draft: people sit down until one of them starts it, bots take the seats that are left, and everyone
 * opens packs (or drafts them), builds a deck, and plays anyone at the table as often as they like, changing their deck in
 * between. Whoever leaves is replaced by a bot, so nobody else has to stop.
 *
 * To each person their own seat is 0 and the others count from their left, so no client is sent another's user id: an
 * anonymous player is known by nothing else.
 */
export class LimitedTable {
    public readonly id = uuid();
    private seats: ISeat[];
    private isStarted = false;
    private hostId: string;
    private draft: LimitedDraft | null = null;

    /** At most one from each person */
    private challenges: IChallenge[] = [];
    private results: IGameResult[] = [];

    public constructor(
        private readonly kind: LimitedKind,
        private readonly set: SwuSetId,
        private readonly setCards: readonly ILimitedCard[],
        private readonly randomness: IRandomness,
        private readonly now: () => number,
        host: ILimitedPerson
    ) {
        this.hostId = host.id;
        this.seats = [this.seatFor(host)];
    }

    public get peopleIds(): string[] {
        return this.seats.filter(({ person }) => person).map(({ id }) => id);
    }

    /** Notes that the person's client has just asked for the table */
    public see(userId: string): void {
        this.seats[this.seatOf(userId)].person.lastSeen = this.now();
    }

    /**
     * Seats one more person. Until the event starts, any of the eight seats will do. A Sealed event can also be joined
     * later, in a bot's place (one that has not been played, if there is one), as nobody waits for anyone there.
     */
    public join(person: ILimitedPerson): void {
        if (this.seats.some(({ name }) => name.toLowerCase() === person.name.toLowerCase())) {
            throw new LimitedRefusal(`Someone at this table is already called ${person.name}. Pick another nickname.`);
        }
        if (!this.isStarted) {
            if (this.seats.length >= seatCount) {
                throw new LimitedRefusal('This table is full.');
            }
            this.seats.push(this.seatFor(person));
            return;
        }
        if (this.kind === LimitedKind.Draft) {
            throw new LimitedRefusal('That draft has started already. Ask them to open a new table.');
        }
        const bots = this.seats.filter((seat) => !seat.person);
        const free = bots.find(({ id }) => !this.results.some(({ players }) => players.includes(id))) ?? bots[0];
        if (!free) {
            throw new LimitedRefusal('This table is full.');
        }
        this.seats[this.seats.indexOf(free)] = { ...this.seatFor(person), boosters: this.openBoosters() };
    }

    /** The person gets up: a bot goes on with their cards, or, before the start, their seat is free again */
    public leave(userId: string): void {
        const index = this.seatOf(userId);
        this.challenges = this.challenges.filter(({ from, to }) => from !== userId && to !== userId);
        if (this.isStarted) {
            this.seats[index] = { ...this.seats[index], id: uuid(), name: this.newBotName(), person: null };
            this.draft?.setPerson(index, false);
        } else {
            this.seats.splice(index, 1);
        }
        if (this.hostId === userId) {
            this.hostId = this.peopleIds[0];
        }
    }

    /** Fills the seats that are left with bots, seats everyone at random, and opens the packs */
    public start(userId: string): void {
        if (this.isStarted) {
            return;
        }
        if (this.actingHostId !== userId) {
            throw new LimitedRefusal(`Only ${this.seats.find(({ id }) => id === this.actingHostId).name} can start.`);
        }
        while (this.seats.length < seatCount) {
            this.seats.push({ id: uuid(), name: this.newBotName(), person: null, boosters: [], botDeck: null });
        }
        this.seats = Helpers.shuffle(this.seats, this.randomness);
        this.seats.forEach((seat) => {
            seat.boosters = this.openBoosters();
        });
        this.isStarted = true;
        if (this.kind === LimitedKind.Draft) {
            const people = this.seats.flatMap(({ person }, index) => (person ? [index] : []));
            this.draft = new LimitedDraft(this.seats.map(({ boosters }) => boosters), people, this.randomness);
        }
    }

    /**
     * The player picks a card. `pickNumber` says which pick it is for, so that one sent twice, or from another tab that is
     * behind, is not taken for the next: that changes nothing.
     */
    public pick(userId: string, pickNumber: number, cardId: string): void {
        if (this.draft?.pickNumber === pickNumber) {
            this.draft.pick(this.seatOf(userId), cardId);
        }
    }

    /**
     * Has a bot pick for someone, or gives them their seat back. Everyone decides that for themselves; for somebody else
     * only while the table waits for them and they are away.
     */
    public letBotPick(userId: string, seat: number, on: boolean): void {
        const index = this.resolveSeat(userId, seat);
        const { person, name } = this.seats[index];
        if (!this.draft || !person) {
            throw new LimitedRefusal('Nobody drafts in that seat.');
        }
        if (seat !== 0 && !(on && this.isAway(this.seats[index]))) {
            throw new LimitedRefusal(`${name} is here, and picks for themselves.`);
        }
        person.letsBotPick = on;
        this.draft.setPerson(index, !on);
    }

    /** The deck a bot would build from the player's pool */
    public suggestDeck(userId: string): ILimitedDeckChoice {
        this.requireBuilding();
        const deck = buildLimitedDeck(this.poolOf(this.seatOf(userId)), this.randomness);
        return { leader: deck.leader.id, base: deck.base.id, cards: deck.cards.map(({ id }) => id) };
    }

    /**
     * The player's deck as a decklist, with what is left of their pool as its sideboard. It has to be made from their
     * pool: whether it is big enough is for the deck validator.
     */
    public buildDecklist(userId: string, choice: ILimitedDeckChoice): ISwuDbFormatDecklist {
        this.requireBuilding();
        const notTheirs = () => new LimitedRefusal('That deck is not made from the cards you opened');
        const pool = this.poolOf(this.seatOf(userId));
        const leader = pool.leaders.find(({ id }) => id === choice.leader);
        const base = pool.bases.find(({ id }) => id === choice.base);
        if (!leader || !base) {
            throw notTheirs();
        }

        const left = [...pool.cards];
        const cards: ILimitedCard[] = [];
        for (const id of choice.cards) {
            const index = left.findIndex((card) => card.id === id);
            if (index < 0) {
                throw notTheirs();
            }
            cards.push(...left.splice(index, 1));
        }

        const decklist = toDecklist({ leader, base, cards }, `${this.setName} ${this.kind === LimitedKind.Sealed ? 'Sealed' : 'Draft'}`, 'Limited');
        const { deck: sideboard } = toDecklist({ leader, base, cards: left }, '', '');
        return { ...decklist, sideboard };
    }

    /** The bot in the seat given, with the deck it built, to play */
    public getBot(userId: string, seat: number): { id: string; name: string; decklist: ISwuDbFormatDecklist } {
        this.requireBuilding();
        const index = this.resolveSeat(userId, seat);
        const bot = this.seats[index];
        if (bot.person) {
            throw new LimitedRefusal(`${bot.name} is no bot: ask them for a game.`);
        }
        bot.botDeck ??= buildLimitedDeck(this.poolOf(index), this.randomness);
        return { id: bot.id, name: bot.name, decklist: toDecklist(bot.botDeck, `${bot.name}'s deck`, 'Karabast bot') };
    }

    /**
     * Asks the person in the seat given for a game, in place of anyone the player asked before. If that person has asked
     * them already, this accepts it, and they are returned with their deck for the server to start the game.
     */
    public challenge(userId: string, seat: number, player: ILimitedPlayer): ILimitedPlayer | null {
        this.requireBuilding();
        const other = this.seats[this.resolveSeat(userId, seat)];
        if (!other.person) {
            throw new LimitedRefusal(`${other.name} plays whenever you like: there is no need to ask.`);
        }
        const received = this.challenges.find(({ from, to }) => from === other.id && to === userId);
        if (received) {
            return received.player;
        }
        this.endChallengeFrom(userId);
        this.challenges.push({ from: userId, to: other.id, player });
        return null;
    }

    /** Gives a challenge the player has sent the deck as it is now; nothing if it has been answered */
    public updateChallenge(userId: string, player: ILimitedPlayer): void {
        const sent = this.challenges.find(({ from }) => from === userId);
        if (sent) {
            sent.player = player;
        }
    }

    /** Takes back what the player asked the person in the seat given, or turns down what they were asked */
    public endChallenge(userId: string, seat: number): void {
        const other = this.seats[this.resolveSeat(userId, seat)];
        this.challenges = this.challenges.filter(({ from, to }) => !(from === userId && to === other.id) && !(from === other.id && to === userId));
    }

    /** The player starts a game, so they no longer wait for the one they asked for */
    public endChallengeFrom(userId: string): void {
        this.challenges = this.challenges.filter(({ from }) => from !== userId);
    }

    /** Notes who won a game between two at the table (both for a draw), or, with null, that its end was undone */
    public recordResult(gameId: string, players: readonly string[], winners: readonly string[] | null): void {
        this.results = this.results.filter((result) => result.gameId !== gameId);
        if (winners) {
            this.results.push({ gameId, players, winners });
        }
    }

    public stateFor(userId: string, games: ILimitedGames): ILimitedEventState {
        const index = this.seatOf(userId);
        const { name, person, boosters } = this.seats[index];
        const { draft } = this;
        const mine = this.results.filter(({ players }) => players.includes(userId));
        const isWin = ({ winners }: IGameResult) => winners.length === 1 && winners[0] === userId;
        const isLoss = ({ winners }: IGameResult) => !winners.includes(userId);

        const state: Omit<ILimitedEventState, 'version'> = {
            id: this.id,
            kind: this.kind,
            set: this.set.toUpperCase(),
            setName: this.setName,
            isStarted: this.isStarted,
            isHost: this.actingHostId === userId,
            name,
            wins: mine.filter(isWin).length,
            losses: mine.filter(isLoss).length,
            letsBotPick: person.letsBotPick,
            game: games.gameOf(userId),
            ...(this.isStarted && !draft ? { boosters } : {}),
            ...(draft ? {
                draft: {
                    stage: draft.stage,
                    round: draft.round,
                    pickNumber: draft.pickNumber,
                    picksThisRound: draft.picksThisRound,
                    passesLeft: draft.passesLeft,
                    pack: draft.packFor(index),
                }
            } : {}),
            pool: this.isStarted ? this.poolOf(index) : { leaders: [], bases: [], cards: [] },
            canBuild: this.canBuild,
            opponents: Array.from({ length: this.seats.length - 1 }, (_, place) => {
                const seat = place + 1;
                const other = this.seats[(index + seat) % this.seats.length];
                const between = mine.filter(({ players }) => players.includes(other.id));
                return {
                    seat,
                    name: other.name,
                    isBot: !other.person,
                    isHost: other.id === this.actingHostId,
                    leaders: draft ? draft.getSeat((index + seat) % this.seats.length).leaders : [],
                    presence: this.presenceOf(other, games),
                    isPicking: draft?.isWaitingFor((index + seat) % this.seats.length) ?? false,
                    letsBotPick: other.person?.letsBotPick ?? false,
                    challenge: this.challengeBetween(userId, other.id),
                    won: between.filter(isWin).length,
                    lost: between.filter(isLoss).length,
                    drawn: between.filter((result) => !isWin(result) && !isLoss(result)).length,
                };
            }),
        };
        return { ...state, version: createHash('sha256').update(JSON.stringify(state))
            .digest('hex')
            .slice(0, 16) };
    }

    private get setName(): string {
        return limitedSets.find(({ id }) => id === this.set).name;
    }

    private get canBuild(): boolean {
        return this.isStarted && (!this.draft || this.draft.stage === DraftStage.Done);
    }

    /** Who may start: the person who opened the table, or while they are away, the first who is here */
    private get actingHostId(): string {
        const host = this.seats.find(({ id }) => id === this.hostId);
        return host && !this.isAway(host) ? host.id : this.seats.find((seat) => seat.person && !this.isAway(seat))?.id ?? this.hostId;
    }

    private requireBuilding(): void {
        if (!this.canBuild) {
            throw new LimitedRefusal('The packs are not all open yet.');
        }
    }

    private seatFor({ id, name }: ILimitedPerson): ISeat {
        return { id, name, person: { lastSeen: this.now(), letsBotPick: false }, boosters: [], botDeck: null };
    }

    private seatOf(userId: string): number {
        return this.seats.findIndex(({ id, person }) => person && id === userId);
    }

    /** The place in {@link seats} of a seat as the player counts them: 0 is their own, and 1 is on their left */
    private resolveSeat(userId: string, seat: number): number {
        if (!Number.isInteger(seat) || seat < 0 || seat >= this.seats.length) {
            throw new LimitedRefusal('There is no such seat.');
        }
        return (this.seatOf(userId) + seat) % this.seats.length;
    }

    private isAway({ person }: ISeat): boolean {
        return person != null && this.now() - person.lastSeen > awayAfterMs;
    }

    private presenceOf(seat: ISeat, games: ILimitedGames): LimitedPresence {
        if (seat.person && games.gameOf(seat.id)) {
            return LimitedPresence.Playing;
        }
        return this.isAway(seat) ? LimitedPresence.Away : LimitedPresence.Here;
    }

    private challengeBetween(userId: string, otherId: string): 'sent' | 'received' | null {
        if (this.challenges.some(({ from, to }) => from === userId && to === otherId)) {
            return 'sent';
        }
        return this.challenges.some(({ from, to }) => from === otherId && to === userId) ? 'received' : null;
    }

    private newBotName(): string {
        return nextBotName(this.seats.map(({ name }) => name));
    }

    private openBoosters(): IBooster[] {
        const count = this.kind === LimitedKind.Sealed ? boostersPerSealedPool : boostersPerDrafter;
        return Array.from({ length: count }, () => openBooster(this.set, this.setCards, this.randomness));
    }

    /** What a seat opened or picked, sorted into a pool, whose bases are its own and the set's common ones */
    private poolOf(index: number): ILimitedPool {
        const { boosters } = this.seats[index];
        const leaders = this.draft ? this.draft.getSeat(index).leaders : boosters.map(({ leader }) => leader);
        const cards = this.draft ? this.draft.getSeat(index).cards : boosters.flatMap((booster) => [booster.base, ...booster.cards]);
        const bases = [...commonBases(this.setCards), ...cards.filter(({ type }) => type === LimitedCardType.Base)];
        return {
            leaders,
            bases: [...new Map(bases.map((base) => [base.id, base])).values()],
            cards: cards.filter(({ type }) => type !== LimitedCardType.Base),
        };
    }
}
