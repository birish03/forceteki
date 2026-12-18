import { LobbyBotDriver } from '../../../../server/game/bots/LobbyBots';
import { DEFAULT_HARD_LOOK_AHEAD, DEFAULT_HARD_MAX_THINK_MS, DEFAULT_HARD_MAX_TRIES } from '../../../../server/game/bots/strategies/HardStrategy';
import { CommandRejectionReason, LobbyCommand } from '../../../../server/gamenode/SocketCommands';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { ServerTestHarness } from '../../../helpers/server/ServerTestHarness';
import type { TestClient } from '../../../helpers/server/TestClient';

/**
 * Development: a game of bots that one signed-in person watches (`POST /api/start-bot-game`, the client's Test tab). The
 * watcher is a spectator who sees every hand and resource, and may pause the bots, have them make one move at a time,
 * and change how long they wait between moves, how long Hard thinks and how far it looks ahead (`setBotWatch`, `stepBots`;
 * `BotWatch.ts`).
 */
describe('BotWatch', function () {
    /** The lobby of the game of bots each watcher started */
    const lobbyIds = new Map<TestClient, string>();

    /** A game of bots playing these strategies, and its watcher, connected to it as a spectator */
    async function watchAsync(harness: ServerTestHarness, strategies: string[], teams = false): Promise<TestClient> {
        const watcher = harness.createClient({ authenticated: true });
        const response = await watcher.startBotGameAsync(strategies, teams);
        expect(response.status).toBe(200);
        lobbyIds.set(watcher, response.body.lobbyId);
        await watcher.connectAsync({ spectator: true });
        return watcher;
    }

    /** Hard's thinking budget unless the watcher changes it */
    const defaultBudget = { maxTries: DEFAULT_HARD_MAX_TRIES, maxThinkMs: DEFAULT_HARD_MAX_THINK_MS, lookAhead: DEFAULT_HARD_LOOK_AHEAD };

    /** How many game states the client has been sent */
    const statesSent = (client: TestClient): number => client.receivedEvents('gamestate').length;

    /** The game log's lines as plain text */
    const logText = (client: TestClient): string[] => client.gameChat.map((entry) => entry.text);

    /** Lets the clock run for this many of the bots' moves */
    const letBotsMoveAsync = (harness: ServerTestHarness, moves: number) => harness.clock.advanceAsync(LobbyBotDriver.MoveDelayMs * moves);

    serverIntegration(function (contextRef) {
        it('starts a game of bots, one a seat, for a signed-in user to watch as a spectator', async function () {
            const watcher = await watchAsync(contextRef.harness, ['rules', 'random', 'hard']);

            const botWatch = watcher.gameState.botWatch;
            expect(botWatch.seats.map((seat) => [seat.seatId, seat.strategy])).toEqual([['player-1', 'rules'], ['player-2', 'random'], ['player-3', 'hard']]);
            expect(botWatch.seats.map((seat) => seat.name)).toEqual(['IG-88 (bot)', '4-LOM (bot)', 'R5-D4 (bot)']);
            expect(botWatch.paused).toBeFalse();
            expect(botWatch.moveDelayMs).toBe(LobbyBotDriver.MoveDelayMs);
            expect(botWatch.thinkingBudget).toEqual(defaultBudget);
            expect(Object.keys(watcher.gameState.players)).toEqual(['player-1', 'player-2', 'player-3']);
        });

        it('plays 2v2 with teams: the first and third seats against the second and fourth', async function () {
            const watcher = await watchAsync(contextRef.harness, ['rules', 'rules', 'rules', 'rules'], true);

            expect(watcher.gameState.teams).toEqual([['player-1', 'player-3'], ['player-2', 'player-4']]);
        });

        it('shows the watcher every player\'s hand and resources, which another spectator does not see', async function () {
            const harness = contextRef.harness;
            const watcher = await watchAsync(harness, ['rules', 'rules', 'rules']);
            // through their mulligans and resources (the bots play at random, so they may get further)
            await letBotsMoveAsync(harness, 30);

            for (const [seat, player] of Object.entries<any>(watcher.gameState.players)) {
                const { hand, resources } = player.cardPiles;
                expect(hand.length).withContext(seat)
                    .toBeGreaterThan(0);
                expect(resources.length).withContext(seat)
                    .toBeGreaterThanOrEqual(2);
                for (const card of [...hand, ...resources]) {
                    expect(card.name).withContext(`${seat}'s card`)
                        .toBeDefined();
                }
            }
            expect(watcher.gameState.botWatch).toBeDefined();

            const other = harness.createClient({ authenticated: true });
            expect((await other.spectateGameAsync(lobbyIds.get(watcher))).status).toBe(200);
            await other.connectAsync({ spectator: true });
            for (const [seat, player] of Object.entries<any>(other.gameState.players)) {
                for (const card of [...player.cardPiles.hand, ...player.cardPiles.resources]) {
                    expect(card.name).withContext(`${seat}'s card, to another spectator`)
                        .toBeUndefined();
                }
            }
            expect(other.gameState.botWatch).toBeUndefined();
        });

        it('waits for the watcher before the bots\' first move', async function () {
            const harness = contextRef.harness;
            const watcher = harness.createClient({ authenticated: true });
            expect((await watcher.startBotGameAsync(['rules', 'rules', 'rules'])).status).toBe(200);
            await letBotsMoveAsync(harness, 10);

            await watcher.connectAsync({ spectator: true });

            expect(logText(watcher).some((line) => line.includes('will keep their hand'))).toBeFalse();
            await letBotsMoveAsync(harness, 10);
            expect(logText(watcher).some((line) => line.includes('will keep their hand'))).toBeTrue();
        });

        it('pauses the bots, has one move at a time while paused, and lets them play on when resumed', async function () {
            const harness = contextRef.harness;
            const watcher = await watchAsync(harness, ['rules', 'rules', 'rules']);

            await watcher.setBotWatchAsync({ paused: true });
            expect(watcher.gameState.botWatch.paused).toBeTrue();
            const paused = statesSent(watcher);
            await letBotsMoveAsync(harness, 10);
            expect(statesSent(watcher)).toBe(paused);

            // the step's move starts at once
            await watcher.stepBotsAsync();
            await harness.clock.advanceAsync(1);
            expect(statesSent(watcher)).toBe(paused + 1);
            await letBotsMoveAsync(harness, 10);
            expect(statesSent(watcher)).toBe(paused + 1);

            await watcher.setBotWatchAsync({ paused: false });
            await letBotsMoveAsync(harness, 3);
            expect(statesSent(watcher)).toBeGreaterThan(paused + 3);
            expect(watcher.rejections).toEqual([]);
        });

        it('changes how long the bots wait between moves, and Hard\'s time, tries and look-ahead', async function () {
            const harness = contextRef.harness;
            const watcher = await watchAsync(harness, ['hard', 'rules', 'rules']);

            await watcher.setBotWatchAsync({ moveDelayMs: 3000, maxThinkMs: 5000, maxTries: 100, lookAhead: 4 });

            expect(watcher.gameState.botWatch.moveDelayMs).toBe(3000);
            expect(watcher.gameState.botWatch.thinkingBudget).toEqual({ maxTries: 100, maxThinkMs: 5000, lookAhead: 4 });

            // one setting at a time leaves the others
            await watcher.setBotWatchAsync({ lookAhead: 0 });
            expect(watcher.gameState.botWatch.thinkingBudget).toEqual({ maxTries: 100, maxThinkMs: 5000, lookAhead: 0 });
            // the next move waits for the new delay
            const before = statesSent(watcher);
            await harness.clock.advanceAsync(2999);
            expect(statesSent(watcher)).toBe(before);
            await harness.clock.advanceAsync(1);
            expect(statesSent(watcher)).toBe(before + 1);
        });

        it('tells the watcher which bot is thinking while Hard thinks about its action, and when it is done', async function () {
            const harness = contextRef.harness;
            const watcher = await watchAsync(harness, ['hard', 'rules', 'rules']);
            await watcher.setBotWatchAsync({ moveDelayMs: 0 });

            const thinkingSeats = () => watcher.receivedEvents('gamestate').map((event) => event.args[0].botWatch?.thinkingSeat ?? null);
            for (let step = 0; step < 2000 && !thinkingSeats().includes('player-1'); step++) {
                await harness.clock.advanceAsync(10);
            }
            expect(thinkingSeats()).toContain('player-1');
            expect(watcher.gameState.phase).toBe('action');

            // once it has moved, nobody is thinking
            for (let step = 0; step < 2000 && watcher.gameState.botWatch.thinkingSeat != null; step++) {
                await harness.clock.advanceAsync(10);
            }
            expect(watcher.gameState.botWatch.thinkingSeat).toBeNull();
        });

        it('refuses settings out of range or unknown, and a step while the bots are not paused, changing nothing', async function () {
            const harness = contextRef.harness;
            const watcher = await watchAsync(harness, ['hard', 'rules', 'rules']);

            await watcher.setBotWatchAsync({ moveDelayMs: -1 });
            await watcher.setBotWatchAsync({ maxThinkMs: 1e9 });
            await watcher.setBotWatchAsync({ maxTries: 2.5 });
            await watcher.setBotWatchAsync({ lookAhead: 11 });
            await watcher.setBotWatchAsync({ paused: 'yes' });
            await watcher.setBotWatchAsync({ speed: 2 });
            await watcher.setBotWatchAsync({});
            await watcher.stepBotsAsync();

            expect(watcher.rejections).toEqual([
                ...Array(7).fill({ command: LobbyCommand.SetBotWatch, reason: CommandRejectionReason.InvalidArguments }),
                { command: LobbyCommand.StepBots, reason: CommandRejectionReason.NotAllowed },
            ]);
            expect(watcher.gameState.botWatch.paused).toBeFalse();
            expect(watcher.gameState.botWatch.moveDelayMs).toBe(LobbyBotDriver.MoveDelayMs);
            expect(watcher.gameState.botWatch.thinkingBudget).toEqual(defaultBudget);
        });

        it('lets only the watcher control the bots: a player in an ordinary lobby is refused', async function () {
            const harness = contextRef.harness;
            const { owner } = await harness.startLiveGameAsync();

            await owner.setBotWatchAsync({ paused: true });
            await owner.stepBotsAsync();

            expect(owner.rejections).toEqual([
                { command: LobbyCommand.SetBotWatch, reason: CommandRejectionReason.NotAllowed },
                { command: LobbyCommand.StepBots, reason: CommandRejectionReason.NotAllowed },
            ]);
            expect(owner.gameState.botWatch).toBeUndefined();
        });

        it('refuses a request that is not a game of bots, and an anonymous user', async function () {
            const harness = contextRef.harness;
            const watcher = harness.createClient({ authenticated: true });

            for (const [strategies, teams] of [[['rules', 'rules'], false], [['rules', 'rules', 'rules', 'rules', 'rules'], false], [['rules', 'rules', 'expert'], false], [['rules', 'rules', 'rules'], true]] as const) {
                const response = await watcher.startBotGameAsync([...strategies], teams);
                expect(response.status).withContext(strategies.join(',') + (teams ? ' in teams' : ''))
                    .toBe(400);
            }
            const anonymous = harness.createClient();
            expect((await anonymous.startBotGameAsync(['rules', 'rules', 'rules'])).status).toBe(401);
            expect(harness.server.lobbyCount).toBe(0);
        });

        it('goes when its watcher leaves, or loses their connection for good', async function () {
            const harness = contextRef.harness;
            const leaving = await watchAsync(harness, ['rules', 'rules', 'rules']);
            expect(harness.server.lobbyCount).toBe(1);

            await leaving.manualDisconnectAsync();
            expect(harness.server.lobbyCount).toBe(0);

            const dropped = await watchAsync(harness, ['rules', 'rules', 'rules']);
            await dropped.disconnectTransportAsync();
            await harness.clock.advanceAsync(20000);

            // the server's own count: no client can see a lobby that has gone
            expect(harness.server.lobbyCount).toBe(0);
        });

        it('has a Diplomat play as Hard on a server with no model for it', async function () {
            const harness = contextRef.harness;
            const watcher = await watchAsync(harness, ['diplomat', 'rules', 'rules']);

            expect(watcher.gameState.botWatch.seats.map((seat) => [seat.name, seat.strategy, seat.diplomat])).toEqual([
                ['K-2SO (bot)', 'diplomat', undefined], ['IG-88 (bot)', 'rules', undefined], ['4-LOM (bot)', 'rules', undefined],
            ]);
        });
    });

    /** Track L: the Diplomats' model, and what it makes of the table */
    describe('with a model for the Diplomats', function () {
        const llmBots = { endpoint: 'http://model.test/v1', model: 'some-model', timeoutMs: 30000 };

        /** The model's answer to every question: the first seat's Diplomat, P1 at its own table, has this plan */
        const answerWith = (harness: ServerTestHarness, plan: object) => harness.statsHttpClient.setResponse('model.test', {
            status: 200,
            body: { choices: [{ message: { content: JSON.stringify(plan) } }] },
        });
        const plan = {
            read: 'Player 3 is ahead.',
            players: { P2: { why: 'Weakest.', stance: 'ally' }, P3: { why: 'Leads.', stance: 'target' } },
            protect: [],
            focus: [],
            play: [],
            hold: [],
        };

        /** Lets the bots play until the model has been asked this many questions (its health checks aside) */
        const playUntilAskedAsync = async (harness: ServerTestHarness, times: number) => {
            const asked = () => harness.statsHttpClient.requestsTo('model.test/v1/chat/completions').length;
            for (let step = 0; step < 2000 && asked() < times; step++) {
                await harness.clock.advanceAsync(100);
            }
            expect(asked()).toBeGreaterThanOrEqual(times);
            await harness.clock.advanceAsync(1);
        };

        serverIntegration(function (contextRef) {
            it('shows the watcher each Diplomat\'s plan, with players by seat', async function () {
                const harness = contextRef.harness;
                answerWith(harness, plan);
                const watcher = await watchAsync(harness, ['diplomat', 'rules', 'rules']);
                expect(watcher.gameState.botWatch.seats[0].diplomat).toEqual({ persona: 'k2so', planning: false, failure: null, plan: null, deals: [] });

                await playUntilAskedAsync(harness, 1);

                const [diplomat, ...others] = watcher.gameState.botWatch.seats;
                expect(diplomat.diplomat).toEqual({
                    persona: 'k2so',
                    planning: false,
                    failure: null,
                    plan: jasmine.objectContaining({
                        round: 1,
                        read: 'Player 3 is ahead.',
                        players: [{ seatId: 'player-2', stance: 'ally', why: 'Weakest.' }, { seatId: 'player-3', stance: 'target', why: 'Leads.' }],
                        focus: [],
                        // there is nobody to make a deal with in a game of bots
                        proposal: null,
                    }),
                    deals: [],
                });
                expect(others.map((seat) => seat.diplomat)).toEqual([undefined, undefined]);
            });

            it('plays on when the model is away, and tells the watcher why there is no plan', async function () {
                const harness = contextRef.harness;
                harness.statsHttpClient.setResponse('model.test', { networkError: true });
                const watcher = await watchAsync(harness, ['diplomat', 'rules', 'rules']);

                await playUntilAskedAsync(harness, 2);

                expect(watcher.gameState.botWatch.seats[0].diplomat.plan).toBeNull();
                expect(watcher.gameState.botWatch.seats[0].diplomat.failure).toContain('unreachable');
            });

            it('seats Diplomats under their personas\' names, which no other bot takes', async function () {
                const watcher = await watchAsync(contextRef.harness, ['rules', 'diplomat', 'diplomat', 'diplomat']);

                expect(watcher.gameState.botWatch.seats.map((seat) => seat.name)).toEqual(['4-LOM (bot)', 'K-2SO (bot)', 'IG-88 (bot)', 'L3-37 (bot)']);
            });
        }, { config: { llmBots } });
    });
});
