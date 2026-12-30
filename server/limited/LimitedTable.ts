import { createHash } from 'crypto';
import { v4 as uuid } from 'uuid';
import { nextBotName } from '../game/bots/LobbyBots';
import type { IRandomness } from '../game/core/Randomness';
import { EnumHelpers } from '../game/core/utils/EnumHelpers';
import { Helpers } from '../game/core/utils/Helpers';
import type { CardArtCatalogue, ICardArt } from '../utils/cardArt/CardArtCatalogue';
import { CardArtChoice } from '../utils/cardArt/CardArtCatalogue';
import type { CopyArts } from '../utils/deck/Deck';
import type { ISwuDbFormatDecklist } from '../utils/deck/DeckInterfaces';
import type { SwuSetId } from '../utils/deck/SwuSetData';
import type { User } from '../utils/user/User';
import type { IBooster } from './Boosters';
import { commonBases, openBooster, openCard } from './Boosters';
import type { ILimitedCard, IOpenedCard, PulledFamily } from './LimitedCards';
import { LimitedCardType, limitedSets } from './LimitedCards';
import type { ILimitedPool } from './LimitedDeckBuilder';
import { buildLimitedDeck, toDecklist } from './LimitedDeckBuilder';
import { boostersPerDrafter, DraftStage, LimitedDraft } from './LimitedDraft';
import type { ITournamentMatch } from './LimitedTournament';
import { LimitedTournament, MatchUps } from './LimitedTournament';

export enum LimitedKind {
    Sealed = 'sealed',
    Draft = 'draft',
}

/** Boosters each player opens in Sealed */
export const boostersPerSealedPool = 6;

/** The most players at a table, and the fewest */
export const mostPlayers = 8;
const fewestPlayers = 2;

/** How long after their client last asked for the table a person counts as away */
export const awayAfterMs = 20 * 1000;

/** How long until their match can be decided without them: longer, as a phone or a tab in the background may be slow to ask */
export const goneAfterMs = 3 * 60 * 1000;

/** What the host chooses for the table */
export interface ILimitedOptions {

    /** How many seats it has, with bots or without */
    players: number;

    /** Whether bots take the seats that are empty when the event starts */
    bots: boolean;
    matches: MatchUps;
}

const defaultOptions: ILimitedOptions = { players: mostPlayers, bots: true, matches: MatchUps.Free };

export function isLimitedOptions(options: unknown): options is ILimitedOptions {
    const { players, bots, matches } = (options ?? {}) as Partial<ILimitedOptions>;
    return Number.isInteger(players) && players >= fewestPlayers && players <= mostPlayers &&
      typeof bots === 'boolean' && EnumHelpers.isEnumValue(matches, MatchUps);
}

/** Something a person asked for that cannot be done, with a message for them and the HTTP status that goes with it */
export class LimitedRefusal extends Error {
    public constructor(message: string, public readonly status = 400) {
        super(message);
    }
}

export interface ILimitedPerson {
    id: string;
    name: string;

    /** Which art they have chosen for their cards; undefined if they never have */
    cardArt?: CardArtChoice;
}

/** A card as the client is sent it */
export interface IShownCard extends ILimitedCard {

    /** The art it shows, unless that is the standard one */
    art?: ICardArt;

    /** The special printing it was opened in */
    pull?: PulledFamily;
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

/** A deck ready for a lobby */
export interface ILimitedDecklist {
    decklist: ISwuDbFormatDecklist;
    copyArts: CopyArts;
}

/** A person with the deck they play */
export interface ILimitedPlayer extends ILimitedDecklist {
    user: User;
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
    options: ILimitedOptions;
    name: string;
    wins: number;
    losses: number;

    /** Whether a bot picks for this player in the draft */
    letsBotPick: boolean;

    /** The game this player has not finished, or has yet to come to */
    game: ILimitedGameState | null;

