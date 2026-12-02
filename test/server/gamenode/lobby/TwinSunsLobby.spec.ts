import { CardPool, GamesToWinMode, RematchMode, SwuGameFormat } from '../../../../server/game/core/Constants';
import { CommandRejectionReason, LobbyCommand } from '../../../../server/gamenode/SocketCommands';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { ServerTestHarness } from '../../../helpers/server/ServerTestHarness';
import type { TestClient } from '../../../helpers/server/TestClient';

const twinSunsBestOfOne = { format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited, gamesToWinMode: GamesToWinMode.BestOfOne };

/**
 * Twin Suns lobbies seat 3 to 4 players: a fourth player can join, a fifth can't, and the owner can start once at
 * least three players are in. A Twin Suns lobby is always best of one.
 */
describe('Twin Suns lobby', function () {
    async function openTwinSunsLobbyAsync(harness: ServerTestHarness, guestCount: number): Promise<{ owner: TestClient; guests: TestClient[]; lobbyId: string }> {
        const deck = () => harness.decklists.validDecklist({ format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited });
        const owner = await harness.openLobbyAsync({}, { config: twinSunsBestOfOne, deck: deck() });
        const lobbyId = owner.lobbyId;

        const guests: TestClient[] = [];
        for (let i = 0; i < guestCount; i++) {
            const guest = harness.createClient();
            const joined = await guest.joinLobbyAsync(lobbyId);
            expect(joined.status).toBe(200);
            await guest.connectAsync();
            const deckChanged = await guest.changeDeckAsync(lobbyId, deck());
            expect(deckChanged.status).toBe(200);
            guests.push(guest);
        }

        return { owner, guests, lobbyId };
    }

    serverIntegration(function (contextRef) {
        it('seats four players and refuses a fifth', async function () {
            const { owner, lobbyId } = await openTwinSunsLobbyAsync(contextRef.harness, 3);

            expect(owner.lobbyState.users.length).toBe(4);

            const fifth = contextRef.harness.createClient();
            const refused = await fifth.joinLobbyAsync(lobbyId);
            expect(refused.status).not.toBe(200);
        });

        it('starts a four-player Twin Suns game once everyone is ready', async function () {
            const { owner, guests } = await openTwinSunsLobbyAsync(contextRef.harness, 3);
            const everyone = [owner, ...guests];

            for (const client of everyone) {
                await client.setReadyStatusAsync(true);
            }
            await owner.startGameAsync();

            for (const client of everyone) {
                expect(client.gameState).toBeTruthy();
                expect(Object.keys(client.gameState.players).length).toBe(4);
            }
        });

        it('offers a rematch after the game but never a conversion to best of three', async function () {
            const { owner, guests } = await openTwinSunsLobbyAsync(contextRef.harness, 2);
            const everyone = [owner, ...guests];
            for (const client of everyone) {
                await client.setReadyStatusAsync(true);
            }
            await owner.startGameAsync();

            // two of the three concede, which ends the game (CR 12.7)
            await guests[0].concedeAsync();
            await guests[1].concedeAsync();
            expect(owner.gameState.winners.length).toBe(1);

            await owner.requestRematchAsync(RematchMode.Bo1ConvertToBo3);
            expect(owner.rejections).toEqual([{ command: LobbyCommand.RequestRematch, reason: CommandRejectionReason.NotAllowed }]);
            expect(guests[0].lobbyState.rematchRequest).toBeFalsy();

            await owner.requestRematchAsync(RematchMode.Reset);
            expect(guests[0].lobbyState.rematchRequest?.mode).toBe(RematchMode.Reset);
        });

        it('does not start with only two players', async function () {
            const { owner, guests } = await openTwinSunsLobbyAsync(contextRef.harness, 1);

            await owner.setReadyStatusAsync(true);
            await guests[0].setReadyStatusAsync(true);
            await owner.startGameAsync();

            expect(owner.gameState).toBeFalsy();
        });

        it('refuses a best-of-three Twin Suns lobby', async function () {
            const owner = contextRef.harness.createClient();
            const response = await owner.createLobbyAsync({
                lobbyName: 'twin suns bo3',
                deck: contextRef.harness.decklists.validDecklist({ format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited }),
                ...twinSunsBestOfOne,
                gamesToWinMode: GamesToWinMode.BestOfThree,
            });

            expect(response.status).toBe(400);
        });
    });
});
