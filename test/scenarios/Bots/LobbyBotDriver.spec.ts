import seedrandom from 'seedrandom';
import type { IBotChoice } from '../../../server/game/bots/BotChoices';
import { BotChoiceKind, listBotChoices } from '../../../server/game/bots/BotChoices';
import { LobbyBotDriver } from '../../../server/game/bots/LobbyBots';
import { createBotStrategy } from '../../../server/game/bots/strategies/BotStrategies';
import { BotStrategyName } from '../../../server/game/bots/strategies/BotStrategyName';
import type { IBotStrategy } from '../../../server/game/bots/strategies/IBotStrategy';
import type { ScheduledCallback } from '../../../server/utils/IScheduler';
import { NoopScheduler } from '../../../server/utils/NoopScheduler';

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

/** A strategy that never gets anywhere: it clicks the same card over and over */
const stubbornStrategy: IBotStrategy = {
    name: BotStrategyName.Random,
    choose: (choices: IBotChoice[]) => choices.find((choice) => choice.kind === BotChoiceKind.Card) ?? choices[0],
};

// Bots (roadmap Track B, B3): how a lobby's bots play their seats, one move at a time and a moment after each new state
describe('Lobby bot driver', function () {
    integration(function (contextRef) {
        /** A driver for the seats named, which, like the lobby, is told of the new state after each move */
        function startDriver(playerIds: string[], createStrategy = createBotStrategy) {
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
            const createStrategy = (name: BotStrategyName) => (name === BotStrategyName.RulesOfThumb ? stubbornStrategy : createBotStrategy(name));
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