    /** The player's boosters as they open them, in Sealed */
    boosters?: IBooster<IShownCard>[];
    draft?: ILimitedDraftState;

    /** What the player has to build with: all of it in Sealed, what they have picked so far in a draft */
    pool: ILimitedPool<IShownCard>;

    /** Whether the player may build a deck and play: always in Sealed, and once the draft is done */
    canBuild: boolean;
    opponents: ILimitedOpponentState[];

    /** The Swiss rounds or the bracket, once there are decks to play it with */
    tournament?: ITournamentState;
}

/** A tournament as one of its players is sent it: players are their seats, counted from this player's own, 0 */
export interface ITournamentState {
    rounds: ITournamentMatchState[][];

    /** How many rounds there will be */
    roundCount: number;

    /** Best first */
    standings: { seat: number; place: number; points: number; wins: number; losses: number; draws: number }[];

    /** Who has won: nobody until it is over, and more than one for a shared first place */
    champions: number[];
}

export interface ITournamentMatchState {

    /** The second is null for a bye */
    seats: [number, number | null];
    isDecided: boolean;

    /** Null until it is decided, and for a draw */
    winner: number | null;
    isPlaying: boolean;

    /** Whether this player may have it decided without a game, as someone in it has been gone for long */
    canCall: boolean;
}

export interface ILimitedDraftState {
    stage: DraftStage;
    round: number;
    pickNumber: number;
    picksThisRound: number;
    passesLeft: boolean;

    /** What the player picks from now: nothing while others have yet to pick */
    pack: IShownCard[];
}

export interface ILimitedOpponentState {

    /** 1 is on the player's left: they pass to them first */
    seat: number;
    name: string;
    isBot: boolean;
    isHost: boolean;

    /** The leaders they drafted, which everyone sees */
    leaders: IShownCard[];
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
    person: { lastSeen: number; letsBotPick: boolean; cardArt?: CardArtChoice } | null;

    /** What they opened, once the event has started */
    boosters: IBooster[];

    /** What a bot has built, once somebody plays it */
    botDeck: ILimitedDeckChoice | null;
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

/** What a table is opened with */
export interface ILimitedTableSetup {
    kind: LimitedKind;
    set: SwuSetId;
    setCards: readonly ILimitedCard[];
    arts: CardArtCatalogue;
    randomness: IRandomness;
    now: () => number;
    games: ILimitedGames;
}

/**
 * One Sealed event or draft: people sit down until the host starts it, bots take the seats that are left if the host wants
 * them, and everyone opens packs (or drafts them), builds a deck, and plays anyone at the table as often as they like,
 * changing their deck in between. If the host wants a tournament, the first game two play when they are matched up counts
 * for it. Whoever leaves is replaced by a bot, so nobody else has to stop.
 *
 * To each person their own seat is 0 and the others count from their left, so no client is sent another's user id: an
 * anonymous player is known by nothing else.
 */
export class LimitedTable {
    public readonly id = uuid();
    private seats: ISeat[];
    private isStarted = false;
    private hostId: string;
    private options = defaultOptions;
    private draft: LimitedDraft | null = null;
    private tournament: LimitedTournament | null = null;

    /** The bases anyone may use */
    private readonly freeBases: readonly IOpenedCard[];

    /** At most one from each person */
    private challenges: IChallenge[] = [];
    private results: IGameResult[] = [];

    public constructor(private readonly setup: ILimitedTableSetup, host: ILimitedPerson) {
        this.hostId = host.id;
        this.seats = [this.seatFor(host)];
        this.freeBases = commonBases(setup.setCards).map((base) => openCard(base, setup.arts, setup.randomness));
    }

    public get peopleIds(): string[] {
        return this.seats.filter(({ person }) => person).map(({ id }) => id);
    }

    /** Notes that the person's client has just asked for the table */
    public see(userId: string): void {
        this.seats[this.seatOf(userId)].person.lastSeen = this.setup.now();
    }

