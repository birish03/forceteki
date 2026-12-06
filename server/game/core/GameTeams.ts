import { SwuGameFormat } from './Constants';
import { Contract } from './utils/Contract';

/**
 * 2v2 Twin Suns (the fork's house format, RULES.md "2v2 Twin Suns", T1 and T2): four players with Twin Suns decks in two
 * teams of two. Teammates sit across from each other, so the seat order alternates teams and turns go A, B, A, B.
 */
export const TeamCount = 2;
export const PlayersPerTeam = 2;

/**
 * Each seat's team id, in seat order, for a game's players and teams. With no teams every player is a team of one, the
 * team id being their seat. With teams, the game must be Twin Suns with every player on exactly one of two teams of two,
 * and seated so that no two neighbours (the last seat neighbouring the first) are teammates.
 * @param seatedPlayerIds the players' ids in seat order (the order the game is given them in)
 * @param teams each team's player ids, or undefined for a game without teams
 */
export function teamIdsBySeat(seatedPlayerIds: readonly string[], format: SwuGameFormat, teams?: readonly (readonly string[])[]): number[] {
    if (!teams) {
        return seatedPlayerIds.map((_, seat) => seat);
    }

    Contract.assertTrue(format === SwuGameFormat.TwinSuns, `Teams are only played in Twin Suns, not ${format}`);
    Contract.assertTrue(
        teams.length === TeamCount && teams.every((team) => team.length === PlayersPerTeam),
        `2v2 Twin Suns needs ${TeamCount} teams of ${PlayersPerTeam} players, received ${JSON.stringify(teams)}`
    );
    Contract.assertTrue(
        seatedPlayerIds.length === TeamCount * PlayersPerTeam,
        `2v2 Twin Suns needs ${TeamCount * PlayersPerTeam} players, received ${seatedPlayerIds.length}`
    );

    const teamIds = seatedPlayerIds.map((playerId) => {
        const teamId = teams.findIndex((team) => team.includes(playerId));
        Contract.assertTrue(teamId >= 0, `Player ${playerId} is on no team`);
        return teamId;
    });
    Contract.assertTrue(
        teams.flat().every((playerId) => seatedPlayerIds.includes(playerId)),
        `Every player on a team must be seated in the game: ${JSON.stringify(teams)}`
    );

    // teammates sit across from each other, so neighbours are always on different teams and turns alternate teams
    teamIds.forEach((teamId, seat) => {
        const nextSeat = (seat + 1) % teamIds.length;
        Contract.assertTrue(
            teamId !== teamIds[nextSeat],
            `Teammates ${seatedPlayerIds[seat]} and ${seatedPlayerIds[nextSeat]} must not sit next to each other`
        );
    });

    return teamIds;
}
