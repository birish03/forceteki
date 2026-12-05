import { PlayersPerTeam, TeamCount } from '../game/core/GameTeams';

/**
 * 2v2 Twin Suns in a lobby (the fork's house format, `RULES.md` "2v2 Twin Suns", T2): the owner of a private Twin Suns
 * lobby turns on teams and puts each player or bot on Team 1 or Team 2.
 */
export enum LobbyTeam {
    One = 1,
    Two = 2,
}

export const LobbyTeams: readonly LobbyTeam[] = [LobbyTeam.One, LobbyTeam.Two];

/**
 * Each user's team, in lobby order. A user the owner placed keeps their team; anyone else joins the team with fewer
 * players so far, Team 1 on a tie, so the teams fill evenly as players and bots arrive.
 * @param userIds the lobby's users, in the order they joined
 * @param placed the teams the owner chose, by user id (users no longer in the lobby are ignored)
 */
export function teamsByUser(userIds: readonly string[], placed: ReadonlyMap<string, LobbyTeam>): Map<string, LobbyTeam> {
    const teams = new Map<string, LobbyTeam>();
    const counts: Record<LobbyTeam, number> = { [LobbyTeam.One]: 0, [LobbyTeam.Two]: 0 };

    for (const userId of userIds) {
        const team = placed.get(userId);
        if (team != null) {
            teams.set(userId, team);
            counts[team]++;
        }
    }
    for (const userId of userIds) {
        if (!teams.has(userId)) {
            const team = counts[LobbyTeam.One] <= counts[LobbyTeam.Two] ? LobbyTeam.One : LobbyTeam.Two;
            teams.set(userId, team);
            counts[team]++;
        }
    }
    return teams;
}

/** Whether the users make two full teams of two, which a 2v2 game needs to start */
export function teamsAreFull(teams: ReadonlyMap<string, LobbyTeam>): boolean {
    const members = [...teams.values()];
    return teams.size === TeamCount * PlayersPerTeam && LobbyTeams.every((team) => members.filter((member) => member === team).length === PlayersPerTeam);
}

/**
 * The game's teams and its seat order for full teams: each team's user ids in lobby order, and the seats alternating
 * teams (Team 1's first player, Team 2's first, Team 1's second, Team 2's second), so teammates sit across and turns
 * alternate teams (T2).
 */
export function seatTeams(userIds: readonly string[], teams: ReadonlyMap<string, LobbyTeam>): { teams: string[][]; seatOrder: string[] } {
    const members = LobbyTeams.map((team) => userIds.filter((userId) => teams.get(userId) === team));
    const seatOrder = members[0].flatMap((userId, index) => [userId, members[1][index]]);
    return { teams: members, seatOrder };
}
