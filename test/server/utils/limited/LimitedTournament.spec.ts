import { Randomness } from '../../../../server/game/core/Randomness';
import type { ITournamentMatch } from '../../../../server/limited/LimitedTournament';
import { LimitedTournament, MatchUps, swissRounds } from '../../../../server/limited/LimitedTournament';

/** Swiss rounds and brackets at a Sealed or Draft table (`server/limited/LimitedTournament.ts`) */
describe('A Sealed or Draft tournament', function () {
    const everyone = () => true;
    const create = (style: MatchUps.Swiss | MatchUps.Bracket, players: number, isPerson: (player: number) => boolean = everyone, seed = 'seed') =>
        new LimitedTournament(style, players, isPerson, new Randomness(seed));
    const latestRound = ({ rounds }: LimitedTournament) => rounds[rounds.length - 1];
    const seeds = Array.from({ length: 20 }, (_, index) => `seed ${index}`);
    let games = 0;

    /** Plays the match, which the first or second player wins, or with two winners is a draw */
    function play(tournament: LimitedTournament, { players }: ITournamentMatch, ...winners: number[]): string {
        const gameId = `game ${games++}`;
        tournament.startGame(gameId, players);
        tournament.endGame(gameId, winners);
        return gameId;
    }

    /** Plays whatever is open in the latest round: the player with the lower number wins */
    function playRound(tournament: LimitedTournament): void {
        for (const match of latestRound(tournament).filter(({ isDecided }) => !isDecided)) {
            play(tournament, match, match.players[0] < match.players[1] ? 0 : 1);
        }
    }

    function playAll(tournament: LimitedTournament): void {
        for (let round = 0; round < 10 && !tournament.isOver; round++) {
            playRound(tournament);
        }
        expect(tournament.isOver).toBeTrue();
    }

    const pairsOf = ({ rounds }: LimitedTournament) => rounds.flat().map(({ players }) => [...players].sort().join('-'));

    for (const players of [2, 3, 4, 5, 6, 7, 8]) {
        it(`in Swiss rounds gives each of ${players} a match in all three${players > 2 ? ', and nobody the same one twice' : ''}`, function () {
            for (const seed of seeds) {
                const tournament = create(MatchUps.Swiss, players, everyone, seed);
                playAll(tournament);
                expect(tournament.rounds.length).toBe(swissRounds);
                for (const round of tournament.rounds) {
                    expect(round.flatMap((match) => match.players).filter((player) => player != null)
                        .sort()).toEqual(Array.from({ length: players }, (_, player) => player));
                }
                if (players > 2) {
                    expect(new Set(pairsOf(tournament)).size).toBe(pairsOf(tournament).length);
                }
            }
        });

        it(`in a bracket leaves one of ${players}, who has won every match`, function () {
            for (const seed of seeds) {
                const tournament = create(MatchUps.Bracket, players, everyone, seed);
                playAll(tournament);
                expect(tournament.rounds.length).toBe(Math.ceil(Math.log2(players)));
                expect(tournament.champions).toEqual([0]);
                // everyone but the champion is out after one loss
                expect(tournament.standings.map(({ losses }) => losses).sort()).toEqual([0, ...Array(players - 1).fill(1)]);
            }
        });
    }

    it('in Swiss rounds pairs winners with winners, and ranks players by points, then by whom they met', function () {
        const tournament = create(MatchUps.Swiss, 8);
        playRound(tournament);
        const winners = tournament.rounds[0].map(({ winner }) => winner);
        for (const { players } of tournament.rounds[1]) {
            expect(winners.includes(players[0])).toBe(winners.includes(players[1]));
        }
        expect(tournament.champions).toEqual([]);
        playRound(tournament);
        playRound(tournament);
        expect(tournament.champions).toEqual([0]);

        const { standings } = tournament;
        expect(standings.map(({ points }) => points)).toEqual([9, 6, 6, 6, 3, 3, 3, 0]);
        for (const [index, standing] of standings.entries()) {
            const above = standings[index - 1];
            if (above?.points === standing.points) {
                expect(above.opponentPoints).toBeGreaterThanOrEqual(standing.opponentPoints);
                expect(above.place === standing.place).toBe(above.opponentPoints === standing.opponentPoints);
            }
        }
    });

    it('counts a draw as a point in Swiss rounds, and has it played again in a bracket', function () {
        const swiss = create(MatchUps.Swiss, 2);
        play(swiss, swiss.rounds[0][0], 0, 1);
        expect(swiss.standings.map(({ points, draws }) => [points, draws])).toEqual([[1, 1], [1, 1]]);
        expect(swiss.rounds.length).toBe(2);

        const bracket = create(MatchUps.Bracket, 2);
        play(bracket, bracket.rounds[0][0], 0, 1);
        expect(bracket.isOver).toBeFalse();
        play(bracket, bracket.rounds[0][0], 1);
        expect(bracket.champions).toEqual([bracket.rounds[0][0].players[1]]);
    });

    it('shares first place between players who are level on everything', function () {
        const tournament = create(MatchUps.Swiss, 2);
        for (let round = 0; round < swissRounds; round++) {
            play(tournament, tournament.rounds[round][0], 0, 1);
        }
        expect(tournament.champions.sort()).toEqual([0, 1]);
    });

    it('gives byes to bots, and has people meet as late as they can', function () {
        const people = [0, 1];
        const isPerson = (player: number) => people.includes(player);
        for (const seed of seeds) {
            for (const players of [3, 5, 6, 7, 8]) {
                const [first] = create(MatchUps.Bracket, players, isPerson, seed).rounds;
                expect(first.filter((match) => match.players[1] == null).every((match) => !isPerson(match.players[0]))).toBeTrue();
                // with fewer, there are only people left to play the first round once the bots have their byes
                if (players > 5) {
                    expect(first.some((match) => match.players.every(isPerson))).toBeFalse();
                }
            }
            const bracket = create(MatchUps.Bracket, 8, isPerson, seed);
            playAll(bracket);
            expect([...bracket.rounds[2][0].players].sort()).toEqual(people);

            const swiss = create(MatchUps.Swiss, 5, isPerson, seed);
            playAll(swiss);
            const byes = swiss.rounds.flat().filter((match) => match.players[1] == null)
                .map((match) => match.players[0]);
            expect(byes.some(isPerson)).toBeFalse();
            expect(new Set(byes).size).toBe(3);
        }
    });

    it('counts a bye once its round is over, not before the others have played', function () {
        const tournament = create(MatchUps.Swiss, 3);
        const [match] = latestRound(tournament).filter(({ isDecided }) => !isDecided);
        const pointsOf = () => new Map(tournament.standings.map(({ player, points }) => [player, points]));
        const resting = [0, 1, 2].find((player) => !match.players.includes(player));
        expect(tournament.standings.map(({ place }) => place)).toEqual([1, 1, 1]);

        // the next round has begun, and its bye waits in turn
        play(tournament, match, 0);
        expect(tournament.rounds.length).toBe(2);
        expect(pointsOf()).toEqual(new Map([[match.players[0], 3], [resting, 3], [match.players[1], 0]]));
    });

    it('decides matches between bots once the people have played theirs, up to the end if they are all out', function () {
        const tournament = create(MatchUps.Bracket, 8, (player) => player === 0);
        expect(tournament.rounds[0].filter(({ isDecided }) => isDecided)).toEqual([]);
        const match = tournament.rounds[0].find(({ players }) => players.includes(0));
        play(tournament, match, match.players[0] === 0 ? 1 : 0);
        expect(tournament.isOver).toBeTrue();
        expect(tournament.rounds.length).toBe(3);
        expect(tournament.champions).not.toEqual([0]);
    });

    it('counts only the first game of a match, and only one started for it', function () {
        const tournament = create(MatchUps.Swiss, 4);
        const [first, second] = tournament.rounds[0];

        // two who are not paired play for fun
        tournament.startGame('friendly', [first.players[0], second.players[0]]);
        tournament.endGame('friendly', [0]);
        expect(tournament.standings.every(({ points }) => points === 0)).toBeTrue();

        play(tournament, first, 0);
        play(tournament, first, 1);
        expect(first.winner).toBe(first.players[0]);

        // a game that started before its players were paired does not count for the match they have now
        const waiting = create(MatchUps.Swiss, 4);
        const [one, other] = waiting.rounds[0];
        waiting.startGame('early', [one.players[0], other.players[0]]);
        play(waiting, one, 0);
        play(waiting, other, 0);
        expect(waiting.rounds[1].some(({ players }) => players.includes(one.players[0]) && players.includes(other.players[0]))).toBeTrue();
        waiting.endGame('early', [0]);
        expect(waiting.rounds[1].every(({ isDecided }) => !isDecided)).toBeTrue();
    });

    it('takes back a result when the end of its game is undone, until a match of the next round has begun', function () {
        const tournament = create(MatchUps.Bracket, 4);
        const [first, second] = tournament.rounds[0];
        play(tournament, first, 0);
        const gameId = play(tournament, second, 0);
        expect(tournament.rounds.length).toBe(2);

        tournament.endGame(gameId, null);
        expect(tournament.rounds.length).toBe(1);
        expect(second.isDecided).toBeFalse();
        expect(tournament.openMatchOf(second.players[0])).toBe(second);
        tournament.endGame(gameId, [1]);
        expect(tournament.rounds[1][0].players).toEqual([first.players[0], second.players[1]]);

        const [final] = tournament.rounds[1];
        tournament.startGame('final', final.players);
        tournament.endGame(gameId, null);
        expect(second.winner).toBe(second.players[1]);
        tournament.endGame('final', [0]);
        expect(tournament.champions).toEqual([first.players[0]]);
    });

    it('can decide a match without a game, for whoever is there', function () {
        const tournament = create(MatchUps.Bracket, 4);
        const [first, second] = tournament.rounds[0];
        tournament.callMatch(first.players[0], (player) => player === first.players[0]);
        expect(first.winner).toBe(first.players[1]);

        // nobody is: a coin decides
        tournament.callMatch(second.players[0], everyone);
        expect(second.players).toContain(second.winner);
        expect(tournament.rounds[1][0].players).toEqual([first.winner, second.winner]);
    });

    it('goes on when the last person in a round leaves their seat to a bot', function () {
        const people = new Set([0, 1, 2, 3]);
        const tournament = create(MatchUps.Swiss, 4, (player) => people.has(player));
        const [first, second] = tournament.rounds[0];
        play(tournament, first, 0);
        second.players.forEach((player) => people.delete(player));
        tournament.advance();
        expect(second.isDecided).toBeTrue();
        expect(tournament.rounds.length).toBe(2);
    });

    it('lets someone take a seat only before anything has come of its first match', function () {
        const tournament = create(MatchUps.Swiss, 4, (player) => player < 2);
        const [first] = tournament.rounds[0];
        expect([0, 1, 2, 3].every((player) => tournament.canBeTakenOver(player))).toBeTrue();
        tournament.startGame('first', first.players);
        expect(first.players.map((player) => tournament.canBeTakenOver(player))).toEqual([false, false]);
        playAll(tournament);
        expect([0, 1, 2, 3].some((player) => tournament.canBeTakenOver(player))).toBeFalse();
    });
});
