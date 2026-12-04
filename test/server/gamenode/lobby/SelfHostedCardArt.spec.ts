import fs from 'fs';
import os from 'os';
import path from 'path';
import { CardArtChoice } from '../../../../server/utils/cardArt/CardArtCatalogue';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { TestClient } from '../../../helpers/server/TestClient';

/**
 * On a self-hosted server with the alternate card arts (the Twin Suns fork's alt arts, roadmap Phase 6b.2), each player
 * chooses which art their cards show: Standard, Best available or Random alt. Nobody signs in there, so the choice is
 * kept in their browser and sent with their identity and with `setCosmetics`, beside their card back. The server reads its
 * catalogue of arts at startup, from the file its config names; each card's art is picked when its deck is loaded.
 */
describe('Card art chosen on a self-hosted server', function () {
    // a catalogue giving every card one art, named after it, so the specs need not know which cards the test decks hold
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'card-art-'));
    const catalogueFile = path.join(folder, 'catalogue.json');
    const cardIds: string[] = JSON.parse(fs.readFileSync(path.join('test', 'json', '_cardMap.json'), 'utf8')).map((card) => card.id);
    fs.writeFileSync(catalogueFile, JSON.stringify({
        imageRoot: '/card-art/v1',
        cards: Object.fromEntries(cardIds.map((id) => [id, [{ id: `alt-${id}`, family: 'hyperspace', variantType: 'Hyperspace' }]])),
    }));

    afterAll(function () {
        fs.rmSync(folder, { recursive: true, force: true });
    });

    /** The art a client is sent for a player's leader and base, in its latest game state */
    const artOf = (viewer: TestClient, player: TestClient) => {
        const { leaders, base } = viewer.gameState.players[player.id];
        return [leaders[0].art, base.art];
    };
    const altArtsOf = (viewer: TestClient, player: TestClient) => {
        const { leaders, base } = viewer.gameState.players[player.id];
        return [{ root: '/card-art/v1', id: `alt-${leaders[0].id}` }, { root: '/card-art/v1', id: `alt-${base.id}` }];
    };

    serverIntegration(function (contextRef) {
        it('gives each player\'s cards the art they chose, as everyone at the table sees them', async function () {
            const { owner, guest } = await contextRef.harness.startLiveGameAsync(
                { nickname: 'Han', cosmetics: { cardArt: CardArtChoice.BestAvailable } },
                { nickname: 'Leia', cosmetics: { cardArt: CardArtChoice.Standard } },
                { isPrivate: true }
            );

            for (const viewer of [owner, guest]) {
                expect(artOf(viewer, owner)).withContext(viewer.nickname)
                    .toEqual(altArtsOf(viewer, owner));
                expect(artOf(viewer, guest)).withContext(viewer.nickname)
                    .toEqual([undefined, undefined]);
            }
        });

        it('gives a player who never chose the best available art', async function () {
            const { owner, guest } = await contextRef.harness.startLiveGameAsync({ nickname: 'Han' }, { nickname: 'Leia' }, { isPrivate: true });

            expect(artOf(guest, owner)).toEqual(altArtsOf(guest, owner));
        });

        it('keeps a choice changed in the lobby for the game that follows', async function () {
            const { harness } = contextRef;
            const { owner, guest, lobbyId } = await harness.createLobbyWithGuestAsync({ nickname: 'Han' }, { nickname: 'Leia' }, { isPrivate: true });

            await guest.setCosmeticsAsync({ cardArt: CardArtChoice.Standard });
            expect((await guest.changeDeckAsync(lobbyId, harness.decklists.validDecklist())).status).toBe(200);
            await owner.setReadyStatusAsync(true);
            await guest.setReadyStatusAsync(true);
            await owner.startGameAsync();

            expect(artOf(owner, guest)).toEqual([undefined, undefined]);
            expect(guest.rejections).toEqual([]);
        });

        it('leaves the cards of a game in progress as they are when a player changes their choice', async function () {
            const { owner, guest } = await contextRef.harness.startLiveGameAsync({ nickname: 'Han' }, { nickname: 'Leia' }, { isPrivate: true });
            const before = artOf(guest, owner);

            await owner.setCosmeticsAsync({ cardArt: CardArtChoice.Standard });

            expect(artOf(guest, owner)).toEqual(before);
            expect(owner.rejections).toEqual([]);
        });
    }, { config: { allowAnonymousNicknames: true, allowAnonymousCosmetics: true, cardArtCataloguePath: catalogueFile } });

    serverIntegration(function (contextRef) {
        it('gives every card its standard art on a server with no catalogue, whatever the players chose', async function () {
            const { owner, guest } = await contextRef.harness.startLiveGameAsync(
                { nickname: 'Han', cosmetics: { cardArt: CardArtChoice.BestAvailable } },
                { nickname: 'Leia' },
                { isPrivate: true }
            );

            expect(artOf(guest, owner)).toEqual([undefined, undefined]);
            expect(artOf(owner, guest)).toEqual([undefined, undefined]);
        });
    }, { config: { allowAnonymousNicknames: true, allowAnonymousCosmetics: true } });
});
