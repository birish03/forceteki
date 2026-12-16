import seedrandom from 'seedrandom';
import type { IBotChoice } from '../../../server/game/bots/BotChoices';
import { BotChoiceKind, listBotChoices } from '../../../server/game/bots/BotChoices';
import type { ILobbyBotHandlers } from '../../../server/game/bots/LobbyBots';
import { LobbyBotDriver } from '../../../server/game/bots/LobbyBots';
import { BotPersonaName } from '../../../server/game/bots/llm/Personas';
import { createBotStrategy } from '../../../server/game/bots/strategies/BotStrategies';
import { BotStrategyName } from '../../../server/game/bots/strategies/BotStrategyName';
import { HardStrategy } from '../../../server/game/bots/strategies/HardStrategy';
import type { IBotStrategy } from '../../../server/game/bots/strategies/IBotStrategy';
import type { ScheduledCallback } from '../../../server/utils/IScheduler';
import { NoopScheduler } from '../../../server/utils/NoopScheduler';
import { FakeLlmClient } from '../../helpers/server/FakeLlmClient';

/** A scheduler that runs nothing on its own: the spec runs what the driver schedules, one task at a time */
class StepScheduler extends NoopScheduler {
    public readonly tasks: { callback: ScheduledCallback; delayMs: number; cancelled: boolean }[] = [];

    public override setTimeout(callback: ScheduledCallback, delayMs: number) {
        const task = { callback, delayMs, cancelled: false };
        this.tasks.push(task);
        return { cancel: () => {
            task.cancelled = true;
        } };
    }

    public get pending() {
        return this.tasks.filter((task) => !task.cancelled);
    }

    /** Runs the tasks still to run, as the clock would, letting each finish (a bot move is async), and returns how many ran */
    public async runPendingAsync(): Promise<number> {
        const tasks = this.pending;
        tasks.forEach((task) => (task.cancelled = true));
        for (const task of tasks) {
            await task.callback();
            await new Promise((resolve) => setImmediate(resolve));
        }
        return tasks.length;
    }
}

/**
 * A strategy that clicks the first card it was offered, over and over, whatever it is offered then (as a bug would): the
 * bot player keeps its strategies from giving an answer again where it is with nothing done since, and this gets past it
 */
function stubbornStrategy(): IBotStrategy {
    let card: IBotChoice | undefined;
    return {
        name: BotStrategyName.Random,
        choose: (choices: IBotChoice[]) => {
            card ??= choices.find((choice) => choice.kind === BotChoiceKind.Card);
            return card ?? choices[0];
        },
    };
}

