import { CommandRejectionReason, LobbyCommand } from '../../../../server/gamenode/SocketCommands';
import type { ICosmeticEntity } from '../../../../server/utils/cosmetics/CosmeticsInterfaces';
import { RegisteredCosmeticType } from '../../../../server/utils/cosmetics/CosmeticsInterfaces';
import type { FakeDynamoDbService } from '../../../helpers/server/FakeDynamoDbService';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { TestClient } from '../../../helpers/server/TestClient';

/**
 * On a self-hosted server nobody signs in, so a player's card back and table background are chosen in their browser and
 * sent with their identity, beside their nickname (the Twin Suns fork's roadmap, Phase 6b.1). The server resolves the choice
 * against its catalogue, as it does a signed-in player's saved preferences, and a player can change it during a game.
 */
describe('Cosmetics chosen on a self-hosted server', function () {
    const catalogue: ICosmeticEntity[] = [
        { id: 'cardback-default', title: 'Default', type: RegisteredCosmeticType.Cardback, path: 'https://example.com/default-cardback.webp' },
        { id: 'cardback-black-sleeves', title: 'Black Sleeves', type: RegisteredCosmeticType.Cardback, path: '/cosmetics/cardbacks/black-sleeves.webp' },
        { id: 'cardback-wicket-sleeves', title: 'Wicket Sleeves', type: RegisteredCosmeticType.Cardback, path: '/cosmetics/cardbacks/wicket-sleeves.webp' },
        { id: 'background-default', title: 'Default', type: RegisteredCosmeticType.Background, path: 'https://example.com/default-background.webp' },
        { id: 'background-chimera-playmat', title: 'Chimera Playmat', type: RegisteredCosmeticType.Background, path: '/cosmetics/backgrounds/chimera-playmat.webp' },
    ];
    const byId = (id: string) => catalogue.find((cosmetic) => cosmetic.id === id);
    const seedCatalogue = (db: FakeDynamoDbService) => catalogue.forEach((cosmetic) => db.cosmetics.set(cosmetic.id, { ...cosmetic }));

    /** The card back and background a client is sent for a player, in its latest game state */
    const cosmeticsOf = (viewer: TestClient, player: TestClient) => viewer.gameState.players[player.id].user.cosmetics;

    serverIntegration(function (contextRef) {
        it('shows each player\'s chosen card back and background to everyone at the table', async function () {
            const { owner, guest } = await contextRef.harness.startLiveGameAsync(
                { nickname: 'Han', cosmetics: { cardback: 'cardback-black-sleeves', background: 'background-chimera-playmat' } },
                { nickname: 'Leia', cosmetics: { cardback: 'cardback-wicket-sleeves' } },
                { isPrivate: true }
            );

            for (const viewer of [owner, guest]) {
                expect(cosmeticsOf(viewer, owner)).withContext(viewer.nickname)
                    .toEqual({ cardback: byId('cardback-black-sleeves'), background: byId('background-chimera-playmat') });
                expect(cosmeticsOf(viewer, guest)).withContext(viewer.nickname)
                    .toEqual({ cardback: byId('cardback-wicket-sleeves'), background: byId('background-default') });
            }
        });

        it('uses the defaults for a choice the catalogue doesn\'t have, such as one removed since it was made', async function () {
            const { owner, guest } = await contextRef.harness.startLiveGameAsync(
                { nickname: 'Han', cosmetics: { cardback: 'cardback-removed', background: 'cardback-black-sleeves' } },
                { nickname: 'Leia' },
                { isPrivate: true }
            );

            expect(cosmeticsOf(guest, owner)).toEqual({ cardback: byId('cardback-default'), background: byId('background-default') });
        });

        it('changes a player\'s card back and background during a game, for everyone at once', async function () {
            const { owner, guest } = await contextRef.harness.startLiveGameAsync({ nickname: 'Han' }, { nickname: 'Leia' }, { isPrivate: true });

            await owner.setCosmeticsAsync({ cardback: 'cardback-wicket-sleeves', background: 'background-chimera-playmat' });

            for (const viewer of [owner, guest]) {
                expect(cosmeticsOf(viewer, owner)).withContext(viewer.nickname)
                    .toEqual({ cardback: byId('cardback-wicket-sleeves'), background: byId('background-chimera-playmat') });
            }
            expect(owner.rejections).toEqual([]);
        });

        it('keeps a choice changed in the lobby for the game that follows', async function () {
            const { harness } = contextRef;
            const { owner, guest, lobbyId } = await harness.createLobbyWithGuestAsync({ nickname: 'Han' }, { nickname: 'Leia' }, { isPrivate: true });

            await guest.setCosmeticsAsync({ cardback: 'cardback-black-sleeves' });
            expect((await guest.changeDeckAsync(lobbyId, harness.decklists.validDecklist())).status).toBe(200);
            await owner.setReadyStatusAsync(true);
            await guest.setReadyStatusAsync(true);
            await owner.startGameAsync();

            expect(cosmeticsOf(owner, guest).cardback).toEqual(byId('cardback-black-sleeves'));
        });

        it('refuses a change that isn\'t a cosmetics choice', async function () {
            const { owner } = await contextRef.harness.startLiveGameAsync({ nickname: 'Han' }, { nickname: 'Leia' }, { isPrivate: true });

            await owner.sendLobbyMessageAsync(LobbyCommand.SetCosmetics, 'cardback-black-sleeves');

            expect(owner.rejections).toEqual([{ command: LobbyCommand.SetCosmetics, reason: CommandRejectionReason.InvalidArguments }]);
        });
    }, { config: { allowAnonymousNicknames: true, allowAnonymousCosmetics: true }, database: seedCatalogue });

    serverIntegration(function (contextRef) {
        it('ignores an anonymous player\'s choice and refuses a change on a server that doesn\'t allow them', async function () {
            const { owner, guest } = await contextRef.harness.startLiveGameAsync(
                { cosmetics: { cardback: 'cardback-black-sleeves' } },
                {},
                { isPrivate: true }
            );

            await owner.setCosmeticsAsync({ cardback: 'cardback-wicket-sleeves' });

            expect(cosmeticsOf(guest, owner).cardback).toEqual(byId('cardback-default'));
            expect(owner.rejections).toEqual([{ command: LobbyCommand.SetCosmetics, reason: CommandRejectionReason.NotAllowed }]);
        });
    }, { database: seedCatalogue });
});
