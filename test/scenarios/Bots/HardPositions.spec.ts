import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import { RulesOfThumbStrategy } from '../../../server/game/bots/strategies/RulesOfThumbStrategy';
import type { IBotStrategy } from '../../../server/game/bots/strategies/IBotStrategy';

// Bots (roadmap Track B, B4 step 1): boards with a known right answer for the bot's next action, to judge the Hard bot
// by. The bot is player1 and plays one action. The ones the rules-of-thumb bot (Normal) gets wrong are `xit`, each
// with what Normal does instead; the Hard bot (step 4) is to get them all right. The others guard what Normal already
// gets right, so that Hard doesn't lose it.
describe('Bot test positions', function () {
    integration(function (contextRef) {
        // the strategy under test: Normal until the Hard bot exists (B4 step 4)
        const createStrategy = (): IBotStrategy => new RulesOfThumbStrategy();
        const botFor = (playerId: string) => new BotPlayer(contextRef.context.game, playerId, createStrategy(), seedrandom('hard-positions'));

        /** Lets the bot play its action: it answers until it has nothing left to answer (the next player's turn) */
        const takeAction = (bot: BotPlayer, limit = 30) => {
            let answers = 0;
            for (let choice = bot.decide(); choice && answers < limit; choice = bot.decide()) {
                bot.sendCommand(choice.command);
                answers++;
            }
        };

        /** Leaves a base on `hp` HP */
        const setBaseHp = (base, hp: number) => contextRef.context.setDamage(base, base.getHp() - hp);

        // Normal values the Blast counter at half of what defeating the bases is worth, and deploys its leader instead
        xit('in 2v2, claims Blast to defeat both enemy bases and win, rather than deploy its leader', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['atst'], resources: 10, hasInitiative: true },
                player2: {},
                player3: {},
                player4: {},
            });
            const { context } = contextRef;
            setBaseHp(context.p2Base, 1);
            setBaseHp(context.p4Base, 1);

            takeAction(botFor(context.player1.player.id));

            expect(context.player2.player.baseDefeated).toBeTrue();
            expect(context.player4.player.baseDefeated).toBeTrue();
            expect(context.game.winnerNames).toEqual(jasmine.arrayWithExactContents([context.player1.player.name, context.player3.player.name]));
        });

        it('in 2v2, defeats an enemy base rather than trade with a unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { groundArena: ['consular-security-force'], resources: 0, hasInitiative: true },
                player2: { groundArena: ['death-star-stormtrooper'] },
                player3: {},
                player4: {},
            });
            const { context } = contextRef;
            setBaseHp(context.p2Base, 3);

            takeAction(botFor(context.player1.player.id));

            expect(context.player2.player.baseDefeated).toBeTrue();
        });

        // Normal plays the dearest card it can afford, whatever it does: here a board wipe that costs it four units for one
        xit('keeps Superlaser Blast rather than defeat more of its own units than its opponents\'', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['superlaser-blast'],
                    groundArena: [{ card: 'atst', exhausted: true }, { card: 'wampa', exhausted: true }],
                    spaceArena: [{ card: 'alliance-xwing', exhausted: true }],
                    leader: { card: 'darth-vader#dark-lord-of-the-sith', deployed: true, exhausted: true },
                    resources: 12,
                    hasInitiative: true,
                },
                player2: { groundArena: ['battlefield-marine'] },
                player3: {},
            });
            const { context } = contextRef;

            takeAction(botFor(context.player1.player.id));

            expect(context.superlaserBlast).toBeInZone('hand');
            expect(context.atst).toBeInZone('groundArena');
        });

        it('plays Superlaser Blast when its opponents have much more on the board', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['superlaser-blast'],
                    groundArena: [{ card: 'battlefield-marine', exhausted: true }],
                    leader: { card: 'darth-vader#dark-lord-of-the-sith', deployed: true, exhausted: true },
                    resources: 12,
                    hasInitiative: true,
                },
                player2: { groundArena: ['atst', 'wampa'] },
                player3: { groundArena: ['consular-security-force'], spaceArena: ['alliance-xwing'] },
            });
            const { context } = contextRef;

            takeAction(botFor(context.player1.player.id));

            expect(context.superlaserBlast).toBeInZone('discard');
            expect(context.atst).toBeInZone('discard');
        });

        // Normal answers "Choose an arena" with the first button, Space, whoever's units are there
        xit('aims Bombing Run at the arena where its opponents\' units are, not its own', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['bombing-run'],
                    spaceArena: [{ card: 'prototype-tie-advanced', exhausted: true }, { card: 'tieln-fighter', exhausted: true }],
                    resources: 6,
                    hasInitiative: true,
                },
                player2: { groundArena: ['battlefield-marine', 'death-star-stormtrooper'] },
                player3: { groundArena: ['snowtrooper'] },
            });
            const { context } = contextRef;

            takeAction(botFor(context.player1.player.id));

            expect(context.bombingRun).toBeInZone('discard');
            expect(context.battlefieldMarine).toBeInZone('discard');
            expect(context.deathStarStormtrooper).toBeInZone('discard');
            expect(context.snowtrooper).toBeInZone('discard');
            expect(context.prototypeTieAdvanced).toBeInZone('spaceArena');
            expect(context.tielnFighter).toBeInZone('spaceArena');
        });

        it('uses a removal event on the biggest threat, not the first one offered', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['vanquish'],
                    leader: { card: 'darth-vader#dark-lord-of-the-sith', deployed: true, exhausted: true },
                    resources: 10,
                    hasInitiative: true,
                },
                player2: { groundArena: ['battlefield-marine', 'atst'] },
                player3: { groundArena: ['death-star-stormtrooper'] },
            });
            const { context } = contextRef;

            takeAction(botFor(context.player1.player.id));

            expect(context.atst).toBeInZone('discard');
            expect(context.battlefieldMarine).toBeInZone('groundArena');
            expect(context.deathStarStormtrooper).toBeInZone('groundArena');
        });

        it('deploys its leader rather than claim a counter', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'darth-vader#dark-lord-of-the-sith', resources: 7, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            takeAction(botFor(context.player1.player.id));

            expect(context.p1Leader.isDeployableLeader() && context.p1Leader.deployed).toBeTrue();
        });

        it('with no unit in play, plays its unit before the upgrade that needs one', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['snowtrooper', 'ambitions-reward'], resources: 4, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            takeAction(botFor(context.player1.player.id));

            expect(context.snowtrooper).toBeInZone('groundArena');
            expect(context.ambitionsReward).toBeInZone('hand');
        });

        it('takes a trade that defeats a unit and survives, over an attack on a healthy base', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['consular-security-force'], resources: 0, hasInitiative: true },
                player2: { groundArena: ['death-star-stormtrooper'] },
                player3: {},
            });
            const { context } = contextRef;

            takeAction(botFor(context.player1.player.id));

            expect(context.deathStarStormtrooper).toBeInZone('discard');
            expect(context.p2Base.damage).toBe(0);
        });

        it('trades with the smallest unit that defeats the defender, keeping the big one for a base', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['battlefield-marine', 'academy-defense-walker'], resources: 0, hasInitiative: true },
                player2: { groundArena: ['snowtrooper'] },
                player3: {},
            });
            const { context } = contextRef;

            takeAction(botFor(context.player1.player.id));

            expect(context.snowtrooper).toBeInZone('discard');
            expect(context.battlefieldMarine.exhausted).toBeTrue();
            expect(context.academyDefenseWalker.exhausted).toBeFalse();
        });

        // Normal plays the dearest card it can afford, even a heal with nothing to heal, rather than attack
        xit('keeps Repair when nothing is damaged', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['repair'], groundArena: ['battlefield-marine'], resources: 3, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            takeAction(botFor(context.player1.player.id));

            expect(context.repair).toBeInZone('hand');
        });
    });
});
