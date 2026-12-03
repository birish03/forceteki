import { CardPool, GamesToWinMode, RematchMode, SwuGameFormat } from '../../../../server/game/core/Constants';
import { PromptType } from '../../../../server/game/core/gameSteps/PromptInterfaces';
import { LobbyBotDriver } from '../../../../server/game/bots/LobbyBots';
import { CommandRejectionReason } from '../../../../server/gamenode/SocketCommands';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { ServerTestHarness } from '../../../helpers/server/ServerTestHarness';
import type { TestClient } from '../../../helpers/server/TestClient';

const twinSunsBestOfOne = { format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited, gamesToWinMode: GamesToWinMode.BestOfOne };

/**
 * Track B, B3: on a server with bots (`BOTS_ENABLED`), the owner of a private Twin Suns lobby fills empty seats with
 * bots, which play their seats in the lobby's games. A bot has no socket: it reads its prompt in the engine and answers
 * as a player's client would, a moment after each new state (`LobbyBotDriver`).
 */
describe('Bots', function () {
    const twinSunsDeck = (harness: ServerTestHarness) => harness.decklists.validDecklist({ format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited });

    /** A private Twin Suns lobby, with a bot added for each strategy named */
    async function lobbyWithBotsAsync(harness: ServerTestHarness, ...strategies: string[]): Promise<TestClient> {
        const owner = await harness.openLobbyAsync({}, { config: twinSunsBestOfOne, deck: twinSunsDeck(harness), isPrivate: true });
        for (const strategy of strategies) {
            await owner.addBotAsync(strategy);
        }
        expect(owner.rejections).toEqual([]);
        return owner;
    }

    /** That lobby's game, started by its owner */
    async function gameWithBotsAsync(harness: ServerTestHarness, ...strategies: string[]): Promise<TestClient> {
        const owner = await lobbyWithBotsAsync(harness, ...strategies);
        await owner.setReadyStatusAsync(true);
        await owner.startGameAsync();
        return owner;
    }

    const botsIn = (client: TestClient): any[] => client.lobbyState.users.filter((user) => user.isBot);

    /** How many game states the client has been sent: one more after each move */
    const statesSent = (client: TestClient): number => client.receivedEvents('gamestate').length;

    /**
     * Lets the bots move until none of them has anything to do, a bot move at a time, and returns how many moves they made.
     * Each bot move sends everyone a new state, so a step that sends none means the bots are waiting on a person.
     */
    async function letBotsPlayAsync(harness: ServerTestHarness, client: TestClient, maxMoves = 300): Promise<number> {
        for (let moves = 0; moves < maxMoves; moves++) {
            const before = statesSent(client);
            await harness.clock.advanceAsync(LobbyBotDriver.MoveDelayMs);
            if (statesSent(client) === before) {
                return moves;
            }
        }
        throw new Error(`the bots were still moving after ${maxMoves} moves`);
    }

    serverIntegration(function (contextRef) {
        it('fill the empty seats of a private Twin Suns lobby: everyone sees them, ready, with a deck', async function () {
            const owner = await lobbyWithBotsAsync(contextRef.harness);
            const guest = contextRef.harness.createClient();
            await guest.connectAsync({ lobbyId: owner.lobbyId });
            expect(guest.lobbyState.botsAllowed).toBeTrue();

            await owner.addBotAsync('rules');
            await owner.addBotAsync('random');

            for (const client of [owner, guest]) {
                const bots = botsIn(client);
                expect(bots.map((bot) => [bot.username, bot.botStrategy, bot.ready])).withContext(client.id)
                    .toEqual([['IG-88 (bot)', 'rules', true], ['4-LOM (bot)', 'random', true]]);
                for (const bot of bots) {
                    expect(bot.deck.leader?.id).withContext(bot.username)
                        .toBeDefined();
                    expect(bot.deck.secondLeader?.id).withContext(bot.username)
                        .toBeDefined();
                    expect(bot.deck.base?.id).withContext(bot.username)
                        .toBeDefined();
                }
            }
            expect(guest.lobbyChat.map((entry) => entry.text)).toEqual(jasmine.arrayContaining(['IG-88 (bot) has joined the lobby', '4-LOM (bot) has joined the lobby']));
        });

        it('are taken out of the lobby by its owner', async function () {
            const owner = await lobbyWithBotsAsync(contextRef.harness, 'rules', 'rules');
            const [first, second] = botsIn(owner);

            await owner.removeBotAsync(first.id);

            expect(botsIn(owner).map((bot) => bot.id)).toEqual([second.id]);
            expect(owner.lobbyChat.map((entry) => entry.text)).toContain('IG-88 (bot) has left the lobby');

            // the next bot takes the first name that is free again
            await owner.addBotAsync('random');
            expect(botsIn(owner).map((bot) => bot.username)).toEqual(['4-LOM (bot)', 'IG-88 (bot)']);
        });

        it('play their seats in the lobby\'s game, a move at a time and a moment apart, until the person has something to do', async function () {
            const harness = contextRef.harness;
            const owner = await gameWithBotsAsync(harness, 'rules', 'random');
            const bots = botsIn(owner).map((bot) => bot.id);

            // the initiative is chosen by one player; when that is a bot, it is the bots' first move
            if (owner.prompt.promptType === PromptType.Initiative) {
                await owner.clickButtonAsync('Yourself');
            }

            // a bot moves only once the delay has passed, and one at a time: here each bot has its mulligan to answer
            const before = statesSent(owner);
            await harness.clock.advanceAsync(LobbyBotDriver.MoveDelayMs - 1);
            expect(statesSent(owner)).toBe(before);
            await harness.clock.advanceAsync(1);
            expect(statesSent(owner)).toBe(before + 1);

            await letBotsPlayAsync(harness, owner);
            await owner.clickButtonAsync('Keep');
            await letBotsPlayAsync(harness, owner);
            for (const card of owner.hand.slice(0, 2)) {
                await owner.clickCardAsync(card.uuid);
            }
            await owner.clickButtonAsync('Confirm Resources');

            // the bots resource their cards, and take their actions when the initiative is theirs, until the person's turn
            await letBotsPlayAsync(harness, owner);
            expect(owner.gameState.phase).toBe('action');
            expect(owner.prompt.promptType).toBe(PromptType.ActionWindow);
            for (const bot of bots) {
                expect(owner.gameState.players[bot].cardPiles.resources.length).withContext(bot)
                    .toBe(2);
            }
        });

        it('accept a rematch at once when the person asking for it is the only one at the table', async function () {
            const harness = contextRef.harness;
            const owner = await gameWithBotsAsync(harness, 'rules', 'rules');
            await owner.concedeAsync();
            await letBotsPlayAsync(harness, owner);

            await owner.requestRematchAsync(RematchMode.Regular);

            expect(owner.lobbyState.gameOngoing).toBeFalse();
            expect(owner.lobbyState.rematchRequest).toBeNull();
            expect(owner.lobbyState.users.map((user) => [user.username, user.ready])).toEqual([
                [owner.username, false],
                ['IG-88 (bot)', true],
                ['4-LOM (bot)', true],
            ]);
        });

        it('leave with the last person, ending the game', async function () {
            const harness = contextRef.harness;
            const owner = await gameWithBotsAsync(harness, 'rules', 'rules');

            await owner.manualDisconnectAsync();

            // what no client can see: the server lets the lobby go, with its game and bots, even though bots are still in
            // it (that the bots stop with the game is LobbyBotDriver.spec.ts)
            expect(harness.server.lobbyCount).toBe(0);
        });

        describe('are refused', function () {
            interface IRefusal {
                sent: string;
                reason: CommandRejectionReason;
                setUpAsync: (harness: ServerTestHarness) => Promise<{ sender: TestClient; owner: TestClient }>;
                sendAsync: (sender: TestClient, owner: TestClient) => Promise<void>;
            }

            const refusals: IRefusal[] = [
                {
                    sent: 'to anyone but the lobby\'s owner',
                    reason: CommandRejectionReason.NotAllowed,
                    setUpAsync: async (harness) => {
                        const owner = await lobbyWithBotsAsync(harness);
                        const guest = harness.createClient();
                        await guest.connectAsync({ lobbyId: owner.lobbyId });
                        return { sender: guest, owner };
                    },
                    sendAsync: (sender) => sender.addBotAsync('rules'),
                },
                {
                    sent: 'in a private Premier lobby',
                    reason: CommandRejectionReason.NotAllowed,
                    setUpAsync: async (harness) => {
                        const { owner } = await harness.createLobbyWithGuestAsync({}, {}, { isPrivate: true });
                        return { sender: owner, owner };
                    },
                    sendAsync: (sender) => sender.addBotAsync('rules'),
                },
                {
                    sent: 'in a public Twin Suns lobby',
                    reason: CommandRejectionReason.NotAllowed,
                    setUpAsync: async (harness) => {
                        const owner = await harness.openLobbyAsync({}, { config: twinSunsBestOfOne, deck: twinSunsDeck(harness), isPrivate: false });
                        return { sender: owner, owner };
                    },
                    sendAsync: (sender) => sender.addBotAsync('rules'),
                },
                {
                    sent: 'with a strategy there is no bot for',
                    reason: CommandRejectionReason.InvalidArguments,
                    setUpAsync: async (harness) => {
                        const owner = await lobbyWithBotsAsync(harness);
                        return { sender: owner, owner };
                    },
                    sendAsync: (sender) => sender.addBotAsync('grandmaster'),
                },
                {
                    sent: 'when every seat is taken',
                    reason: CommandRejectionReason.NotAllowed,
                    setUpAsync: async (harness) => {
                        const owner = await lobbyWithBotsAsync(harness, 'rules', 'rules', 'rules');
                        return { sender: owner, owner };
                    },
                    sendAsync: (sender) => sender.addBotAsync('rules'),
                },
                {
                    sent: 'during a game',
                    reason: CommandRejectionReason.NotAllowed,
                    setUpAsync: async (harness) => {
                        const owner = await gameWithBotsAsync(harness, 'rules', 'rules');
                        return { sender: owner, owner };
                    },
                    sendAsync: (sender) => sender.addBotAsync('rules'),
                },
                {
                    sent: 'taking out a person rather than a bot',
                    reason: CommandRejectionReason.InvalidArguments,
                    setUpAsync: async (harness) => {
                        const owner = await lobbyWithBotsAsync(harness);
                        const guest = harness.createClient();
                        await guest.connectAsync({ lobbyId: owner.lobbyId });
                        return { sender: owner, owner };
                    },
                    sendAsync: (sender) => sender.removeBotAsync(sender.lobbyState.users.find((user) => user.id !== sender.id).id),
                },
                {
                    sent: 'taking out a bot during a game',
                    reason: CommandRejectionReason.NotAllowed,
                    setUpAsync: async (harness) => {
                        const owner = await gameWithBotsAsync(harness, 'rules', 'rules');
                        return { sender: owner, owner };
                    },
                    sendAsync: (sender) => sender.removeBotAsync(botsIn(sender)[0].id),
                },
            ];

            for (const refusal of refusals) {
                it(refusal.sent, async function () {
                    const { sender, owner } = await refusal.setUpAsync(contextRef.harness);
                    const usersBefore = owner.lobbyState.users.map((user) => user.id);

                    await refusal.sendAsync(sender, owner);

                    expect(sender.rejections.map((rejection) => rejection.reason)).toEqual([refusal.reason]);
                    expect(owner.lobbyState.users.map((user) => user.id)).toEqual(usersBefore);
                });
            }
        });
    }, { config: { botsEnabled: true } });
});