    /** Notes which art the person has their cards in, which they can change at any time */
    public setCardArt(userId: string, cardArt: CardArtChoice | undefined): void {
        this.seats[this.seatOf(userId)].person.cardArt = cardArt;
    }

    /** The host changes the table, until the event starts */
    public setOptions(userId: string, options: ILimitedOptions): void {
        this.requireHost(userId, 'change the table');
        if (this.isStarted) {
            throw new LimitedRefusal('The packs are open already.');
        }
        if (options.players < this.seats.length) {
            throw new LimitedRefusal(`There are ${this.seats.length} of you at the table.`);
        }
        const { players, bots, matches } = options;
        this.options = { players, bots, matches };
    }

    /**
     * Seats one more person. Until the event starts, any free seat will do. A Sealed event can also be joined later, as
     * nobody waits for anyone there: in a bot's place (one that has not been played, if there is one), or a seat nobody
     * took. In a tournament that has to be before anything has come of the bot's first match.
     */
    public join(person: ILimitedPerson): void {
        if (this.seats.some(({ name }) => name.toLowerCase() === person.name.toLowerCase())) {
            throw new LimitedRefusal(`Someone at this table is already called ${person.name}. Pick another nickname.`);
        }
        if (!this.isStarted) {
            if (this.seats.length >= this.options.players) {
                throw new LimitedRefusal('This table is full.');
            }
            this.seats.push(this.seatFor(person));
            return;
        }
        if (this.setup.kind === LimitedKind.Draft) {
            throw new LimitedRefusal('That draft has started already. Ask them to open a new table.');
        }
        const bots = this.seats.filter((seat, index) => !seat.person && (this.tournament?.canBeTakenOver(index) ?? true));
        const free = bots.find(({ id }) => !this.results.some(({ players }) => players.includes(id))) ?? bots[0];
        const seat = { ...this.seatFor(person), boosters: this.openBoosters() };
        if (free) {
            this.seats[this.seats.indexOf(free)] = seat;
        } else if (!this.tournament && this.seats.length < this.options.players) {
            this.seats.push(seat);
        } else {
            throw new LimitedRefusal(this.tournament ? 'Their matches have started already. Ask them to open a new table.' : 'This table is full.');
        }
    }

    /** The person gets up: a bot goes on with their cards, or, before the start, their seat is free again */
    public leave(userId: string): void {
        const index = this.seatOf(userId);
        this.challenges = this.challenges.filter(({ from, to }) => from !== userId && to !== userId);
        if (this.isStarted) {
            this.seats[index] = { ...this.seats[index], id: uuid(), name: this.newBotName(), person: null };
            this.draft?.setPerson(index, false);
            this.tournament?.advance();
        } else {
            this.seats.splice(index, 1);
        }
        if (this.hostId === userId) {
            this.hostId = this.peopleIds[0];
        }
    }

