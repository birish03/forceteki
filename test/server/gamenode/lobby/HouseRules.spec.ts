import { CardPool, GamesToWinMode, SwuGameFormat } from '../../../../server/game/core/Constants';
import { LobbySettingKeys } from '../../../../server/gamenode/SocketCommands';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { ServerTestHarness } from '../../../helpers/server/ServerTestHarness';
import type { TestClient } from '../../../helpers/server/TestClient';

const twinSunsBestOfOne = { format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited, gamesToWinMode: GamesToWinMode.BestOfOne };

/**
 * The house rules the owner of a private lobby may add to its games: extra HP for every base, and in Twin Suns and Faux
 * Suns the Credit and Restore counters. Everyone in the lobby sees them, and every game started there is played with
 * them. (The settings the server refuses are in protocol/CommandRejections.spec.ts.)
 */
describe('House rules', function () {
    /** Every client's deck chosen and ready, then the owner starts the game */
    async function startGameAsync(harness: ServerTestHarness, owner: TestClient, guests: TestClient[], deck = () => harness.decklists.validDecklist()): Promise<void> {
        for (const guest of guests) {
            const deckChanged = await guest.changeDeckAsync(owner.lobbyId, deck());
            expect(deckChanged.status).toBe(200);
        }
        for (const client of [owner, ...guests]) {
            await client.setReadyStatusAsync(true);
        }
        await owner.startGameAsync();
    }

    serverIntegration(function (contextRef) {
        it('are set by the owner of a private lobby, and everyone in it sees them', async function () {
            const { owner, guest } = await contextRef.harness.createLobbyWithGuestAsync({}, {}, { isPrivate: true });
            expect(guest.lobbyState.settings.extraBaseHp).toBe(0);
            expect(guest.lobbyState.settings.creditCounter).toBeFalse();
            expect(guest.lobbyState.settings.restoreCounter).toBeFalse();

            await owner.updateSettingAsync(LobbySettingKeys.ExtraBaseHp, 10);

            expect(guest.lobbyState.settings.extraBaseHp).toBe(10);
            expect(guest.lobbyChat.map((entry) => entry.text)).toContain(`${owner.username} has set the extra HP of every base to 10`);
        });

        it('give every base of a game started in the lobby the extra HP', async function () {
            const { owner, guest } = await contextRef.harness.createLobbyWithGuestAsync({}, {}, { isPrivate: true });
            await owner.updateSettingAsync(LobbySettingKeys.ExtraBaseHp, 10);

            await startGameAsync(contextRef.harness, owner, [guest]);

            for (const client of [owner, guest]) {
                expect(client.gameState.houseRules).toEqual({ extraBaseHp: 10, creditCounter: false, restoreCounter: false });
                expect(client.gameChat.map((entry) => entry.text)).toContain('House rules: every base has 10 extra HP');
            }
        });

        it('add the Credit and Restore counters, each on its own, to a Twin Suns game started in the lobby', async function () {
            const deck = () => contextRef.harness.decklists.validDecklist({ format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited });
            const owner = await contextRef.harness.openLobbyAsync({}, { config: twinSunsBestOfOne, deck: deck(), isPrivate: true });
            const guests = [contextRef.harness.createClient(), contextRef.harness.createClient()];
            for (const guest of guests) {
                await guest.connectAsync({ lobbyId: owner.lobbyId });
            }

            await owner.updateSettingAsync(LobbySettingKeys.RestoreCounter, true);
            expect(guests[0].lobbyState.settings.restoreCounter).toBeTrue();
            expect(guests[0].lobbyState.settings.creditCounter).toBeFalse();
            expect(guests[0].lobbyChat.map((entry) => entry.text)).toContain(`${owner.username} has added the Restore counter`);

            await startGameAsync(contextRef.harness, owner, guests, deck);

            expect(owner.gameState.houseRules).toEqual({ extraBaseHp: 0, creditCounter: false, restoreCounter: true });
            for (const player of Object.values<any>(owner.gameState.players)) {
                expect(player.hasClaimedRestore).toBeFalse();
                expect(player.hasClaimedCredit).toBeUndefined();
            }
        });

        it('are not sent with a game played without any', async function () {
            const { owner } = await contextRef.harness.startLiveGameAsync({}, {}, { isPrivate: true });

            expect(owner.gameState.houseRules).toBeUndefined();
        });
    });
});
