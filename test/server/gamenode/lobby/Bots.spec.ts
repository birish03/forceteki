import { CardPool, RematchMode, SwuGameFormat } from '../../../../server/game/core/Constants';
import { PromptType } from '../../../../server/game/core/gameSteps/PromptInterfaces';
import { LobbyBotDriver } from '../../../../server/game/bots/LobbyBots';
import { DEFAULT_HARD_MAX_THINK_MS } from '../../../../server/game/bots/strategies/HardStrategy';
import { BotDeckChangeRefusal } from '../../../../server/gamenode/Lobby';
import { CommandRejectionReason, LobbyCommand, LobbySettingKeys } from '../../../../server/gamenode/SocketCommands';
import { InOrderStepMs } from '../../../../server/gamenode/SlowMode';
import { DeckValidationFailureReason } from '../../../../server/utils/deck/DeckInterfaces';
import { LLM_HEALTH_CHECK_INTERVAL_MS } from '../../../../server/utils/llm/LlmClient';
import { twinSunsBestOfOne } from '../../../helpers/server/MatchConfigs';
import { serverIntegration } from '../../../helpers/server/ServerIntegrationHelper';
import type { ServerTestHarness } from '../../../helpers/server/ServerTestHarness';
import type { ITestClientOptions, TestClient } from '../../../helpers/server/TestClient';

/**
 * Track B, B3: on a server with bots (`BOTS_ENABLED`), the owner of a private Twin Suns lobby fills empty seats with
 * bots, which play their seats in the lobby's games. A bot has no socket: it reads its prompt in the engine and answers
 * as a player's client would, a moment after each new state (`LobbyBotDriver`).
 */
