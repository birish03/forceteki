import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Game } from '../../../../server/game/core/Game';
import { CardArtChoice } from '../../../../server/utils/cardArt/CardArtCatalogue';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { TestClient } from '../../../helpers/server/TestClient';

/** The arts of Sealed and Draft cards (`server/limited/`) on a server with the alternate arts, from the pack into the game */
describe('The card arts of a Sealed or Draft deck', function () {
    // every leader has a Showcase, and every other card a Prestige and a Hyperspace, each named after its card
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'limited-art-'));
    const catalogueFile = path.join(folder, 'catalogue.json');
    const allCards = fs.readdirSync(path.join('test', 'json', 'Card')).map((file) => JSON.parse(fs.readFileSync(path.join('test', 'json', 'Card', file), 'utf8')))
        .flat();
    const artsOf = ({ id, types }: { id: string; types: string[] }) => ['hyperspace', types.includes('leader') ? 'showcase' : 'prestige']
        .map((family) => ({ id: `${family}-${id}`, family, variantType: family }));
    fs.writeFileSync(catalogueFile, JSON.stringify({ imageRoot: '/card-art/v1', cards: Object.fromEntries(allCards.map((card) => [card.id, artsOf(card)])) }));

    afterAll(function () {
        fs.rmSync(folder, { recursive: true, force: true });
    });

    serverIntegration(function (contextRef) {
        const doAsync = async (client: TestClient, route: string, body: Record<string, unknown> = {}) => {
            const response = await client.requestAsync('post', `/api/limited/${route}`, body);
            expect(response.status).withContext(route)
                .toBe(200);
            return response.body;
        };

        /** The art of each card in the player's deck, hand and resources, and of their leader and base, as the engine has them */
        const deckArts = (client: TestClient) => {
            const game: Game = Reflect.get(contextRef.harness.server.testLobbyFor(client.id), 'game');
            const { allCards: ids } = game.getPlayerById(client.id).decklist;
            return ids.map((id) => game.getFromId(id)).map(({ id, art }) => ({ cardId: id, art: art?.id }));
        };

        async function playAsync(cardArt?: CardArtChoice) {
            const client = contextRef.harness.createClient({ nickname: 'Alice', ...(cardArt ? { cosmetics: { cardArt } } : {}) });
            const { event } = await doAsync(client, 'start', { kind: 'sealed', set: 'hmw' });
            const { deck } = await doAsync(client, 'suggest-deck', { eventId: event.id });
            // with every special card in it
            const specials = event.pool.cards.filter(({ pull }) => pull).map(({ id }) => id);
            const cards = [...specials, ...event.pool.cards.map(({ id }) => id).slice(specials.length)].slice(0, 30);
            await doAsync(client, 'play', { eventId: event.id, deck: { ...deck, cards }, opponentSeat: 1, strategy: 'random' });
            await client.connectAsync();
            return { client, event };
        }

        it('go with the cards into the game, as they were opened', async function () {
            const { client, event } = await playAsync();
            const expected = event.pool.cards.slice(0, 30).map(({ cardId, art }) => ({ cardId, art: art?.id }));
            const inGame = deckArts(client).slice(0, 30);
            const inOrder = (cards: { cardId: string; art?: string }[]) => cards.map(({ cardId, art }) => `${cardId} ${art}`).sort();
            expect(inOrder(inGame)).toEqual(inOrder(expected));
        });

        it('are the best there are for a player who chose that', async function () {
            const { client } = await playAsync(CardArtChoice.BestAvailable);
            for (const { cardId, art } of deckArts(client)) {
                expect([`showcase-${cardId}`, `prestige-${cardId}`]).toContain(art);
            }
        });
    }, { config: { botsEnabled: true, allowAnonymousNicknames: true, allowAnonymousCosmetics: true, cardArtCataloguePath: catalogueFile } });
});
