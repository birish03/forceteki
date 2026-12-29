import { SwuGameFormat } from '../../../../server/game/core/Constants';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { TestClient } from '../../../helpers/server/TestClient';

/** Sealed and Draft against bots (`server/limited/`), over the routes the client uses, up to a game with a bot */
describe('Sealed and Draft events', function () {
    const post = (client: TestClient, route: string, body: Record<string, unknown> = {}) => client.requestAsync('post', `/api/limited/${route}`, body);

    async function startAsync(client: TestClient, kind: string, set = 'hmw'): Promise<any> {
        const response = await post(client, 'start', { kind, set });
        expect(response.status).toBe(200);
        return response.body.event;
    }

    /** Picks the first card of every pack until the draft is done */
    async function draftToTheEndAsync(client: TestClient, event: any): Promise<any> {
        let latest = event;
        while (latest.draft.stage !== 'done') {
            const { pickNumber, pack } = latest.draft;
            const response = await post(client, 'pick', { eventId: event.id, pickNumber, cardId: pack[0].id });
            expect(response.status).toBe(200);
            expect(response.body.event.draft.pickNumber).toBeGreaterThan(pickNumber);
            latest = response.body.event;
        }
        return latest;
    }

    serverIntegration(function (contextRef) {
        it('open six boosters for Sealed, and keep them for their player alone', async function () {
            const player = contextRef.harness.createClient();
            expect((await post(player, 'state')).body.event).toBeNull();

            const event = await startAsync(player, 'sealed');
            expect(event.boosters.length).toBe(6);
            expect(event.pool.leaders.length).toBe(6);
            expect(event.pool.cards.length).toBeGreaterThanOrEqual(80);
            expect(event.canBuild).toBeTrue();
            expect(event.opponents.length).toBe(7);

            expect((await post(player, 'state')).body.event).toEqual(event);
            const stranger = contextRef.harness.createClient();
            expect((await post(stranger, 'state')).body.event).toBeNull();
            expect((await post(stranger, 'suggest-deck', { eventId: event.id })).status).toBe(404);
        });

        it('play a suggested Sealed deck against a bot, with the bot\'s own deck', async function () {
            const player = contextRef.harness.createClient();
            const event = await startAsync(player, 'sealed', 'sor');
            const { deck } = (await post(player, 'suggest-deck', { eventId: event.id })).body;
            expect(deck.cards.length).toBe(30);

            const played = await post(player, 'play', { eventId: event.id, deck, opponentSeat: 3, strategy: 'rules' });
            expect(played.body.success).toBeTrue();

            await player.connectAsync();
            expect(player.lobbyState.gameFormat).toBe(SwuGameFormat.Limited);
            const bot = player.lobbyState.users.find((user) => user.isBot);
            expect(bot.username).toBe(event.opponents[2].name);
            expect(bot.ready).toBeTrue();

            await player.setReadyStatusAsync(true);
            await player.startGameAsync();
            expect(player.rejections).toEqual([]);
            expect(Object.keys(player.gameState.players).length).toBe(2);

            const after = (await post(player, 'state')).body.event;
            expect(after.opponents.map(({ played: hasPlayed }) => hasPlayed)).toEqual([false, false, true, false, false, false, false]);
        });

        it('draft with seven bots, then open a lobby for a friend', async function () {
            const player = contextRef.harness.createClient();
            const started = await startAsync(player, 'draft');
            expect(started.draft.stage).toBe('leaders');
            expect(started.draft.pack.length).toBe(3);
            expect(started.canBuild).toBeFalse();
            expect((await post(player, 'suggest-deck', { eventId: started.id })).status).toBe(404);

            const event = await draftToTheEndAsync(player, started);
            expect(event.canBuild).toBeTrue();
            expect(event.pool.leaders.length).toBe(3);
            expect(event.pool.cards.length).toBeGreaterThanOrEqual(39);
            expect(event.opponents.every(({ leaders }) => leaders.length === 3)).toBeTrue();

            const { deck } = (await post(player, 'suggest-deck', { eventId: event.id })).body;
            expect((await post(player, 'play', { eventId: event.id, deck })).body.success).toBeTrue();
            await player.connectAsync();
            expect(player.lobbyState.users.length).toBe(1);

            // the friend opens packs of their own, and pastes the deck they copied into the lobby
            const friend = contextRef.harness.createClient();
            const friendsEvent = await startAsync(friend, 'sealed', 'lof');
            const friendsDeck = (await post(friend, 'suggest-deck', { eventId: friendsEvent.id })).body.deck;
            await friend.connectAsync({ lobbyId: player.lobbyId });
            const changed = await friend.changeDeckAsync(player.lobbyId, {
                metadata: { name: 'Legends of the Force Sealed', author: 'Limited' },
                leader: { id: friendsDeck.leader, count: 1 },
                base: { id: friendsDeck.base, count: 1 },
                deck: [...new Set<string>(friendsDeck.cards)].map((id) => ({ id, count: friendsDeck.cards.filter((card) => card === id).length })),
            });
            expect(changed.body.success).toBeTrue();
            await player.setReadyStatusAsync(true);
            await friend.setReadyStatusAsync(true);
            await player.startGameAsync();
            expect(player.rejections).toEqual([]);
            expect(Object.keys(friend.gameState.players).length).toBe(2);
        });

        it('take a pick once, however often it is sent', async function () {
            const player = contextRef.harness.createClient();
            const event = await startAsync(player, 'draft');
            const pick = { eventId: event.id, pickNumber: 0, cardId: event.draft.pack[0].id };
            const first = (await post(player, 'pick', pick)).body.event;
            expect(first.draft.pickNumber).toBe(1);
            expect((await post(player, 'pick', pick)).body.event).toEqual(first);
        });

        it('refuse a deck of cards the player did not open, or too small a one', async function () {
            const player = contextRef.harness.createClient();
            const event = await startAsync(player, 'sealed');
            const { deck } = (await post(player, 'suggest-deck', { eventId: event.id })).body;
            const playAsync = (changes: Record<string, unknown>) => post(player, 'play', { eventId: event.id, deck: { ...deck, ...changes }, opponentSeat: 1, strategy: 'rules' });

            const [card] = deck.cards;
            const copies = event.pool.cards.filter(({ id }) => id === card).length;
            expect((await playAsync({ cards: [...deck.cards, ...Array(copies).fill(card)] })).status).withContext('more copies than opened')
                .toBe(400);
            expect((await playAsync({ leader: event.pool.bases[0].id })).status).withContext('a leader not opened')
                .toBe(400);
            expect((await playAsync({ cards: deck.cards.slice(1) })).status).withContext('29 cards')
                .toBe(400);
            expect((await playAsync({ cards: 'all of them' })).status).withContext('not a deck')
                .toBe(400);
            expect((await playAsync({})).body.success).toBeTrue();
        });

        it('refuse sets and kinds there are none of', async function () {
            const player = contextRef.harness.createClient();
            expect((await post(player, 'start', { kind: 'sealed', set: 'ts26' })).status).toBe(400);
            expect((await post(player, 'start', { kind: 'cube', set: 'hmw' })).status).toBe(400);
        });
    }, { config: { botsEnabled: true } });

    describe('on a server without bots', function () {
        serverIntegration(function (contextRef) {
            it('are refused', async function () {
                const player = contextRef.harness.createClient();
                expect((await post(player, 'start', { kind: 'sealed', set: 'hmw' })).status).toBe(403);
            });
        });
    });
});