describe('Bots', function () {
    const twinSunsDeck = (harness: ServerTestHarness) => harness.decklists.validDecklist({ format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited });

    /** A private Twin Suns lobby, with a bot added for each strategy named; its owner is anonymous unless `ownerOptions` say */
    async function lobbyWithBotsForAsync(harness: ServerTestHarness, ownerOptions: ITestClientOptions, strategies: string[]): Promise<TestClient> {
        const owner = await harness.openLobbyAsync(ownerOptions, { config: twinSunsBestOfOne, deck: twinSunsDeck(harness), isPrivate: true });
        for (const strategy of strategies) {
            await owner.addBotAsync(strategy);
        }
        expect(owner.rejections).toEqual([]);
        return owner;
    }

    const lobbyWithBotsAsync = (harness: ServerTestHarness, ...strategies: string[]) => lobbyWithBotsForAsync(harness, {}, strategies);

    /** That lobby's game, started by its owner */
    async function gameWithBotsForAsync(harness: ServerTestHarness, ownerOptions: ITestClientOptions, strategies: string[]): Promise<TestClient> {
        const owner = await lobbyWithBotsForAsync(harness, ownerOptions, strategies);
        await owner.setReadyStatusAsync(true);
        await owner.startGameAsync();
        return owner;
    }

    const gameWithBotsAsync = (harness: ServerTestHarness, ...strategies: string[]) => gameWithBotsForAsync(harness, {}, strategies);

    const botsIn = (client: TestClient): any[] => client.lobbyState.users.filter((user) => user.isBot);

    /** How many game states the client has been sent: one more after each move */
    const statesSent = (client: TestClient): number => client.receivedEvents('gamestate').length;

    /**
     * Lets the bots move until none of them has anything to do, a bot move at a time, and returns how many moves they made.
     * Each bot move sends everyone a new state, so a step that sends none means the bots are waiting on a person.
     */
    async function letBotsPlayAsync(harness: ServerTestHarness, client: TestClient, stepMs = LobbyBotDriver.MoveDelayMs, maxMoves = 300): Promise<number> {
        for (let moves = 0; moves < maxMoves; moves++) {
            const before = statesSent(client);
            await harness.clock.advanceAsync(stepMs);
            if (statesSent(client) === before) {
                return moves;
            }
        }
        throw new Error(`the bots were still moving after ${maxMoves} moves`);
    }

    /**
     * The person's setup choices (keep the hand, resource two cards), with the bots making theirs in between, until the
     * person's first action, or until the bots' first actions are done if the initiative is theirs
     */
    async function playSetupAsync(harness: ServerTestHarness, owner: TestClient, stepMs = LobbyBotDriver.MoveDelayMs): Promise<void> {
        await letBotsPlayAsync(harness, owner, stepMs);
        await owner.clickButtonAsync('Keep');
        await letBotsPlayAsync(harness, owner, stepMs);
        for (const card of owner.hand.slice(0, 2)) {
            await owner.clickCardAsync(card.uuid);
        }
        await owner.clickButtonAsync('Confirm Resources');
        await letBotsPlayAsync(harness, owner, stepMs);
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

        it('are no Diplomats on a server without a language model for them', async function () {
            const owner = await lobbyWithBotsAsync(contextRef.harness);

            await owner.addBotAsync('diplomat');

            expect(owner.rejections).toEqual([{ command: LobbyCommand.AddBot, reason: CommandRejectionReason.NotAllowed }]);
            expect(owner.lobbyState.diplomatAllowed).toBeFalse();
            expect(botsIn(owner)).toEqual([]);
        });

        it('are asked to move now only by a player of a game with bots, and with nothing else', async function () {
            const harness = contextRef.harness;
            const owner = await lobbyWithBotsAsync(harness, 'rules', 'rules');
            await owner.hurryBotAsync();
            await owner.setReadyStatusAsync(true);
            await owner.startGameAsync();
            await owner.sendLobbyMessageAsync(LobbyCommand.HurryBot, 'IG-88');
            const { owner: person } = await harness.startLiveGameAsync();
            await person.hurryBotAsync();

            expect(owner.rejections).toEqual([
                { command: LobbyCommand.HurryBot, reason: CommandRejectionReason.NoGame },
                { command: LobbyCommand.HurryBot, reason: CommandRejectionReason.InvalidArguments },
            ]);
            expect(person.rejections).toEqual([{ command: LobbyCommand.HurryBot, reason: CommandRejectionReason.NotAllowed }]);
        });

        it('play their seats in the lobby\'s game, a move at a time and a moment apart, until the person has something to do', async function () {
            const harness = contextRef.harness;
            const owner = await gameWithBotsAsync(harness, 'rules', 'random');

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

            // the bots resource their cards, and take their actions when the initiative is theirs, until the person's turn
            await playSetupAsync(harness, owner);
            expect(owner.gameState.phase).toBe('action');
            expect(owner.prompt.promptType).toBe(PromptType.ActionWindow);
            // each resourced two cards in setup (counted from the log: a card played since may have added a resource, as
            // Galactic Escalation does for everyone)
            for (const bot of botsIn(owner)) {
                expect(owner.gameChat.map((entry) => entry.text)).withContext(bot.username)
                    .toContain(`${bot.username} has resourced 2 cards from hand`);
            }
        });

        describe('on Hard', function () {
            // a Hard bot thinks in slices, each a task of the lobby's scheduler, and is done within the time it is given
            const hardMoveMs = LobbyBotDriver.MoveDelayMs + DEFAULT_HARD_MAX_THINK_MS;

            /**
             * Whether a bot is still in the round: it has claimed no counter, so it takes another action after the person.
             * (Holding the initiative from setup is not a claim; `initiativeClaimed` says someone claimed it this round.)
             */
            const aBotIsStillInTheRound = (owner: TestClient): boolean => botsIn(owner).some((bot) => {
                const player = owner.gameState.players[bot.id];
                return !player.hasClaimedPlan && !player.hasClaimedBlast && !(owner.gameState.initiativeClaimed && player.hasInitiative);
            });

            /**
             * A game with two Hard bots, at the person's first action, with a bot still to act after them. The person is
             * signed in, so that they can chat. When the bots went first and both claimed a counter, the person's claim would
             * end the round with no bot left to think, so another game is started (the games are dealt at random).
             */
            async function hardGameAtFirstActionAsync(harness: ServerTestHarness): Promise<TestClient> {
                for (let attempt = 0; attempt < 5; attempt++) {
                    const owner = await gameWithBotsForAsync(harness, { authenticated: true }, ['hard', 'hard']);
                    expect(botsIn(owner).map((bot) => bot.botStrategy)).toEqual(['hard', 'hard']);
                    if (owner.prompt.promptType === PromptType.Initiative) {
                        await owner.clickButtonAsync('Yourself');
                    }
                    await playSetupAsync(harness, owner, hardMoveMs);
                    expect(owner.prompt.promptType).toBe(PromptType.ActionWindow);
                    if (aBotIsStillInTheRound(owner)) {
                        return owner;
                    }
                }
                throw new Error('both bots had claimed a counter before the person\'s first action in every game');
            }

            /**
             * The person ends their round by claiming a counter: whichever is left, since a bot that went first may have
             * claimed one. Plan has them put a card from their hand on the bottom of their deck before the turn passes to
             * the next bot.
             */
            async function claimACounterAsync(owner: TestClient): Promise<void> {
                const claim = owner.prompt.buttons.find((button) => button.text.startsWith('Claim') && !button.disabled);
                expect(claim).toBeDefined();
                await owner.clickButtonAsync(claim.text);

                const toPutOnTheBottom = owner.hand.find((card) => card.selectable);
                if (toPutOnTheBottom) {
                    await owner.clickCardAsync(toPutOnTheBottom.uuid);
                }
                expect(owner.gameState.phase).toBe('action');
                expect(owner.hand.some((card) => card.selectable)).toBeFalse();
                expect(owner.prompt.promptType).not.toBe(PromptType.ActionWindow);
            }

            it('think over each action and answer within the time they are given', async function () {
                const harness = contextRef.harness;
                const owner = await hardGameAtFirstActionAsync(harness);

                // the person ends their round; the next player is a bot, which thinks over its action and answers in time
                await claimACounterAsync(owner);
                const before = statesSent(owner);
                await harness.clock.advanceAsync(hardMoveMs);

                expect(statesSent(owner)).toBeGreaterThan(before);
                expect(owner.rejections).toEqual([]);
            });

            it('let a person\'s message in while they think, and then answer', async function () {
                const harness = contextRef.harness;
                const owner = await hardGameAtFirstActionAsync(harness);
                await claimACounterAsync(owner);

                // the next bot starts thinking once the delay is over, and hasn't answered yet
                const before = statesSent(owner);
                await harness.clock.advanceAsync(LobbyBotDriver.MoveDelayMs);
                expect(statesSent(owner)).toBe(before);

                // the person's message (a click on a card in their hand, which does nothing while it isn't their turn) is
                // handled at once, between the bot's tries: everyone is sent the state
                await owner.clickCardAsync(owner.hand[0].uuid);
                expect(statesSent(owner)).toBe(before + 1);

                // and the bot answers once it is done
                await harness.clock.advanceAsync(DEFAULT_HARD_MAX_THINK_MS);
                expect(statesSent(owner)).toBeGreaterThan(before + 1);
                expect(owner.rejections).toEqual([]);
            });

            it('show everyone which bot is thinking, and make its move now when a player asks, with the best it has found', async function () {
                const harness = contextRef.harness;
                const owner = await hardGameAtFirstActionAsync(harness);
                expect(owner.lobbyState.thinkingBotId).toBeNull();
                await claimACounterAsync(owner);

                // the next bot starts thinking once the delay is over: everyone is told which, and it thinks on
                const before = statesSent(owner);
                await harness.clock.advanceAsync(LobbyBotDriver.MoveDelayMs);
                const thinking = owner.lobbyState.thinkingBotId;
                expect(botsIn(owner).map((bot) => bot.id)).toContain(thinking);
                await harness.clock.advanceAsync(1);
                expect(statesSent(owner)).toBe(before);

                // asked to move now, it makes its move at its next slice
                await owner.hurryBotAsync();
                await harness.clock.advanceAsync(1);
                expect(statesSent(owner)).toBeGreaterThan(before);
                expect(owner.lobbyState.thinkingBotId).toBeNull();
                expect(owner.rejections).toEqual([]);
            });

            it('play on when the person concedes while they think, and the game ends with the phase', async function () {
                const harness = contextRef.harness;
                const owner = await hardGameAtFirstActionAsync(harness);
                await claimACounterAsync(owner);
                await harness.clock.advanceAsync(LobbyBotDriver.MoveDelayMs);

                await owner.concedeAsync();
                await letBotsPlayAsync(harness, owner, hardMoveMs);

                expect(owner.gameState.winners.length).toBeGreaterThan(0);
                expect(owner.rejections).toEqual([]);
            });

            it('stop thinking when the last person leaves meanwhile', async function () {
                const harness = contextRef.harness;
                const owner = await hardGameAtFirstActionAsync(harness);
                await claimACounterAsync(owner);
                await harness.clock.advanceAsync(LobbyBotDriver.MoveDelayMs);

                await owner.manualDisconnectAsync();

                // what no client can see: the lobby has gone, and with it the bot's thinking (the harness also checks no
                // task of it is left on the clock)
                expect(harness.server.lobbyCount).toBe(0);
            });

            it('let the server shut down while they think', async function () {
                const harness = contextRef.harness;
                const owner = await hardGameAtFirstActionAsync(harness);
                await claimACounterAsync(owner);
                await harness.clock.advanceAsync(LobbyBotDriver.MoveDelayMs);

                // the shutdown doesn't wait for the bot's thinking to end (it never would: its next slice is cancelled), and
                // leaves no task of it on the clock
                await expectAsync(harness.shutdownAsync()).toBeResolved();
            });
        });

        describe('with the lobby\'s slow mode on', function () {
            /** The owner's game with two bots and the slow mode on, waiting as long as asked, with the first bot move due */
            async function slowGameAsync(harness: ServerTestHarness, waitMs: number): Promise<TestClient> {
                const owner = await lobbyWithBotsAsync(harness, 'rules', 'random');
                await owner.updateSettingAsync(LobbySettingKeys.SlowMode, { enabled: true, waitMs });
                await owner.setReadyStatusAsync(true);
                await owner.startGameAsync();
                if (owner.prompt.promptType === PromptType.Initiative) {
                    await owner.clickButtonAsync('Yourself');
                }
                return owner;
            }

            /** Expects the next bot move exactly `waitMs` from now */
            async function expectNextMoveInAsync(harness: ServerTestHarness, owner: TestClient, waitMs: number): Promise<void> {
                const before = statesSent(owner);
                await harness.clock.advanceAsync(waitMs - 1);
                expect(statesSent(owner)).toBe(before);
                await harness.clock.advanceAsync(1);
                expect(statesSent(owner)).toBe(before + 1);
            }

            it('wait as long before each move as the owner sets', async function () {
                const harness = contextRef.harness;
                const owner = await slowGameAsync(harness, 1500);

                // each bot has its mulligan to answer, which deals no damage: each waits the time set
                await expectNextMoveInAsync(harness, owner, 1500);
                await expectNextMoveInAsync(harness, owner, 1500);
                expect(owner.rejections).toEqual([]);
            });

            it('wait the new time from the move that is due when the owner changes it during the game, and as usual once it is off', async function () {
                const harness = contextRef.harness;
                const owner = await slowGameAsync(harness, 1500);

                await owner.updateSettingAsync(LobbySettingKeys.SlowMode, { waitMs: 400 });
                await expectNextMoveInAsync(harness, owner, 400);

                await owner.updateSettingAsync(LobbySettingKeys.SlowMode, { enabled: false });
                await expectNextMoveInAsync(harness, owner, LobbyBotDriver.MoveDelayMs);
                expect(owner.gameChat.map((entry) => entry.text)).toContain(`${owner.username} has turned slow mode off`);
            });

            it('show everyone the cards the bots click that are on the board, in the game state', async function () {
                const harness = contextRef.harness;
                const owner = await slowGameAsync(harness, 1000);
                await playSetupAsync(harness, owner, 1000 + 750 + 4 * InOrderStepMs);
                const bots = new Set(botsIn(owner).map((bot) => bot.id));

                expect(owner.gameState.clarity.slowMode).toEqual({ botPicks: true, numbers: true, inOrder: true, inOrderStepMs: InOrderStepMs });

                // whatever the bots did, each card picked was on the board and was picked by a bot in the action under way
                // or the one before
                for (const { args: [state] } of owner.receivedEvents('gamestate')) {
                    const picks = state.clarity?.botPicks;
                    if (!picks) {
                        continue;
                    }
                    expect(state.clarity.actionNumber - picks.actionNumber).toBeLessThanOrEqual(1);
                    const onTheBoard = new Set(Object.values<any>(state.players).flatMap((player) => [
                        ...player.cardPiles.groundArena ?? [],
                        ...player.cardPiles.spaceArena ?? [],
                        ...player.leaders ?? [],
                        player.base,
                    ])
                        .filter((card) => card != null)
                        .map((card) => card.uuid));
                    for (const pick of picks.picks) {
                        expect(bots.has(pick.playerId)).withContext(pick.playerId)
                            .toBeTrue();
                        expect(onTheBoard.has(pick.uuid) || state.clarity.actionNumber > picks.actionNumber).withContext(pick.uuid)
                            .toBeTrue();
                    }
                }
            });

            it('are not shown when the owner turns the bots\' picks off', async function () {
                const harness = contextRef.harness;
                const owner = await slowGameAsync(harness, 1000);
                await owner.updateSettingAsync(LobbySettingKeys.SlowMode, { botPicks: false });
                await playSetupAsync(harness, owner, 1000 + 750 + 4 * InOrderStepMs);

                expect(owner.gameState.clarity.slowMode.botPicks).toBeFalse();
                for (const { args: [state] } of owner.receivedEvents('gamestate')) {
                    expect(state.clarity.botPicks).toBeNull();
                }
            });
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

        describe('are given a deck by the lobby\'s owner', function () {
            const leadersAndBase = (user: any) => [user.deck.leader?.id, user.deck.secondLeader?.id, user.deck.base?.id];

            it('which everyone sees, when it is legal in the lobby', async function () {
                const harness = contextRef.harness;
                const owner = await lobbyWithBotsAsync(harness, 'rules');
                const guest = harness.createClient();
                await guest.connectAsync({ lobbyId: owner.lobbyId });
                const ownDeck = leadersAndBase(owner.ownLobbyEntry);

                const response = await owner.changeBotDeckAsync(owner.lobbyId, botsIn(owner)[0].id, twinSunsDeck(harness));

                expect(response.status).toBe(200);
                for (const client of [owner, guest]) {
                    expect(leadersAndBase(botsIn(client)[0])).withContext(client.id)
                        .toEqual(ownDeck);
                }
            });

            it('and play it in the next game', async function () {
                const harness = contextRef.harness;
                const owner = await lobbyWithBotsAsync(harness, 'rules', 'rules');
                const botId = botsIn(owner)[0].id;
                await owner.changeBotDeckAsync(owner.lobbyId, botId, twinSunsDeck(harness));
                const botDeck = leadersAndBase(botsIn(owner)[0]);

                await owner.setReadyStatusAsync(true);
                await owner.startGameAsync();

                // the lobby names a deck's cards by set code, the game by their printing
                const botPlayer = owner.gameState.players[botId];
                const setCode = (card: any) => `${card.setId.set}_${String(card.setId.number).padStart(3, '0')}`;
                expect([...botPlayer.leaders.map(setCode), setCode(botPlayer.base)]).toEqual(botDeck);
            });

            it('but keep the deck they have when the new one is not legal, and the owner is told why', async function () {
                const harness = contextRef.harness;
                const owner = await lobbyWithBotsAsync(harness, 'rules');
                const before = leadersAndBase(botsIn(owner)[0]);

                const response = await owner.changeBotDeckAsync(owner.lobbyId, botsIn(owner)[0].id, harness.decklists.undersizedDecklist({ format: SwuGameFormat.TwinSuns, cardPool: CardPool.Unlimited }));

                expect(response.status).toBe(400);
                expect(response.body.errorCode).toBe(BotDeckChangeRefusal.IllegalDeck);
                expect(Object.keys(response.body.importDeckErrors)).toContain(DeckValidationFailureReason.MinDecklistSizeNotMet);
                expect(leadersAndBase(botsIn(owner)[0])).toEqual(before);
            });

            describe('only', function () {
                interface IBotDeckRefusal {
                    sent: string;
                    status: number;
                    errorCode: string;
                    setUpAsync: (harness: ServerTestHarness) => Promise<{ sender: TestClient; owner: TestClient }>;
                    botIdOf?: (owner: TestClient) => string;
                }

                const refusals: IBotDeckRefusal[] = [
                    {
                        sent: 'by the lobby\'s owner',
                        status: 403,
                        errorCode: BotDeckChangeRefusal.NotLobbyOwner,
                        setUpAsync: async (harness) => {
                            const owner = await lobbyWithBotsAsync(harness, 'rules');
                            const guest = harness.createClient();
                            await guest.connectAsync({ lobbyId: owner.lobbyId });
                            return { sender: guest, owner };
                        },
                    },
                    {
                        sent: 'by a player in the lobby',
                        status: 403,
                        errorCode: 'NotLobbyMember',
                        setUpAsync: async (harness) => {
                            const owner = await lobbyWithBotsAsync(harness, 'rules');
                            const outsider = await harness.openLobbyAsync({}, { config: twinSunsBestOfOne, deck: twinSunsDeck(harness), isPrivate: true });
                            return { sender: outsider, owner };
                        },
                    },
                    {
                        sent: 'for a bot',
                        status: 400,
                        errorCode: BotDeckChangeRefusal.NoSuchBot,
                        setUpAsync: async (harness) => {
                            const owner = await lobbyWithBotsAsync(harness, 'rules');
                            return { sender: owner, owner };
                        },
                        botIdOf: (owner) => owner.id,
                    },
                    {
                        sent: 'between games',
                        status: 400,
                        errorCode: BotDeckChangeRefusal.GameInProgress,
                        setUpAsync: async (harness) => {
                            const owner = await gameWithBotsAsync(harness, 'rules', 'rules');
                            return { sender: owner, owner };
                        },
                    },
                ];

                for (const refusal of refusals) {
                    it(refusal.sent, async function () {
                        const harness = contextRef.harness;
                        const { sender, owner } = await refusal.setUpAsync(harness);
                        const before = botsIn(owner).map(leadersAndBase);

                        const response = await sender.changeBotDeckAsync(owner.lobbyId, (refusal.botIdOf ?? ((client) => botsIn(client)[0].id))(owner), twinSunsDeck(harness));

                        expect(response.status).toBe(refusal.status);
                        expect(response.body.errorCode).toBe(refusal.errorCode);
                        expect(botsIn(owner).map(leadersAndBase)).toEqual(before);
                    });
                }
            });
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

    // Track L, L4: Diplomats talk and make deals, on a server with a language model for them
    describe('with a language model', function () {
        const llmBots = { endpoint: 'http://model.test/v1', model: 'some-model', timeoutMs: 30000 };

        serverIntegration(function (contextRef) {
            /** The model answers every question with this line of chat (which is no plan: the bots play on without one) */
            const modelSays = (harness: ServerTestHarness, reply: string) => harness.statsHttpClient.setResponse('model.test', {
                status: 200,
                body: { choices: [{ message: { content: JSON.stringify({ understood: 'A line.', from: 'P1', to: 'P1', decision: 'talk', terms: [], reply }) } }] },
            });
            const questions = (harness: ServerTestHarness) => harness.statsHttpClient.requestsTo('model.test/v1/chat/completions').map(({ body }) => body);

            /** The model's server answers the health check, or doesn't */
            const modelAnswers = (harness: ServerTestHarness, answers: boolean) =>
                harness.statsHttpClient.setResponse('model.test/v1/models', answers ? { status: 200, body: { data: [{ id: 'some-model' }] } } : { networkError: true });

            it('are a Diplomat by name, the one the owner asks for, whose name no other bot takes', async function () {
                const owner = await lobbyWithBotsAsync(contextRef.harness, 'rules');
                expect(owner.lobbyState.diplomatAllowed).toBeTrue();
                await owner.addBotAsync('diplomat', 'ig88');

                expect(botsIn(owner).map((bot) => [bot.username, bot.botStrategy])).toEqual([['4-LOM (bot)', 'rules'], ['IG-88 (bot)', 'diplomat']]);
                expect(owner.rejections).toEqual([]);
            });

            it('are one Diplomat at a time, at one table, as there is one model', async function () {
                const owner = await lobbyWithBotsAsync(contextRef.harness, 'diplomat');
                expect(owner.lobbyState.diplomatAllowed).toBeFalse();
                await owner.addBotAsync('diplomat', 'ig88');
                const other = await lobbyWithBotsAsync(contextRef.harness, 'rules');
                expect(other.lobbyState.diplomatAllowed).toBeFalse();
                await other.addBotAsync('diplomat');

                for (const client of [owner, other]) {
                    expect(client.rejections).withContext(client.id)
                        .toEqual([{ command: LobbyCommand.AddBot, reason: CommandRejectionReason.NotAllowed }]);
                }
                expect(botsIn(owner).map((bot) => bot.username)).toEqual(['K-2SO (bot)']);
                expect(botsIn(other).map((bot) => bot.botStrategy)).toEqual(['rules']);

                // and another once it has gone
                await owner.removeBotAsync(botsIn(owner)[0].id);
                await other.addBotAsync('diplomat', 'l337');
                expect(botsIn(other).map((bot) => bot.username)).toContain('L3-37 (bot)');
            });

            // L5: the model may be on a PC that comes and goes
            it('are offered only while the model answers, and every lobby is told when that changes', async function () {
                const harness = contextRef.harness;
                const owner = await lobbyWithBotsAsync(harness, 'rules');
                const other = await lobbyWithBotsAsync(harness);
                expect(owner.lobbyState.diplomatAllowed).toBeTrue();

                modelAnswers(harness, false);
                await harness.clock.advanceAsync(LLM_HEALTH_CHECK_INTERVAL_MS);
                expect([owner.lobbyState.diplomatAllowed, other.lobbyState.diplomatAllowed]).toEqual([false, false]);
                await owner.addBotAsync('diplomat');
                expect(owner.rejections).toEqual([{ command: LobbyCommand.AddBot, reason: CommandRejectionReason.NotAllowed }]);
                expect(botsIn(owner).map((bot) => bot.botStrategy)).toEqual(['rules']);

                modelAnswers(harness, true);
                await harness.clock.advanceAsync(LLM_HEALTH_CHECK_INTERVAL_MS);
                expect([owner.lobbyState.diplomatAllowed, other.lobbyState.diplomatAllowed]).toEqual([true, true]);
                await owner.addBotAsync('diplomat', 'l337');
                expect(botsIn(owner).map((bot) => bot.username)).toEqual(['4-LOM (bot)', 'L3-37 (bot)']);
            });

            it('are only the Diplomats there are', async function () {
                const owner = await lobbyWithBotsAsync(contextRef.harness);
                await owner.addBotAsync('diplomat', 'c3po');
                await owner.addBotAsync('rules', 'ig88');

                expect(owner.rejections.map(({ reason }) => reason)).toEqual([CommandRejectionReason.InvalidArguments, CommandRejectionReason.InvalidArguments]);
                expect(botsIn(owner)).toEqual([]);
            });

            it('answer in the table\'s chat what a person says to them there, and show everyone that they are writing', async function () {
                const harness = contextRef.harness;
                modelSays(harness, 'Better than you, 73.2% of the time.');
                const owner = await gameWithBotsForAsync(harness, { authenticated: true }, ['diplomat', 'rules']);
                const [k2so] = botsIn(owner);
                const saidByBots = () => owner.gameChat.filter((entry) => entry.senderId === k2so.id).map((entry) => entry.text);

                await owner.sendGameChatAsync('K-2SO, are you any good at this?');
                await harness.clock.advanceAsync(1);

                expect(questions(harness).filter((body) => body.includes('are you any good at this?')).length).toBe(1);
                expect(saidByBots()).toEqual(['Better than you, 73.2% of the time.']);
                const typing = owner.receivedEvents('lobbystate').map(({ args }) => !!args[0].gameChat?.typingState?.[k2so.id]);
                expect(typing).toContain(true);
                expect(typing[typing.length - 1]).toBeFalse();
            });

            it('say nothing while the model is away, and play on', async function () {
                const harness = contextRef.harness;
                // the model went away after the Diplomat sat down: its server still answers the health check, but not questions
                harness.statsHttpClient.setResponse('model.test/v1/chat/completions', { networkError: true });
                const owner = await gameWithBotsForAsync(harness, { authenticated: true }, ['diplomat', 'rules']);

                await owner.sendGameChatAsync('K-2SO, truce?');
                await harness.clock.advanceAsync(1);

                expect(owner.gameChat.filter((entry) => entry.senderId === botsIn(owner)[0].id)).toEqual([]);
                if (owner.prompt.promptType === PromptType.Initiative) {
                    await owner.clickButtonAsync('Yourself');
                }
                await playSetupAsync(harness, owner);
                expect(owner.gameState.phase).toBe('action');
            });
        }, { config: { botsEnabled: true, llmBots } });
    });
});
