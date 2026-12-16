import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import { BotChoiceKind } from '../../../server/game/bots/BotChoices';
import { BotStrategyName } from '../../../server/game/bots/strategies/BotStrategyName';
import type { IBotStrategy } from '../../../server/game/bots/strategies/IBotStrategy';
import { RandomStrategy } from '../../../server/game/bots/strategies/RandomStrategy';

// Bots (roadmap Track B): a bot reads the prompt a player is sent and answers with a message a player's browser could send
describe('Bot choices', function () {
    integration(function (contextRef) {
        const botFor = (playerId: string, seed = 'bot-choices') => new BotPlayer(contextRef.context.game, playerId, new RandomStrategy(), seedrandom(seed));

        /** Lets the bot answer until it has nothing left to answer, and returns how many answers it gave */
        const answerUntilWaiting = (bot: BotPlayer, limit = 30) => {
            let answers = 0;
            for (let choice = bot.decide(); choice && answers < limit; choice = bot.decide()) {
                bot.sendCommand(choice.command);
                answers++;
            }
            return answers;
        };

        it('offers the actions a player has in a Twin Suns action window, without the disabled Pass', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['battlefield-marine'], hand: ['wampa'], resources: 4, hasInitiative: true },
                player2: { groundArena: ['atst'] },
                player3: {},
                player4: {},
            });
            const { context } = contextRef;

            const choices = botFor(context.player1.player.id).getChoices();
            const buttons = choices.filter((choice) => choice.kind === BotChoiceKind.Button).map((choice) => choice.label);
            const cards = choices.filter((choice) => choice.kind === BotChoiceKind.Card).map((choice) => choice.cardUuid);

            expect(buttons).toEqual(['Claim Initiative', 'Claim Plan', 'Claim Blast']);
            expect(cards).toContain(context.battlefieldMarine.uuid);
            expect(cards).toContain(context.wampa.uuid);
            expect(botFor(context.player2.player.id).getChoices()).toEqual([]);
        });

        it('doesn\'t go round in circles: an answer it gave where it is, with nothing done since, it doesn\'t give again', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['battlefield-marine'], hand: ['wampa'], resources: 4, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            // the worst case: a strategy that always attacks with the Marine, and then always backs out of the attack
            const marineThenCancel: IBotStrategy = {
                name: BotStrategyName.Random,
                choose: (choices) => choices.find((choice) => choice.cardUuid === context.battlefieldMarine.uuid) ??
                  choices.find((choice) => choice.isCancel) ??
                  choices[0],
            };
            const bot = new BotPlayer(context.game, context.player1.player.id, marineThenCancel, seedrandom('bot-choices'));

            const answers: string[] = [];
            for (let choice = bot.decide(); choice && answers.length < 5; choice = bot.decide()) {
                answers.push(choice.label);
                bot.sendCommand(choice.command);
            }

            expect(answers.slice(0, 2)).toEqual(['Battlefield Marine', 'Cancel']);
            expect(answers.length).toBeLessThan(5);
            expect(context.player2).toBeActivePlayer();
        });

        it('answers a damage distribution with a legal split', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: [{ card: 'battlefield-marine', upgrades: ['vambrace-flamethrower'] }], hasInitiative: true },
                player2: { groundArena: ['wampa', 'atst'] },
                player3: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p2Base);

            const bot = botFor(context.player1.player.id);
            const choices = bot.getChoices();
            expect(choices.map((choice) => choice.kind)).toEqual([BotChoiceKind.Distribution]);

            expect(answerUntilWaiting(bot)).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });

        it('plays whole turns for every seat, answering whatever comes up', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['battlefield-marine', 'wampa'], hand: ['vanquish', 'resupply', 'atst'], resources: 6, hasInitiative: true },
                player2: { groundArena: ['atst'], hand: ['wampa', 'resupply'], resources: 6 },
                player3: { spaceArena: ['tieln-fighter'], hand: ['vanquish'], resources: 6 },
                player4: { groundArena: ['consular-security-force'], resources: 6 },
            });
            const { context } = contextRef;

            const bots = context.allPlayers.map((player, index) => botFor(player.player.id, `seat-${index}`));
            // each seat in turn answers its prompt, if it has one, as the self-play games do
            let answers = 0;
            let anyAnswered = true;
            while (anyAnswered && answers < 200 && !context.game.isEnded) {
                anyAnswered = false;
                for (const bot of bots) {
                    const choice = bot.decide();
                    if (choice) {
                        bot.sendCommand(choice.command);
                        answers++;
                        anyAnswered = true;
                    }
                }
            }

            // the round ends (every counter claimed and everyone passed) and the next one starts, with no errors
            expect(answers).toBeGreaterThan(4);
            expect(context.game.roundNumber).toBeGreaterThan(1);
        });
    });
});
