import { CardPool, SwuGameFormat } from '../../../../server/game/core/Constants';
import { LobbySettingKeys } from '../../../../server/gamenode/SocketCommands';
import { defaultSlowModeSettings, InOrderStepMs } from '../../../../server/gamenode/SlowMode';
import { twinSunsBestOfOne } from '../../../helpers/server/MatchConfigs';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { ServerTestHarness } from '../../../helpers/server/ServerTestHarness';
import type { TestClient } from '../../../helpers/server/TestClient';

/**
 * Clarity (Twin Suns fork, roadmap phase 6): the owner of a private Twin Suns lobby may turn on its slow mode, before a
 * game or during one, so that the people at the table can follow what the bots do. Everyone in the lobby sees it in the
 * lobby's settings, and a Twin Suns game tells its players and spectators what to show, as `clarity` in each game state.
 * How the bots wait with it on is in Bots.spec.ts; the changes the server refuses are in protocol/CommandRejections.spec.ts.
 */
describe('Slow mode', function () {
    const twinSunsDeck = (harness: ServerTestHarness) => harness.decklists.validDecklist({ format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited });

    /** A private Twin Suns lobby with its owner and two guests, each with a deck */
    async function twinSunsLobbyAsync(harness: ServerTestHarness): Promise<{ owner: TestClient; guests: TestClient[] }> {
        const owner = await harness.openLobbyAsync({}, { config: twinSunsBestOfOne, deck: twinSunsDeck(harness), isPrivate: true });
        const guests = [harness.createClient(), harness.createClient()];
        for (const guest of guests) {
            await guest.connectAsync({ lobbyId: owner.lobbyId });
            const deckChanged = await guest.changeDeckAsync(owner.lobbyId, twinSunsDeck(harness));
            expect(deckChanged.status).toBe(200);
        }
        return { owner, guests };
    }

    /** That lobby's game, started by its owner once everyone is ready */
    async function startGameAsync(owner: TestClient, guests: TestClient[]): Promise<void> {
        for (const client of [owner, ...guests]) {
            await client.setReadyStatusAsync(true);
        }
        await owner.startGameAsync();
    }

    serverIntegration(function (contextRef) {
        it('is off in a new private Twin Suns lobby, with the beta\'s suggested waits ready for when it is turned on', async function () {
            const { guests: [guest] } = await twinSunsLobbyAsync(contextRef.harness);

            expect(guest.lobbyState.slowModeAllowed).toBeTrue();
            expect(guest.lobbyState.settings.slowMode).toEqual({
                enabled: false,
                waitMs: 1000,
                pauseAfterDamageMs: 750,
                botPicks: true,
                numbers: true,
                inOrder: true,
            });
        });

        it('is turned on and changed by the owner, and everyone in the lobby sees it; the chat tells only of turning it on or off', async function () {
            const { owner, guests: [guest] } = await twinSunsLobbyAsync(contextRef.harness);

            await owner.updateSettingAsync(LobbySettingKeys.SlowMode, { enabled: true });
            await owner.updateSettingAsync(LobbySettingKeys.SlowMode, { waitMs: 1500, inOrder: false });

            expect(guest.lobbyState.settings.slowMode).toEqual({ ...defaultSlowModeSettings(), enabled: true, waitMs: 1500, inOrder: false });
            const slowModeLines = guest.lobbyChat.map((entry) => entry.text).filter((text) => text.includes('slow mode'));
            expect(slowModeLines).toEqual([`${owner.username} has turned slow mode on`]);
            expect(owner.rejections).toEqual([]);
        });

        it('is not offered in a Premier lobby, nor in a public Twin Suns lobby', async function () {
            const { guest: premierGuest } = await contextRef.harness.createLobbyWithGuestAsync({}, {}, { isPrivate: true });
            const publicTwinSuns = await contextRef.harness.openLobbyAsync({}, { config: twinSunsBestOfOne, deck: twinSunsDeck(contextRef.harness), isPrivate: false });

            expect(premierGuest.lobbyState.slowModeAllowed).toBeFalse();
            expect(publicTwinSuns.lobbyState.slowModeAllowed).toBeFalse();
        });

        describe('in a Twin Suns game', function () {
            it('tells every player the action number, and no slow mode while it is off', async function () {
                const { owner, guests } = await twinSunsLobbyAsync(contextRef.harness);
                await startGameAsync(owner, guests);

                for (const client of [owner, ...guests]) {
                    expect(client.gameState.clarity).withContext(client.id)
                        .toEqual({ actionNumber: jasmine.any(Number), slowMode: null, botPicks: null });
                }
            });

            it('tells every player and spectator what the slow mode shows once the owner turns it on during the game', async function () {
                const harness = contextRef.harness;
                const { owner, guests } = await twinSunsLobbyAsync(harness);
                await owner.updateSettingAsync(LobbySettingKeys.AllowSpectators, true);
                await startGameAsync(owner, guests);
                const spectator = harness.createClient({ authenticated: true });
                const spectated = await spectator.spectateGameAsync(owner.lobbyId);
                expect(spectated.status).toBe(200);
                await spectator.connectAsync({ spectator: true });

                await owner.updateSettingAsync(LobbySettingKeys.SlowMode, { enabled: true, numbers: false });

                for (const client of [owner, ...guests, spectator]) {
                    expect(client.gameState.clarity.slowMode).withContext(client.id)
                        .toEqual({ botPicks: true, numbers: false, inOrder: true, inOrderStepMs: InOrderStepMs });
                }
                expect(owner.gameChat.map((entry) => entry.text)).toContain(`${owner.username} has turned slow mode on`);
            });
        });

        it('is not sent with a game that is not Twin Suns', async function () {
            const { owner } = await contextRef.harness.startLiveGameAsync({}, {}, { isPrivate: true });

            expect(owner.gameState.clarity).toBeUndefined();
        });
    });
});
