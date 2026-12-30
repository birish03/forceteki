import type { IRandomness } from '../game/core/Randomness';
import { Contract } from '../game/core/utils/Contract';
import { Helpers } from '../game/core/utils/Helpers';

/** How the players at a table are matched up */
export enum MatchUps {

    /** Anyone plays anyone, as often as they like */
    Free = 'free',

    /** Three rounds, in which nobody is out: each pairs players who are doing equally well and have not met */
    Swiss = 'swiss',

    /** Single elimination: the winner of each match goes on to the next round */
    Bracket = 'bracket',
}

/** Rounds of a Swiss tournament. That is enough for one winner among eight, and with three or four everyone meets */
export const swissRounds = 3;

const winPoints = 3;
const drawPoints = 1;

/** Players are the numbers of their seats, from 0 */
export interface ITournamentMatch {

    /** The second is null for a bye, which the first wins without a game */
    readonly players: readonly [number, number | null];
    readonly isDecided: boolean;

    /** Null until it is decided, and for a draw */
    readonly winner: number | null;

    /** Whether a game for it has started, or it was called */
    readonly hasBegun: boolean;
}

interface IMatch extends ITournamentMatch {
    isDecided: boolean;
    winner: number | null;
    hasBegun: boolean;

    /** The game that decided it */
    gameId: string | null;
}

interface IGame {
    match: IMatch;

    /** The two players, in the order the game's winners are given by */
    players: readonly number[];
}

export interface IStanding {
    player: number;

    /** 1 for the best: players level on everything share a place */
    place: number;
    points: number;
    wins: number;
    losses: number;
    draws: number;

    /** The points of everyone they have played, which part players with as many points */
    opponentPoints: number;
}

function createMatch(first: number, second: number | null): IMatch {
    const isBye = second == null;
    return { players: [first, second], isDecided: isBye, winner: isBye ? first : null, hasBegun: false, gameId: null };
}

/** Every way to pair up the players given: with an odd number of them, one has a bye */
function *allPairings(players: readonly (number | null)[]): Generator<[number, number | null][]> {
    if (players.length % 2 === 1) {
        yield* allPairings([...players, null]);
        return;
    }
    if (players.length === 0) {
        yield [];
        return;
    }
    const [first, ...others] = players;
    for (const second of others) {
        for (const rest of allPairings(others.filter((player) => player !== second))) {
            yield [[first, second], ...rest];
        }
    }
}

/** The places in a bracket of `size`, by seed from 0, so that the best seeds meet last: 0 plays 7, 3 plays 4, … */
function bracketOrder(size: number): number[] {
    return size === 1 ? [0] : bracketOrder(size / 2).flatMap((seed) => [seed, size - 1 - seed]);
}

/**
 * The matches of a Sealed event or draft played as a tournament: one game each. A game between two players counts as
 * their match if it started while that match was the one they had to play. Matches between bots are not played: once the
 * people have finished a round, a coin decides them, and the next round is paired.
 */
export class LimitedTournament {
    private readonly _rounds: IMatch[][] = [];
    private readonly games = new Map<string, IGame>();

    /** @param isPerson whether a person has that seat now: a person can leave theirs to a bot, or take a bot's */
    public constructor(
        private readonly style: MatchUps.Swiss | MatchUps.Bracket,
        private readonly playerCount: number,
        private readonly isPerson: (player: number) => boolean,
        private readonly randomness: IRandomness
    ) {
        Contract.assertTrue(playerCount >= 2, `A tournament of ${playerCount}`);
        this._rounds.push(style === MatchUps.Swiss ? this.pairSwissRound() : this.pairFirstBracketRound());
    }

    public get rounds(): readonly (readonly ITournamentMatch[])[] {
        return this._rounds;
    }

    public get roundCount(): number {
        return this.style === MatchUps.Swiss ? swissRounds : Math.ceil(Math.log2(this.playerCount));
    }

    public get isOver(): boolean {
        return this._rounds.length === this.roundCount && this.currentRound.every(({ isDecided }) => isDecided);
    }

    /** Everyone, best first */
    public get standings(): IStanding[] {
        // a bye counts once its round is over: whoever has it would be ahead of those who are still playing
        const matches = this._rounds.flatMap((round) => {
            const isRoundOver = round.every(({ isDecided }) => isDecided);
            return round.filter(({ isDecided, players }) => isDecided && (isRoundOver || players[1] != null));
        });
        const records = Array.from({ length: this.playerCount }, (_, player) => {
            const own = matches.filter(({ players }) => players.includes(player));
            const wins = own.filter(({ winner }) => winner === player).length;
            const draws = own.filter(({ winner }) => winner == null).length;
            return { player, wins, draws, losses: own.length - wins - draws, points: winPoints * wins + drawPoints * draws, own };
        });
        const isAhead = (a: { points: number; opponentPoints: number }, b: typeof a) =>
            a.points > b.points || (a.points === b.points && a.opponentPoints > b.opponentPoints);

        const standings = records.map(({ own, ...record }) => ({
            ...record,
            opponentPoints: own.flatMap(({ players }) => players)
                .filter((other) => other != null && other !== record.player)
                .reduce((sum, other) => sum + records[other].points, 0),
        }));
        return standings
            .map((standing) => ({ ...standing, place: 1 + standings.filter((other) => isAhead(other, standing)).length }))
            .sort((a, b) => a.place - b.place);
    }

    /** Who has won: one player, or in a Swiss tournament everyone who shares first place. Nobody until it is over */
    public get champions(): number[] {
        if (!this.isOver) {
            return [];
        }
        return this.style === MatchUps.Bracket
            ? [this.currentRound[0].winner]
            : this.standings.filter(({ place }) => place === 1).map(({ player }) => player);
    }