    /** Fills the seats that are left with bots, if the host wants them, seats everyone at random, and opens the packs */
    public start(userId: string): void {
        if (this.isStarted) {
            return;
        }
        this.requireHost(userId, 'start');
        const { players, bots, matches } = this.options;
        while (bots && this.seats.length < players) {
            this.seats.push({ id: uuid(), name: this.newBotName(), person: null, boosters: [], botDeck: null });
        }
        if (this.seats.length < fewestPlayers) {
            throw new LimitedRefusal('You are the only one here. Wait for a friend, or let bots fill the empty seats.');
        }
        this.seats = Helpers.shuffle(this.seats, this.setup.randomness);
        this.seats.forEach((seat) => {
            seat.boosters = this.openBoosters();
        });
        this.isStarted = true;
        if (this.setup.kind === LimitedKind.Draft) {
            const people = this.seats.flatMap(({ person }, index) => (person ? [index] : []));
            this.draft = new LimitedDraft(this.seats.map(({ boosters }) => boosters), people, this.setup.randomness);
        }
        if (matches !== MatchUps.Free) {
            this.tournament = new LimitedTournament(matches, this.seats.length, (index) => this.seats[index].person != null, this.setup.randomness);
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
        return this.buildDeck(this.seatOf(userId));
    }

    /**
     * The player's deck as a decklist, with what is left of their pool as its sideboard. It has to be made from their
     * pool: whether it is big enough is for the deck validator.
     */
    public buildDecklist(userId: string, choice: ILimitedDeckChoice): ILimitedDecklist {
        this.requireBuilding();
        return this.decklistFor(this.seatOf(userId), choice, `${this.setName} ${this.setup.kind === LimitedKind.Sealed ? 'Sealed' : 'Draft'}`, 'Limited');
    }

    private decklistFor(index: number, choice: ILimitedDeckChoice, name: string, author: string): ILimitedDecklist {
        const notTheirs = () => new LimitedRefusal('That deck is not made from the cards you opened');
        const pool = this.poolOf(index);
        const leader = pool.leaders.find(({ id }) => id === choice.leader);
        const base = pool.bases.find(({ id }) => id === choice.base);
        if (!leader || !base) {
            throw notTheirs();
        }

        const left = [...pool.cards];
        const cards: IOpenedCard[] = [];
        for (const id of choice.cards) {
            const place = left.findIndex((card) => card.id === id);
            if (place < 0) {
                throw notTheirs();
            }
            cards.push(...left.splice(place, 1));
        }

        const copyArts = new Map<string, (ICardArt | null)[]>();
        // the deck's copies of a card come before those it leaves out
        for (const card of [leader, base, ...cards, ...left]) {
            copyArts.set(card.cardId, [...copyArts.get(card.cardId) ?? [], this.artOf(card, this.seats[index].person?.cardArt)]);
        }
        const { deck: sideboard } = toDecklist({ leader, base, cards: left }, '', '');
        return { decklist: { ...toDecklist({ leader, base, cards }, name, author), sideboard }, copyArts };
    }

    /** The bot in the seat given, with the deck it built, to play */
    public getBot(userId: string, seat: number): ILimitedDecklist & { id: string; name: string } {
        this.requireBuilding();
        const index = this.resolveSeat(userId, seat);
        const bot = this.seats[index];
        if (bot.person) {
            throw new LimitedRefusal(`${bot.name} is no bot: ask them for a game.`);
        }
        bot.botDeck ??= this.buildDeck(index);
        return { id: bot.id, name: bot.name, ...this.decklistFor(index, bot.botDeck, `${bot.name}'s deck`, 'Karabast bot') };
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

    /** Notes that a game between two at the table has started, in case it is their match in the tournament */
    public startGame(gameId: string, players: readonly string[]): void {
        this.tournament?.startGame(gameId, players.map((player) => this.seats.findIndex(({ id }) => id === player)));
    }

    /**
     * Notes who won a game between two at the table (both for a draw), or, with null, that its end was undone.
     * @param players in the same order as when it started
     */
    public recordResult(gameId: string, players: readonly string[], winners: readonly string[] | null): void {
        this.results = this.results.filter((result) => result.gameId !== gameId);
        if (winners) {
            this.results.push({ gameId, players, winners });
        }
        this.tournament?.endGame(gameId, winners && winners.map((winner) => players.indexOf(winner)));
    }

    /** Has the match of the player in the seat given decided without a game, as someone in it has been gone for long */
    public callMatch(userId: string, seat: number): void {
        const index = this.resolveSeat(userId, seat);
        const match = this.tournament?.openMatchOf(index);
        if (!match) {
            throw new LimitedRefusal('That match is over.');
        }
        if (!this.canCall(this.seatOf(userId), match)) {
            throw new LimitedRefusal('That match can still be played.');
        }
        this.tournament.callMatch(index, (player) => this.isGone(this.seats[player]));
    }

    public stateFor(userId: string): ILimitedEventState {
        const index = this.seatOf(userId);
        const { name, person, boosters } = this.seats[index];
        const { draft } = this;
        const { games, kind, set } = this.setup;
        const show = (card: IOpenedCard) => this.show(card, person.cardArt);
        const pool = this.isStarted ? this.poolOf(index) : { leaders: [], bases: [], cards: [] };
        const mine = this.results.filter(({ players }) => players.includes(userId));
        const isWin = ({ winners }: IGameResult) => winners.length === 1 && winners[0] === userId;
        const isLoss = ({ winners }: IGameResult) => !winners.includes(userId);

        const state: Omit<ILimitedEventState, 'version'> = {
            id: this.id,
            kind,
            set: set.toUpperCase(),
            setName: this.setName,
            isStarted: this.isStarted,
            isHost: this.actingHostId === userId,
            options: this.options,
            name,
            wins: mine.filter(isWin).length,
            losses: mine.filter(isLoss).length,
            letsBotPick: person.letsBotPick,
            game: games.gameOf(userId),
            ...(this.isStarted && !draft ? {
                boosters: boosters.map(({ leader, base, cards, foilIndex }) => ({ leader: show(leader), base: show(base), cards: cards.map(show), foilIndex }))
            } : {}),
            ...(draft ? {
                draft: {
                    stage: draft.stage,
                    round: draft.round,
                    pickNumber: draft.pickNumber,
                    picksThisRound: draft.picksThisRound,
                    passesLeft: draft.passesLeft,
                    pack: draft.packFor(index).map(show),
                }
            } : {}),
            pool: { leaders: pool.leaders.map(show), bases: pool.bases.map(show), cards: pool.cards.map(show) },
            canBuild: this.canBuild,
            ...(this.tournament && this.canBuild ? { tournament: this.tournamentFor(index) } : {}),
            opponents: Array.from({ length: this.seats.length - 1 }, (_, place) => {
                const seat = place + 1;
                const other = this.seats[(index + seat) % this.seats.length];
                const between = mine.filter(({ players }) => players.includes(other.id));
                return {
                    seat,
                    name: other.name,
                    isBot: !other.person,
                    isHost: other.id === this.actingHostId,
                    leaders: draft ? draft.getSeat((index + seat) % this.seats.length).leaders.map((card) => this.show(card, other.person?.cardArt)) : [],
                    presence: this.presenceOf(other),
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

    private tournamentFor(index: number): ITournamentState {
        const { tournament } = this;
        const seatOf = (player: number) => (player - index + this.seats.length) % this.seats.length;
        return {
            rounds: tournament.rounds.map((matches) => matches.map((match): ITournamentMatchState => {
                const { players: [first, second], isDecided, winner, hasBegun } = match;
                return {
                    seats: [seatOf(first), second == null ? null : seatOf(second)],
                    isDecided,
                    winner: winner == null ? null : seatOf(winner),
                    isPlaying: !isDecided && hasBegun && match.players.some((player) => this.isPlaying(this.seats[player])),
                    canCall: this.canCall(index, match),
                };
            })),
            roundCount: tournament.roundCount,
            standings: tournament.standings.map(({ player, place, points, wins, losses, draws }) => ({ seat: seatOf(player), place, points, wins, losses, draws })),
            champions: tournament.champions.map(seatOf),
        };
    }

    /**
     * Whether the player at `index` may have the match decided without a game: someone in it is gone, and nobody else in
     * it is here to wait for them, unless that is the player.
     */
    private canCall(index: number, { players, isDecided }: ITournamentMatch): boolean {
        const people = players.filter((player) => this.seats[player]?.person);
        return !isDecided && people.some((player) => this.isGone(this.seats[player])) &&
          people.every((player) => player === index || this.isGone(this.seats[player]));
    }

    /** The card as its owner sees it: in the art they chose, or else as it was opened */
    private show(card: IOpenedCard, cardArt: CardArtChoice | undefined): IShownCard {
        const { pull, roll, ...shown } = card;
        const art = this.artOf(card, cardArt);
        return { ...shown, ...(art ? { art } : {}), ...(art && art === pull?.art ? { pull: pull.family } : {}) };
    }

    private artOf({ cardId, pull, roll }: IOpenedCard, cardArt: CardArtChoice | undefined): ICardArt | null {
        return cardArt === CardArtChoice.BestAvailable || cardArt === CardArtChoice.Random
            ? this.setup.arts.pickArt(cardId, cardArt, () => roll) ?? null
            : pull?.art ?? null;
    }

    private get setName(): string {
        return limitedSets.find(({ id }) => id === this.setup.set).name;
    }

    private get canBuild(): boolean {
        return this.isStarted && (!this.draft || this.draft.stage === DraftStage.Done);
    }

    /** Who may start: the person who opened the table, or while they are away, the first who is here */
    private get actingHostId(): string {
        const host = this.seats.find(({ id }) => id === this.hostId);
        return host && !this.isAway(host) ? host.id : this.seats.find((seat) => seat.person && !this.isAway(seat))?.id ?? this.hostId;
    }

    private requireHost(userId: string, what: string): void {
        if (this.actingHostId !== userId) {
            throw new LimitedRefusal(`Only ${this.seats.find(({ id }) => id === this.actingHostId).name} can ${what}.`);
        }
    }

    private requireBuilding(): void {
        if (!this.canBuild) {
            throw new LimitedRefusal('The packs are not all open yet.');
        }
    }

    private seatFor({ id, name, cardArt }: ILimitedPerson): ISeat {
        return { id, name, person: { lastSeen: this.setup.now(), letsBotPick: false, cardArt }, boosters: [], botDeck: null };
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

    private isAway({ person }: ISeat, forMs = awayAfterMs): boolean {
        return person != null && this.setup.now() - person.lastSeen > forMs;
    }

    /** Whether the seat's person is in a game, when their client does not ask for the table */
    private isPlaying(seat: ISeat): boolean {
        return seat?.person != null && this.setup.games.gameOf(seat.id) != null;
    }

    private isGone(seat: ISeat): boolean {
        return this.isAway(seat, goneAfterMs) && !this.isPlaying(seat);
    }

    private presenceOf(seat: ISeat): LimitedPresence {
        if (this.isPlaying(seat)) {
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
        const { kind, set, setCards, randomness, arts } = this.setup;
        const count = kind === LimitedKind.Sealed ? boostersPerSealedPool : boostersPerDrafter;
        return Array.from({ length: count }, () => openBooster(set, setCards, randomness, arts));
    }

    /** The deck a bot would build from what the seat has */
    private buildDeck(index: number): ILimitedDeckChoice {
        const { leader, base, cards } = buildLimitedDeck(this.poolOf(index), this.setup.randomness);
        return { leader: leader.id, base: base.id, cards: cards.map(({ id }) => id) };
    }

    /**
     * What a seat opened or picked, sorted into a pool, whose bases are its own and the set's common ones. The special
     * printings come first: a deck with some of a card's copies takes them in this order.
     */
    private poolOf(index: number): ILimitedPool<IOpenedCard> {
        const { boosters } = this.seats[index];
        const leaders = this.draft ? this.draft.getSeat(index).leaders : boosters.map(({ leader }) => leader);
        const cards = this.draft ? this.draft.getSeat(index).cards : boosters.flatMap((booster) => [booster.base, ...booster.cards]);
        const bases = [...this.freeBases, ...cards.filter(({ type }) => type === LimitedCardType.Base)];
        const specialFirst = (opened: readonly IOpenedCard[]) => [...opened].sort((a, b) => Number(b.pull != null) - Number(a.pull != null));
        return {
            leaders: specialFirst(leaders),
            bases: [...new Map(bases.map((base) => [base.id, base])).values()],
            cards: specialFirst(cards.filter(({ type }) => type !== LimitedCardType.Base)),
        };
    }
}
