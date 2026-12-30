import { RematchMode, SwuGameFormat } from '../../../../server/game/core/Constants';
import { Lobby } from '../../../../server/gamenode/Lobby';
import { CommandRejectionReason } from '../../../../server/gamenode/SocketCommands';
import { awayAfterMs } from '../../../../server/limited/LimitedTable';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { TestClient } from '../../../helpers/server/TestClient';

/** Sealed and Draft (`server/limited/`), over the routes the client uses, up to games with bots and with friends */
describe('Sealed and Draft events', function () {
    const post = (client: TestClient, route: string, body: Record<string, unknown> = {}) => client.requestAsync('post', `/api/limited/${route}`, body);
    const stateAsync = async (client: TestClient) => (await post(client, 'state')).body.event;

    /** Asks for something that is done, and answers with the event after it */
    async function doAsync(client: TestClient, route: string, body: Record<string, unknown> = {}): Promise<any> {
        const response = await post(client, route, body);
        expect(response.body.message).withContext(route)
            .toBeUndefined();
        expect(response.status).withContext(route)
            .toBe(200);
        return response.body.event;
    }

    async function expectRefusalAsync(client: TestClient, route: string, body: Record<string, unknown>, status: number, message: string | RegExp): Promise<void> {
        const response = await post(client, route, body);
        expect(response.status).toBe(status);
        expect(response.body.message).toMatch(message);
    }

    const startAsync = (client: TestClient, kind: string, set = 'hmw') => doAsync(client, 'start', { kind, set });
    const suggestAsync = async (client: TestClient, eventId: string) => (await post(client, 'suggest-deck', { eventId })).body.deck;
    const seatNamed = (event: any, name: string) => event.opponents.find((opponent) => opponent.name === name);

    /** Everyone picks the first card of every pack until the draft is done */
    async function draftToTheEndAsync(...clients: TestClient[]): Promise<any> {
        let latest = await stateAsync(clients[0]);
        while (latest.draft.stage !== 'done') {
            for (const client of clients) {
                const { id: eventId, draft } = await stateAsync(client);
                await doAsync(client, 'pick', { eventId, pickNumber: draft.pickNumber, cardId: draft.pack[0].id });
            }
            const { pickNumber } = latest.draft;
            latest = await stateAsync(clients[0]);
            expect(latest.draft.pickNumber).toBeGreaterThan(pickNumber);
        }
        return latest;
    }

    serverIntegration(function (contextRef) {
        const createClient = (nickname: string) => contextRef.harness.createClient({ nickname });

        /** The first person's table, with the others sitting at it */
        async function openTableAsync(kind: string, host: TestClient, ...friends: TestClient[]): Promise<string> {
            const { id } = await doAsync(host, 'start', { kind, set: 'hmw', withFriends: true });
            for (const friend of friends) {
                await doAsync(friend, 'join', { tableId: id });
            }
            return id;
        }

        /** Two people at a started Sealed table, in a game with each other */
        async function playEachOtherAsync(alice: TestClient, ben: TestClient): Promise<string> {
            const eventId = await openTableAsync('sealed', alice, ben);
            const started = await doAsync(alice, 'begin', { eventId });
            await doAsync(alice, 'challenge', { eventId, seat: seatNamed(started, 'Ben').seat, deck: await suggestAsync(alice, eventId) });
            const asked = await stateAsync(ben);
            const { seat, challenge } = seatNamed(asked, 'Alice');
            expect(challenge).toBe('received');
            await doAsync(ben, 'challenge', { eventId, seat, deck: await suggestAsync(ben, eventId) });
            return eventId;
        }

        describe('alone with bots', function () {
            it('open six boosters for Sealed, and keep them for their player alone', async function () {
                const player = createClient('Alice');
                expect(await stateAsync(player)).toBeNull();

                const event = await startAsync(player, 'sealed');
                expect(event.boosters.length).toBe(6);
                expect(event.pool.leaders.length).toBe(6);
                expect(event.pool.cards.length).toBeGreaterThanOrEqual(80);
                expect(event.canBuild).toBeTrue();
                expect(event.opponents.length).toBe(7);
                expect(event.opponents.every(({ isBot }) => isBot)).toBeTrue();

                expect(await stateAsync(player)).toEqual(event);
                const stranger = createClient('Ben');
                expect(await stateAsync(stranger)).toBeNull();
                await expectRefusalAsync(stranger, 'suggest-deck', { eventId: event.id }, 404, /is over/);
            });

            it('are sent again only when something has changed', async function () {
                const player = createClient('Alice');
                const { version } = await startAsync(player, 'draft');
                expect((await post(player, 'state', { version })).body).toEqual({ success: true, isUnchanged: true });
                expect((await post(player, 'state', { version: 'another' })).body.event.version).toBe(version);
            });

            it('play a game with a bot straight away, again with the same decks, and once more with another deck', async function () {
                const player = createClient('Alice');
                const event = await startAsync(player, 'sealed', 'sor');
                const deck = await suggestAsync(player, event.id);
                expect(deck.cards.length).toBe(30);

                const playing = await doAsync(player, 'play', { eventId: event.id, deck, opponentSeat: 3, strategy: 'rules' });
                expect(playing.game).toEqual({ opponent: event.opponents[2].name, isNew: true });

                await player.connectAsync();
                expect(player.lobbyState.gameFormat).toBe(SwuGameFormat.Limited);
                expect(player.lobbyState.isLimitedMatch).toBeTrue();
                expect(player.lobbyState.users.find((user) => user.isBot).username).toBe(event.opponents[2].name);
                expect(Object.keys(player.gameState.players).length).toBe(2);
                expect((await stateAsync(player)).game).toEqual({ opponent: event.opponents[2].name, isNew: false });

                await player.concedeAsync();
                const afterLoss = await stateAsync(player);
                expect(afterLoss.game).withContext('a finished game')
                    .toBeNull();
                expect([afterLoss.wins, afterLoss.losses]).toEqual([0, 1]);
                expect(afterLoss.opponents.map(({ lost }) => lost)).toEqual([0, 0, 1, 0, 0, 0, 0]);

                const firstGame = player.gameState.id;
                await player.sendLobbyMessageAsync('requestRematch', RematchMode.Reset);
                expect(player.gameState.id).not.toBe(firstGame);
                expect(player.lobbyState.gameOngoing).toBeTrue();
                await player.concedeAsync();
                await player.sendLobbyMessageAsync('requestRematch', RematchMode.Regular);
                expect(player.rejections).toEqual([{ command: 'requestRematch', reason: CommandRejectionReason.NotAllowed }]);
                await player.manualDisconnectAsync();
                expect((await stateAsync(player)).losses).toBe(2);

                const [left] = event.pool.cards.filter(({ id }) => !deck.cards.includes(id));
                await doAsync(player, 'play', { eventId: event.id, deck: { ...deck, cards: [...deck.cards.slice(1), left.id] }, opponentSeat: 1, strategy: 'random' });
                await player.connectAsync();
                expect(Object.values<any>(player.gameState.players).map(({ user }) => user.username)).toContain(event.opponents[0].name);
            });

            it('count leaving a game as losing it', async function () {
                const player = createClient('Alice');
                const { id: eventId } = await startAsync(player, 'sealed');
                await doAsync(player, 'play', { eventId, deck: await suggestAsync(player, eventId), opponentSeat: 1, strategy: 'random' });
                await player.connectAsync();
                await player.manualDisconnectAsync();
                const event = await stateAsync(player);
                expect(event.game).toBeNull();
                expect(event.opponents[0].lost).toBe(1);
            });

            it('draft with seven bots, then open a lobby for a friend from another table', async function () {
                const player = createClient('Alice');
                const started = await startAsync(player, 'draft');
                expect(started.draft.stage).toBe('leaders');
                expect(started.draft.pack.length).toBe(3);
                expect(started.canBuild).toBeFalse();
                await expectRefusalAsync(player, 'suggest-deck', { eventId: started.id }, 400, /not all open/);

                const event = await draftToTheEndAsync(player);
                expect(event.canBuild).toBeTrue();
                expect(event.pool.leaders.length).toBe(3);
                expect(event.pool.cards.length).toBeGreaterThanOrEqual(39);
                expect(event.opponents.every(({ leaders }) => leaders.length === 3)).toBeTrue();

                await doAsync(player, 'play', { eventId: event.id, deck: await suggestAsync(player, event.id) });
                await player.connectAsync();
                expect(player.lobbyState.users.length).toBe(1);
                expect(player.lobbyState.isLimitedMatch).toBeFalse();

                // the friend opens packs of their own, and pastes the deck they copied into the lobby
                const friend = createClient('Ben');
                const friendsEvent = await startAsync(friend, 'sealed', 'lof');
                const friendsDeck = await suggestAsync(friend, friendsEvent.id);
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
                const player = createClient('Alice');
                const event = await startAsync(player, 'draft');
                const pick = { eventId: event.id, pickNumber: 0, cardId: event.draft.pack[0].id };
                const first = await doAsync(player, 'pick', pick);
                expect(first.draft.pickNumber).toBe(1);
                expect(await doAsync(player, 'pick', pick)).toEqual(first);
            });

            it('refuse a deck of cards the player did not open, or too small a one', async function () {
                const player = createClient('Alice');
                const event = await startAsync(player, 'sealed');
                const deck = await suggestAsync(player, event.id);
                const statusAsync = async (changes: Record<string, unknown>) =>
                    (await post(player, 'play', { eventId: event.id, deck: { ...deck, ...changes }, opponentSeat: 1, strategy: 'rules' })).status;

                const [card] = deck.cards;
                const copies = event.pool.cards.filter(({ id }) => id === card).length;
                expect(await statusAsync({ cards: [...deck.cards, ...Array(copies).fill(card)] })).withContext('more copies than opened')
                    .toBe(400);
                expect(await statusAsync({ leader: event.pool.bases[0].id })).withContext('a leader not opened')
                    .toBe(400);
                expect(await statusAsync({ cards: deck.cards.slice(1) })).withContext('29 cards')
                    .toBe(400);
                expect(await statusAsync({ cards: 'all of them' })).withContext('not a deck')
                    .toBe(400);
                expect(await statusAsync({})).toBe(200);
            });

            it('refuse sets and kinds there are none of', async function () {
                const player = createClient('Alice');
                expect((await post(player, 'start', { kind: 'sealed', set: 'ts26' })).status).toBe(400);
                expect((await post(player, 'start', { kind: 'cube', set: 'hmw' })).status).toBe(400);
            });
        });

        describe('with friends', function () {
            it('wait for up to eight people, whom only the host can start', async function () {
                const [host, ...friends] = ['Alice', 'Ben', 'Cleo', 'Dan', 'Eve', 'Finn', 'Gus', 'Holly'].map(createClient);
                const eventId = await openTableAsync('sealed', host, ...friends);
                const waiting = await stateAsync(friends[0]);
                expect(waiting.isStarted).toBeFalse();
                expect(waiting.isHost).toBeFalse();
                expect(waiting.canBuild).toBeFalse();
                expect(waiting.opponents.filter(({ isHost }) => isHost).map(({ name }) => name)).toEqual(['Alice']);

                await expectRefusalAsync(createClient('Ivo'), 'join', { tableId: eventId }, 400, 'This table is full.');
                await expectRefusalAsync(friends[0], 'begin', { eventId }, 400, 'Only Alice can start.');
                expect((await doAsync(host, 'begin', { eventId })).opponents.some(({ isBot }) => isBot)).toBeFalse();
                expect((await stateAsync(friends[6])).boosters.length).toBe(6);
            });

            it('refuse a second person of the same name, and a table that is gone', async function () {
                const host = createClient('Alice');
                const tableId = await openTableAsync('draft', host);
                const other = createClient('alice');
                await expectRefusalAsync(other, 'join', { tableId }, 400, /already called alice/);
                await doAsync(host, 'leave', { eventId: tableId });
                await expectRefusalAsync(other, 'join', { tableId }, 404, /gone/);
            });

            it('draft together, everyone waiting for the last to pick', async function () {
                const [alice, ben] = ['Alice', 'Ben'].map(createClient);
                const eventId = await openTableAsync('draft', alice, ben);
                const started = await doAsync(alice, 'begin', { eventId });
                expect(started.opponents.filter(({ isBot }) => isBot).length).toBe(6);
                expect(seatNamed(started, 'Ben').isPicking).toBeTrue();

                const picked = await doAsync(alice, 'pick', { eventId, pickNumber: 0, cardId: started.draft.pack[0].id });
                expect(picked.draft.pickNumber).toBe(0);
                expect(picked.draft.pack).toEqual([]);
                const bensView = await stateAsync(ben);
                expect(seatNamed(bensView, 'Alice').isPicking).toBeFalse();
                await doAsync(ben, 'pick', { eventId, pickNumber: 0, cardId: bensView.draft.pack[0].id });
                expect((await stateAsync(alice)).draft.pickNumber).toBe(1);

                // each sees the other's leaders, from their own side of the table
                const alicesView = await draftToTheEndAsync(alice, ben);
                const bens = await stateAsync(ben);
                expect(seatNamed(alicesView, 'Ben').leaders).toEqual(bens.pool.leaders);
                expect(seatNamed(bens, 'Alice').leaders).toEqual(alicesView.pool.leaders);
                expect((seatNamed(alicesView, 'Ben').seat + seatNamed(bens, 'Alice').seat) % 8).toBe(0);
            });

            it('let a bot pick for someone who is away, until they take their seat back', async function () {
                const [alice, ben] = ['Alice', 'Ben'].map(createClient);
                const eventId = await openTableAsync('draft', alice, ben);
                const started = await doAsync(alice, 'begin', { eventId });
                const { seat } = seatNamed(started, 'Ben');
                await expectRefusalAsync(alice, 'let-bot-pick', { eventId, seat, on: true }, 400, /Ben is here/);

                await contextRef.harness.clock.advanceAsync(awayAfterMs + 1);
                expect(seatNamed(await stateAsync(alice), 'Ben').presence).toBe('away');
                await doAsync(alice, 'pick', { eventId, pickNumber: 0, cardId: started.draft.pack[0].id });
                const goingOn = await doAsync(alice, 'let-bot-pick', { eventId, seat, on: true });
                expect(goingOn.draft.pickNumber).toBe(1);
                expect(seatNamed(goingOn, 'Ben').letsBotPick).toBeTrue();

                const back = await stateAsync(ben);
                expect(back.letsBotPick).toBeTrue();
                expect(back.pool.leaders.length).toBe(1);
                expect(back.draft.pack).toEqual([]);
                const picking = await doAsync(ben, 'let-bot-pick', { eventId, seat: 0, on: false });
                expect(picking.draft.pack.length).toBe(2);
            });

            it('put a bot in the place of someone who leaves, with the cards they have', async function () {
                const [alice, ben] = ['Alice', 'Ben'].map(createClient);
                const eventId = await openTableAsync('draft', alice, ben);
                const started = await doAsync(alice, 'begin', { eventId });
                await doAsync(ben, 'pick', { eventId, pickNumber: 0, cardId: (await stateAsync(ben)).draft.pack[0].id });
                const { seat } = seatNamed(started, 'Ben');

                expect(await doAsync(ben, 'leave', { eventId })).toBeNull();
                const after = await doAsync(alice, 'pick', { eventId, pickNumber: 0, cardId: started.draft.pack[0].id });
                expect(after.draft.pickNumber).toBe(1);
                expect(after.opponents[seat - 1].isBot).toBeTrue();
                expect(after.opponents[seat - 1].leaders.length).toBe(1);
                await expectRefusalAsync(ben, 'join', { tableId: eventId }, 400, /started already/);
                await draftToTheEndAsync(alice);
            });

            it('have the first who is here start in place of a host who is away', async function () {
                const [alice, ben] = ['Alice', 'Ben'].map(createClient);
                const eventId = await openTableAsync('sealed', alice, ben);
                await contextRef.harness.clock.advanceAsync(awayAfterMs + 1);
                expect((await stateAsync(ben)).isHost).toBeTrue();
                expect((await doAsync(ben, 'begin', { eventId })).isStarted).toBeTrue();
            });

            it('seat someone who comes late to Sealed in place of a bot', async function () {
                const [alice, ben] = ['Alice', 'Ben'].map(createClient);
                const event = await startAsync(alice, 'sealed');
                const joined = await doAsync(ben, 'join', { tableId: event.id });
                expect(joined.boosters.length).toBe(6);
                expect(joined.opponents.length).toBe(7);
                const after = await stateAsync(alice);
                expect(seatNamed(after, 'Ben').isBot).toBeFalse();
                expect(after.boosters).toEqual(event.boosters);
            });
        });

        describe('a game with a friend', function () {
            it('starts once both are there, and counts for both', async function () {
                const [alice, ben] = ['Alice', 'Ben'].map(createClient);
                const eventId = await playEachOtherAsync(alice, ben);
                expect((await stateAsync(alice)).game).toEqual({ opponent: 'Ben', isNew: true });
                expect(seatNamed(await stateAsync(alice), 'Ben').challenge).toBeNull();

                await ben.connectAsync();
                expect(ben.lobbyState.gameOngoing).toBeFalse();
                await alice.connectAsync();
                expect(ben.lobbyState.gameOngoing).toBeTrue();
                expect(Object.keys(alice.gameState.players).length).toBe(2);
                expect(seatNamed(await stateAsync(alice), 'Ben').presence).toBe('playing');

                await ben.concedeAsync();
                const [alicesView, bensView] = [await stateAsync(alice), await stateAsync(ben)];
                expect([alicesView.wins, alicesView.losses, seatNamed(alicesView, 'Ben').won]).toEqual([1, 0, 1]);
                expect([bensView.wins, bensView.losses, seatNamed(bensView, 'Alice').lost]).toEqual([0, 1, 1]);

                // both go back to their decks, and play again
                await alice.manualDisconnectAsync();
                await ben.manualDisconnectAsync();
                await doAsync(ben, 'challenge', { eventId, seat: seatNamed(bensView, 'Alice').seat, deck: await suggestAsync(ben, eventId) });
                await doAsync(alice, 'challenge', { eventId, seat: seatNamed(alicesView, 'Ben').seat, deck: await suggestAsync(alice, eventId) });
                await alice.connectAsync();
                await ben.connectAsync();
                expect(ben.lobbyState.gameOngoing).toBeTrue();
            });

            it('is over for someone whose friend never comes to it', async function () {
                const [alice, ben] = ['Alice', 'Ben'].map(createClient);
                await playEachOtherAsync(alice, ben);
                await ben.connectAsync();
                await contextRef.harness.clock.advanceAsync(Lobby.OwnerConnectWindowMs);
                expect(ben.lobbyState.users.map(({ username }) => username)).toEqual(['Ben']);
                expect((await stateAsync(alice)).game).toBeNull();
            });

            it('can be turned down, or taken back', async function () {
                const [alice, ben] = ['Alice', 'Ben'].map(createClient);
                const eventId = await openTableAsync('sealed', alice, ben);
                const { seat } = seatNamed(await doAsync(alice, 'begin', { eventId }), 'Ben');
                const deck = await suggestAsync(alice, eventId);
                const alicesSeat = seatNamed(await stateAsync(ben), 'Alice').seat;

                expect(seatNamed(await doAsync(alice, 'challenge', { eventId, seat, deck }), 'Ben').challenge).toBe('sent');
                await doAsync(ben, 'end-challenge', { eventId, seat: alicesSeat });
                const turnedDown = await doAsync(alice, 'challenge', { eventId, seat, deck, isUpdate: true });
                expect(seatNamed(turnedDown, 'Ben').challenge).withContext('a change of deck does not ask again')
                    .toBeNull();

                await doAsync(alice, 'challenge', { eventId, seat, deck });
                await doAsync(alice, 'end-challenge', { eventId, seat });
                expect(seatNamed(await stateAsync(ben), 'Alice').challenge).toBeNull();
            });

            it('is played with the deck the friend has when it is accepted', async function () {
                const [alice, ben] = ['Alice', 'Ben'].map(createClient);
                const eventId = await openTableAsync('sealed', alice, ben);
                const { seat, ...rest } = seatNamed(await doAsync(alice, 'begin', { eventId }), 'Ben');
                expect(rest.isBot).toBeFalse();
                const { pool } = await stateAsync(alice);
                const deck = await suggestAsync(alice, eventId);
                await doAsync(alice, 'challenge', { eventId, seat, deck });
                const otherBase = pool.bases.find(({ id }) => id !== deck.base);
                await doAsync(alice, 'challenge', { eventId, seat, deck: { ...deck, base: otherBase.id }, isUpdate: true });

                await doAsync(ben, 'challenge', { eventId, seat: seatNamed(await stateAsync(ben), 'Alice').seat, deck: await suggestAsync(ben, eventId) });
                await alice.connectAsync();
                await ben.connectAsync();
                expect(alice.gameState.players[alice.id].base.name).toBe(otherBase.title);
            });

            it('has to wait while the friend who asked plays another', async function () {
                const [alice, ben, cleo] = ['Alice', 'Ben', 'Cleo'].map(createClient);
                const eventId = await openTableAsync('sealed', alice, ben, cleo);
                const started = await doAsync(alice, 'begin', { eventId });
                const deck = await suggestAsync(alice, eventId);
                await doAsync(alice, 'challenge', { eventId, seat: seatNamed(started, 'Ben').seat, deck });
                await doAsync(cleo, 'challenge', { eventId, seat: seatNamed(await stateAsync(cleo), 'Alice').seat, deck: await suggestAsync(cleo, eventId) });

                // a game with a bot takes back what she asked Ben, and leaves what Cleo asked her
                await doAsync(alice, 'play', { eventId, deck, opponentSeat: started.opponents.find(({ isBot }) => isBot).seat, strategy: 'random' });
                await alice.connectAsync();
                expect(seatNamed(await stateAsync(ben), 'Alice').challenge).toBeNull();
                expect(seatNamed(await stateAsync(alice), 'Cleo').challenge).toBe('received');

                await doAsync(ben, 'challenge', { eventId, seat: seatNamed(await stateAsync(ben), 'Alice').seat, deck: await suggestAsync(ben, eventId) });
                await alice.manualDisconnectAsync();
                await doAsync(alice, 'challenge', { eventId, seat: seatNamed(started, 'Cleo').seat, deck });
                expect((await stateAsync(alice)).game.opponent).toBe('Cleo');
                await cleo.connectAsync();
                await alice.connectAsync();
                expect(cleo.lobbyState.gameOngoing).toBeTrue();
            });

            it('is asked for only of a person', async function () {
                const alice = createClient('Alice');
                const { id: eventId } = await startAsync(alice, 'sealed');
                const deck = await suggestAsync(alice, eventId);
                await expectRefusalAsync(alice, 'challenge', { eventId, seat: 1, deck }, 400, /no need to ask/);
                await expectRefusalAsync(alice, 'challenge', { eventId, seat: 9, deck }, 400, /no such seat/);
            });
        });
    }, { config: { botsEnabled: true, allowAnonymousNicknames: true } });

    describe('on a server without bots', function () {
        serverIntegration(function (contextRef) {
            it('are refused', async function () {
                const player = contextRef.harness.createClient();
                expect((await post(player, 'start', { kind: 'sealed', set: 'hmw' })).status).toBe(403);
            });
        });
    });
});