    /** The match the player has to play now, if there is one */
    public openMatchOf(player: number): ITournamentMatch | null {
        return this.findOpenMatch(player);
    }

    /** Whether someone new can still take this seat: before anything has come of its first match */
    public canBeTakenOver(player: number): boolean {
        const [match] = this._rounds[0].filter(({ players }) => players.includes(player));
        return this._rounds.length === 1 && !match.hasBegun && (!match.isDecided || match.players[1] == null);
    }

    /** Notes that a game between two players has started: it counts if it is the match both have to play */
    public startGame(gameId: string, players: readonly number[]): void {
        const match = this.findOpenMatch(players[0]);
        if (match && players.every((player) => match.players.includes(player))) {
            match.hasBegun = true;
            this.games.set(gameId, { match, players });
        }
    }

    /**
     * Notes how a game ended: `winners` are places in the players it was started with (both for a draw), or null when its
     * end was undone. The match is decided by the first game that ends, and by no other, as the two may play on for fun.
     * That can be undone until somebody has begun a match of a later round. A bracket needs a winner, so after a draw
     * there the match is still to be played.
     */
    public endGame(gameId: string, winners: readonly number[] | null): void {
        const game = this.games.get(gameId);
        if (!game || (game.match.isDecided && game.match.gameId !== gameId)) {
            return;
        }
        const { match, players } = game;
        const isDraw = winners != null && winners.length !== 1;
        const isDecided = winners != null && !(isDraw && this.style === MatchUps.Bracket);
        const winner = isDecided && !isDraw ? players[winners[0]] : null;
        if (match.isDecided === isDecided && match.winner === winner) {
            return;
        }
        const round = this._rounds.findIndex((matches) => matches.includes(match));
        if (this._rounds.slice(round + 1).some((matches) => matches.some(({ hasBegun }) => hasBegun))) {
            return;
        }
        this._rounds.length = round + 1;
        match.isDecided = isDecided;
        match.winner = winner;
        match.gameId = isDecided ? gameId : null;
        this.advance();
    }

    /** Decides the player's match without a game, as someone in it is not there: whoever is wins, or a coin decides */
    public callMatch(player: number, isAbsent: (player: number) => boolean): void {
        const match = this.findOpenMatch(player);
        Contract.assertNotNullLike(match, `Player ${player} has no match to call`);
        const present = match.players.filter((other) => !isAbsent(other));
        match.hasBegun = true;
        this.decide(match, present.length === 1 ? present[0] : this.toss(match));
        this.advance();
    }

    /** Goes on to the next round once no person has a match left in this one: also after a person's seat went to a bot */
    public advance(): void {
        while (!this.isOver) {
            const open = this.currentRound.filter(({ isDecided }) => !isDecided);
            if (open.some(({ players }) => players.some((player) => this.isPerson(player)))) {
                return;
            }
            open.forEach((match) => this.decide(match, this.toss(match)));
            if (!this.isOver) {
                this._rounds.push(this.style === MatchUps.Swiss ? this.pairSwissRound() : this.pairNextBracketRound());
            }
        }
    }

    private get currentRound(): IMatch[] {
        return this._rounds[this._rounds.length - 1];
    }

    private findOpenMatch(player: number): IMatch | null {
        return this.currentRound.find(({ players, isDecided }) => !isDecided && players.includes(player)) ?? null;
    }

    private decide(match: IMatch, winner: number): void {
        match.isDecided = true;
        match.winner = winner;
    }

    private toss({ players }: IMatch): number {
        return Helpers.randomItem([...players], this.randomness);
    }

    /**
     * Pairs the players who are closest on points, without a second match between two if that can be helped. With an odd
     * number of players the lowest has a bye, but nobody twice, and a bot rather than a person, who came to play.
     */
    private pairSwissRound(): IMatch[] {
        const played = this._rounds.flat();
        const points = new Map(this.standings.map((standing) => [standing.player, standing.points]));
        const costOf = ([first, second]: readonly [number, number | null]) => {
            const met = played.filter(({ players }) => players.includes(first) && players.includes(second)).length;
            const distance = second == null
                ? points.get(first) + (this.isPerson(first) ? 200 : 0)
                : (points.get(first) - points.get(second)) ** 2;
            return 1000 * met + distance;
        };

        let best: [number, number | null][] | null = null;
        let bestCost = Infinity;
        const players = Helpers.shuffle(Array.from({ length: this.playerCount }, (_, player) => player), this.randomness);
        for (const pairs of allPairings(players)) {
            const cost = pairs.reduce((sum, pair) => sum + costOf(pair), 0);
            if (cost < bestCost) {
                best = pairs;
                bestCost = cost;
            }
        }
        return best.map(([first, second]) => createMatch(first, second));
    }

    /**
     * The bots are the best seeds. So they have the byes, if the number of players needs any, as people came to play; and
     * people meet each other as late as that allows.
     */
    private pairFirstBracketRound(): IMatch[] {
        const players = Helpers.shuffle(Array.from({ length: this.playerCount }, (_, player) => player), this.randomness);
        const seeds = [...players.filter((player) => !this.isPerson(player)), ...players.filter((player) => this.isPerson(player))];
        const places = bracketOrder(2 ** this.roundCount).map((seed) => seeds[seed] ?? null);
        return this.pairNeighbours(places);
    }

    private pairNextBracketRound(): IMatch[] {
        return this.pairNeighbours(this.currentRound.map(({ winner }) => winner));
    }

    private pairNeighbours(places: readonly (number | null)[]): IMatch[] {
        return Array.from({ length: places.length / 2 }, (_, index) => createMatch(places[2 * index], places[2 * index + 1]));
    }
}
