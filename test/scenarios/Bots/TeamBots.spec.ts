import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import { RulesOfThumbStrategy } from '../../../server/game/bots/strategies/RulesOfThumbStrategy';

// Bots in 2v2 Twin Suns (RULES.md "2v2 Twin Suns"): player1 and player3 play player2 and player4, taking turns in that
// order. A bot's teammate is on its side, a defeated base is out of reach, and a team loses once both its bases fall.
describe('Rules-of-thumb bot in 2v2 Twin Suns', function () {
    integration(function (contextRef) {
        const botFor = (playerId: string) => new BotPlayer(contextRef.context.game, playerId, new RulesOfThumbStrategy(), seedrandom('team-bots'));

        /** Lets the bot answer until it has nothing left to answer (its turn is over) */
        const playTurn = (bot: BotPlayer, limit = 30) => {
            let answers = 0;
            for (let choice = bot.decide(); choice && answers < limit; choice = bot.decide()) {
                bot.sendCommand(choice.command);
                answers++;
            }
        };

        it('goes after the enemy base closest to falling, with no race for base HP to weigh', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { groundArena: ['wampa'], resources: 0, hasInitiative: true },
                player2: { base: { card: 'administrators-tower', damage: 20 } },
                player3: {},
                player4: {},
            });
            const { context } = contextRef;

            playTurn(botFor(context.player1.player.id));

            expect(context.p2Base.damage).toBe(24);
            expect(context.p4Base.damage).toBe(0);
        });

        it('defeats the last enemy base standing to win, past a defeated base and a unit it could trade with', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { groundArena: ['wampa'], resources: 0 },
                player2: {
                    groundArena: ['battlefield-marine'],
                    base: { card: 'administrators-tower', damage: 25 },
                },
                player3: { groundArena: ['atst'], hasInitiative: true },
                player4: { base: { card: 'echo-base', damage: 26 } },
            });
            const { context } = contextRef;

            // player3 defeats player2's base; player4 claims a counter (a player can't pass while one is unclaimed)
            context.player3.clickCard(context.atst);
            context.player3.clickCard(context.p2Base);
            expect(context.player2.player.baseDefeated).toBeTrue();
            context.player4.clickPrompt('Claim Blast');

            playTurn(botFor(context.player1.player.id));

            expect(context.player4.player.baseDefeated).toBeTrue();
            expect(context.battlefieldMarine).toBeInZone('groundArena');
            expect(context.game.isEnded).toBeTrue();
            expect(context.game.winnerNames).toEqual(['player1', 'player3']);

            context.ignoreUnresolvedActionPhasePrompts = true;
        });

        it('uses a harmful event on an enemy unit, never on its teammate\'s, however threatening that one looks', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    leader: { card: 'darth-vader#dark-lord-of-the-sith', deployed: true, exhausted: true },
                    hand: ['vanquish'],
                    resources: 20,
                    hasInitiative: true,
                },
                player2: { groundArena: ['battlefield-marine'] },
                player3: { groundArena: ['atst'] },
                player4: {},
            });
            const { context } = contextRef;

            playTurn(botFor(context.player1.player.id));

            expect(context.vanquish).toBeInZone('discard');
            expect(context.battlefieldMarine).toBeInZone('discard');
            expect(context.atst).toBeInZone('groundArena');
        });
    });
});
