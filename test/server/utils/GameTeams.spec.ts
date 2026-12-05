import { SwuGameFormat } from '../../../server/game/core/Constants';
import { teamIdsBySeat } from '../../../server/game/core/GameTeams';

// Which team each seat is on, and the seating 2v2 Twin Suns requires (RULES.md "2v2 Twin Suns", T1 and T2)
describe('teamIdsBySeat', function () {
    const seats = ['a1', 'b1', 'a2', 'b2'];
    const teams = [['a1', 'a2'], ['b1', 'b2']];

    it('makes every player a team of one in a game without teams', function () {
        expect(teamIdsBySeat(seats, SwuGameFormat.TwinSuns)).toEqual([0, 1, 2, 3]);
        expect(teamIdsBySeat(['a1', 'b1'], SwuGameFormat.Premier)).toEqual([0, 1]);
    });

    it('gives each seat its team, with teammates sitting across', function () {
        expect(teamIdsBySeat(seats, SwuGameFormat.TwinSuns, teams)).toEqual([0, 1, 0, 1]);
        expect(teamIdsBySeat(['b1', 'a1', 'b2', 'a2'], SwuGameFormat.TwinSuns, teams)).toEqual([1, 0, 1, 0]);
    });

    it('refuses teammates sitting next to each other, the first and last seats included', function () {
        expect(() => teamIdsBySeat(['a1', 'a2', 'b1', 'b2'], SwuGameFormat.TwinSuns, teams)).toThrowError(/must not sit next to each other/);
        expect(() => teamIdsBySeat(['a1', 'b1', 'b2', 'a2'], SwuGameFormat.TwinSuns, teams)).toThrowError(/must not sit next to each other/);
    });

    it('refuses anything but two teams of two, all seated, in Twin Suns', function () {
        expect(() => teamIdsBySeat(seats, SwuGameFormat.Premier, teams)).toThrowError(/only played in Twin Suns/);
        expect(() => teamIdsBySeat(seats, SwuGameFormat.TwinSuns, [['a1', 'a2', 'b1'], ['b2']])).toThrowError(/2 teams of 2/);
        expect(() => teamIdsBySeat(['a1', 'b1', 'a2'], SwuGameFormat.TwinSuns, teams)).toThrowError(/needs 4 players/);
        expect(() => teamIdsBySeat(['a1', 'b1', 'a2', 'c1'], SwuGameFormat.TwinSuns, teams)).toThrowError(/on no team/);
    });
});