// Bots (roadmap Track B, B3): how a lobby's bots play their seats, one move at a time and a moment after each new state
describe('Lobby bot driver', function () {
    integration(function (contextRef) {
        /** A driver for the seats named, which, like the lobby, is told of the new state after each move */
        function startDriver(playerIds: string[], createStrategy = createBotStrategy, watchMove?: ILobbyBotHandlers['watchMove']) {
            const scheduler = new StepScheduler();
            const moves: string[] = [];
            const errors: Error[] = [];
            const seats = playerIds.map((playerId) => ({ playerId, strategy: BotStrategyName.RulesOfThumb }));
            const driver: LobbyBotDriver = new LobbyBotDriver(contextRef.context.game, seats, scheduler, {
                afterMove: () => {
                    moves.push('move');
                    driver.onStateChanged();
                },
                onError: (error) => errors.push(error),
                watchMove,
            }, { random: seedrandom('lobby-bot-driver'), createStrategy });
            return { driver, scheduler, moves, errors };
        }

        /** Whether the player has something to answer, as a bot would see it */
        const hasSomethingToDo = (player: { player: any }) => listBotChoices(player.player, () => 0).some((choice) => !choice.isCancel);

        it('moves a bot a moment after a new state, one move at a time, and waits while only a person has something to do', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hasInitiative: true },
                player2: { hand: ['wampa'], resources: 4 },
                player3: { hand: ['atst'], resources: 6 },
            });
            const { context } = contextRef;
            const { driver, scheduler, moves, errors } = startDriver([context.player2.player.id, context.player3.player.id]);

            // a new state schedules one move, however many times the driver is told; it runs a moment later
            driver.onStateChanged();
            driver.onStateChanged();
            expect(scheduler.pending.map((task) => task.delayMs)).toEqual([LobbyBotDriver.MoveDelayMs]);

            // the person is the one to act, so the bots don't move
            await scheduler.runPendingAsync();
            expect(moves.length).toBe(0);
            expect(scheduler.pending.length).toBe(0);

            context.player1.clickPrompt('Claim Initiative');
            driver.onStateChanged();

            // each run is one bot move, which schedules the next, until the person has something to do again
            let runs = 0;
            while (scheduler.pending.length > 0 && runs < 50) {
                await scheduler.runPendingAsync();
                runs++;
                expect(moves.length).toBeLessThanOrEqual(runs);
            }
            expect(moves.length).toBeGreaterThan(0);
            expect(errors).toEqual([]);
            expect(hasSomethingToDo(context.player1)).toBeTrue();
            expect(hasSomethingToDo(context.player2)).toBeFalse();
            expect(hasSomethingToDo(context.player3)).toBeFalse();
        });

        it('waits longer before the next move by what its lobby says once it has watched a move, and only for that move', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: { hasInitiative: true, hand: ['wampa', 'atst'], resources: 10 },
                player3: {},
            });
            const { context } = contextRef;
            const watched: string[] = [];
            const { driver, scheduler, errors } = startDriver([context.player2.player.id], createBotStrategy, (playerId, command) => {
                watched.push(`${playerId} ${command.command}`);
                return () => (watched.length === 1 ? 500 : 0);
            });

            driver.onStateChanged();
            await scheduler.runPendingAsync();

            // the move was watched, and the next waits the 500 ms more the lobby asked for; the one after, as usual
            expect(watched.length).toBe(1);
            expect(scheduler.pending.map((task) => task.delayMs)).toEqual([LobbyBotDriver.MoveDelayMs + 500]);
            driver.onStateChanged();
            await scheduler.runPendingAsync();
            if (scheduler.pending.length > 0) {
                expect(scheduler.pending.map((task) => task.delayMs)).toEqual([LobbyBotDriver.MoveDelayMs]);
            }
            expect(errors).toEqual([]);
        });

        it('makes the move even when what watches it throws, and records the error', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: { hasInitiative: true, hand: ['wampa'], resources: 10 },
                player3: {},
            });
            const { context } = contextRef;
            const { driver, scheduler, moves, errors } = startDriver([context.player2.player.id], createBotStrategy, () => () => {
                throw new Error('watch failed');
            });

            // every move is made, each waiting as usual, and what watched each is recorded as an error
            driver.onStateChanged();
            const delays: number[] = [];
            for (let runs = 0; scheduler.pending.length > 0 && runs < 50; runs++) {
                delays.push(...scheduler.pending.map((task) => task.delayMs));
                await scheduler.runPendingAsync();
            }
            expect(moves.length).toBeGreaterThan(0);
            expect(errors.map((error) => error.message)).toEqual(moves.map(() => 'watch failed'));
            expect(new Set(delays)).toEqual(new Set([LobbyBotDriver.MoveDelayMs]));
        });

        it('has a bot thinking about its move (Hard) make it at its next slice when a player asks it to move now', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: {
                    hand: ['atst', 'repair'],
                    groundArena: ['wampa', 'battlefield-marine'],
                    resources: 8,
                    hasInitiative: true,
                },
                player3: { groundArena: ['consular-security-force', 'death-star-stormtrooper'] },
            });
            const { context } = contextRef;
            const botId = context.player2.player.id;
            const { driver, scheduler, moves, errors } = startDriver([botId], () => new HardStrategy({ lookAhead: 0 }));
            // the bot's move may be the first click of its action: the spec ends there
            context.ignoreUnresolvedActionPhasePrompts = true;

            // nobody is thinking yet: there is nothing to hurry
            expect(driver.hurry()).toBeFalse();

            // the move starts with a first try, and the bot thinks on in slices: without being hurried, it goes on
            driver.onStateChanged();
            await scheduler.runPendingAsync();
            expect(driver.thinkingPlayerId).toBe(botId);
            await scheduler.runPendingAsync();
            expect(driver.thinkingPlayerId).toBe(botId);
            expect(moves.length).toBe(0);

            // hurried, it moves at its next slice, with the best it has found
            expect(driver.hurry()).toBeTrue();
            await scheduler.runPendingAsync();
            expect(moves.length).toBe(1);
            expect(driver.thinkingPlayerId).toBeNull();
            expect(errors).toEqual([]);
        });

        it('stops once disposed: the move it had scheduled is cancelled', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: { hasInitiative: true },
                player3: {},
            });
            const { context } = contextRef;
            const { driver, scheduler, moves } = startDriver([context.player2.player.id]);

            driver.onStateChanged();
            expect(scheduler.pending.length).toBe(1);
            driver.dispose();

            expect(scheduler.pending.length).toBe(0);
            driver.onStateChanged();
            expect(scheduler.pending.length).toBe(0);
            expect(moves.length).toBe(0);
        });

        it('asks a Diplomat\'s model for a plan in the background, and no move waits for it', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: { hasInitiative: true, hand: ['wampa'], resources: 4 },
                player3: {},
            });
            const { context } = contextRef;
            const scheduler = new StepScheduler();
            const llmClient = new FakeLlmClient();
            const errors: Error[] = [];
            let moves = 0;
            let planChanges = 0;
            const seats = [{ playerId: context.player2.player.id, strategy: BotStrategyName.Diplomat, persona: BotPersonaName.L337 }];
            const driver: LobbyBotDriver = new LobbyBotDriver(context.game, seats, scheduler, {
                afterMove: () => {
                    moves++;
                    driver.onStateChanged();
                },
                onError: (error) => errors.push(error),
                onPlanChanged: () => planChanges++,
            }, { random: seedrandom('lobby-bot-driver'), llmClient });
            driver.setThinkingBudget({ maxTries: 5, maxThinkMs: 1000, lookAhead: 0 });

            driver.onStateChanged();
            for (let runs = 0; runs < 100 && hasSomethingToDo(context.player2); runs++) {
                await scheduler.runPendingAsync();
            }

            // it has played its action while the model still hasn't answered the first question
            expect(hasSomethingToDo(context.player2)).toBeFalse();
            expect(moves).toBeGreaterThan(0);
            expect(llmClient.requests.length).toBe(1);
            expect(planChanges).toBe(1);
            expect(driver.diplomats.map((diplomat) => [diplomat.persona.name, diplomat.isPlanning, diplomat.stance])).toEqual([[BotPersonaName.L337, true, null]]);
            expect(errors).toEqual([]);

            driver.dispose();
            expect(llmClient.lastRequest.request.signal.aborted).toBeTrue();
            expect(scheduler.pending.length).toBe(0);
        });

        it('has a bot that keeps answering the same prompt without getting anywhere concede, so the table plays on', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['battlefield-marine', 'wampa'] },
                player2: { hand: ['atst', 'cartel-spacer'] },
                player3: { hand: ['pyke-sentinel', 'death-star-stormtrooper'] },
            });
            const { context } = contextRef;
            context.moveToRegroupPhase();

            // player2's bot toggles the same card to resource, over and over
            const createStrategy = (name: BotStrategyName) => (name === BotStrategyName.RulesOfThumb ? stubbornStrategy() : createBotStrategy(name));
            const { driver, scheduler, errors } = startDriver([context.player2.player.id], createStrategy);
            driver.onStateChanged();
            let runs = 0;
            while (scheduler.pending.length > 0 && runs < LobbyBotDriver.MaxAnswersToOnePrompt + 10) {
                await scheduler.runPendingAsync();
                runs++;
            }

            expect(errors).toEqual([]);
            expect(runs).toBeGreaterThan(LobbyBotDriver.MaxAnswersToOnePrompt);
            expect(scheduler.pending.length).toBe(0);
            expect(context.player2.player.isEliminated).toBeTrue();
            expect(context.getChatLogs(5).join('\n')).toContain('concedes the game');
            expect(hasSomethingToDo(context.player1)).toBeTrue();
        });
    });
});
