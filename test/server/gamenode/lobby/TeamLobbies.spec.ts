import { CardPool, GamesToWinMode, SwuGameFormat } from '../../../../server/game/core/Constants';
import { LobbySettingKeys } from '../../../../server/gamenode/SocketCommands';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { ServerTestHarness } from '../../../helpers/server/ServerTestHarness';
import type { TestClient } from '../../../helpers/server/TestClient';

const twinSunsBestOfOne = { format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited, gamesToWinMode: GamesToWinMode.BestOfOne };

/**
 * 2v2 Twin Suns (the fork's house format, RULES.md "2v2 Twin Suns", T2 and T12): the owner of a private Twin Suns lobby
 * turns on teams and puts each player or bot on Team 1 or Team 2. Teammates are seated across from each other, and have
 * a chat only they see.
 */
describe('Team lobbies', function () {
    const twinSunsDeck = (harness: ServerTestHarness) => harness.decklists.validDecklist({ format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited });

    /** A private Twin Suns lobby with a guest, both with a Twin Suns deck */
    async function lobbyWithGuestAsync(harness: ServerTestHarness): Promise<{ owner: TestClient; guest: TestClient }> {
        const owner = await harness.openLobbyAsync({}, { config: twinSunsBestOfOne, deck: twinSunsDeck(harness), isPrivate: true });
        const guest = harness.createClient();
        await guest.connectAsync({ lobbyId: owner.lobbyId });
        const deckChanged = await guest.changeDeckAsync(owner.lobbyId, twinSunsDeck(harness));
        expect(deckChanged.status).toBe(200);
        return { owner, guest };
    }

    /** Each user's team as a client sees it, by user id */
    const teamsSeenBy = (client: TestClient): Record<string, number> =>
        Object.fromEntries(client.lobbyState.users.map((user: { id: string; team?: number }) => [user.id, user.team]));

    const botIds = (client: TestClient): string[] => client.lobbyState.users.filter((user: { isBot?: boolean }) => user.isBot).map((user: { id: string }) => user.id);

    /** The owner and guest on one team and two bots on the other, the game started */
    async function teamGameAsync(harness: ServerTestHarness, guestTeam: number): Promise<{ owner: TestClient; guest: TestClient; bots: string[] }> {
        const { owner, guest } = await lobbyWithGuestAsync(harness);
        await owner.updateSettingAsync(LobbySettingKeys.Teams, true);
        await owner.addBotAsync('rules');
        await owner.addBotAsync('rules');
        const bots = botIds(owner);
        await owner.setTeamAsync(owner.id, 1);
        await owner.setTeamAsync(guest.id, guestTeam);
        await owner.setTeamAsync(bots[0], 2);
        await owner.setTeamAsync(bots[1], guestTeam === 1 ? 2 : 1);
        await guest.setReadyStatusAsync(true);
        await owner.setReadyStatusAsync(true);
        await owner.startGameAsync();
        expect(owner.rejections).toEqual([]);
        expect(owner.gameState).withContext('the game started')
            .toBeDefined();
        return { owner, guest, bots };
    }

    serverIntegration(function (contextRef) {
        it('are turned on by the owner of a private Twin Suns lobby, and fill the two teams evenly as players and bots join', async function () {
            const { owner, guest } = await lobbyWithGuestAsync(contextRef.harness);
            expect(guest.lobbyState.teamsAllowed).toBeTrue();
            expect(guest.lobbyState.settings.teams).toBeFalse();
            expect(guest.lobbyState.users.map((user: { team?: number }) => user.team)).toEqual([undefined, undefined]);

            await owner.updateSettingAsync(LobbySettingKeys.Teams, true);
            await owner.addBotAsync('rules');
            await owner.addBotAsync('random');
            const [firstBot, secondBot] = botIds(owner);

            for (const client of [owner, guest]) {
                expect(client.lobbyState.settings.teams).withContext(client.id)
                    .toBeTrue();
                expect(teamsSeenBy(client)).withContext(client.id)
                    .toEqual({ [owner.id]: 1, [guest.id]: 2, [firstBot]: 1, [secondBot]: 2 });
            }
            expect(guest.lobbyChat.map((entry) => entry.text)).toContain(`${owner.username} has turned on 2v2 teams`);
        });

        it('keep each player\'s team as others come and go, and the owner moves anyone to the other team', async function () {
            const { owner, guest } = await lobbyWithGuestAsync(contextRef.harness);
            await owner.updateSettingAsync(LobbySettingKeys.Teams, true);
            await owner.addBotAsync('rules');
            await owner.addBotAsync('rules');
            const [firstBot, secondBot] = botIds(owner);

            await owner.setTeamAsync(guest.id, 1);
            await owner.removeBotAsync(firstBot);

            expect(teamsSeenBy(guest)).toEqual({ [owner.id]: 1, [guest.id]: 1, [secondBot]: 2 });
            expect(guest.lobbyChat.map((entry) => entry.text)).toContain(`${guest.username} is on Team 1`);

            // a guest may not choose the teams
            await guest.setTeamAsync(guest.id, 2);
            expect(guest.rejections.map((rejection) => rejection.command)).toEqual(['setTeam']);
            expect(teamsSeenBy(owner)[guest.id]).toBe(1);
        });

        it('start a game only with two teams of two', async function () {
            const { owner, guest } = await lobbyWithGuestAsync(contextRef.harness);
            await owner.updateSettingAsync(LobbySettingKeys.Teams, true);
            await owner.addBotAsync('rules');
            await owner.addBotAsync('rules');
            await owner.setTeamAsync(guest.id, 1);
            await guest.setReadyStatusAsync(true);
            await owner.setReadyStatusAsync(true);

            // three on Team 1
            await owner.startGameAsync();

            expect(owner.gameState).toBeUndefined();
            expect(owner.lobbyState.gameOngoing).toBeFalse();
            expect(guest.lobbyChat.map((entry) => entry.text)).toContain('2v2 Twin Suns needs two teams of two players to start');
        });

        it('seat the players alternating teams, so teammates sit across and turns alternate teams', async function () {
            const { owner, guest, bots } = await teamGameAsync(contextRef.harness, 1);

            for (const client of [owner, guest]) {
                expect(client.gameState.teams).withContext(client.id)
                    .toEqual([[owner.id, guest.id], bots]);
                expect(client.gameState.seatOrder).withContext(client.id)
                    .toEqual([owner.id, bots[0], guest.id, bots[1]]);
            }
        });

        it('give teammates a chat only they see', async function () {
            const { owner, guest } = await teamGameAsync(contextRef.harness, 1);

            await owner.sendTeamChatAsync('attack the left base');

            const teamMessages = (client: TestClient) => JSON.stringify(client.gameState.teamChat ?? []);
            expect(teamMessages(guest)).toContain('attack the left base');
            expect(teamMessages(owner)).toContain('attack the left base');
            // it is not in the table's chat
            expect(guest.gameChatFrom(owner)).toEqual([]);
        });

        it('keep a team\'s chat from the other team', async function () {
            const { owner, guest } = await teamGameAsync(contextRef.harness, 2);

            await owner.sendTeamChatAsync('attack the left base');

            expect(JSON.stringify(owner.gameState.teamChat)).toContain('attack the left base');
            expect(JSON.stringify(guest.gameState.teamChat ?? [])).not.toContain('attack the left base');
        });
    }, { config: { botsEnabled: true } });

    serverIntegration(function (contextRef) {
        it('are not offered in a public Twin Suns lobby', async function () {
            const owner = await contextRef.harness.openLobbyAsync({}, { config: twinSunsBestOfOne, deck: twinSunsDeck(contextRef.harness), isPrivate: false });

            expect(owner.lobbyState.teamsAllowed).toBeFalse();
            await owner.updateSettingAsync(LobbySettingKeys.Teams, true);
            expect(owner.rejections.map((rejection) => rejection.command)).toEqual(['updateSetting']);
            expect(owner.lobbyState.settings.teams).toBeFalse();
        });
    });
});
