import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import { HardStrategy } from '../../../server/game/bots/strategies/HardStrategy';
import type { IBotStrategy } from '../../../server/game/bots/strategies/IBotStrategy';

// Bots (roadmap Track B, B4 step 1): boards with a known right answer for the bot's next action, to judge the Hard bot
// by. The bot is player1 and plays one action. The rules-of-thumb bot (Normal) gets four of them wrong, and a comment on
// each says what it does instead; the others guard what Normal already gets right, so that Hard doesn't lose it.
describe('Bot test positions', function () {
    integration(function (contextRef) {
        // the strategy under test
        const createStrategy = (): IBotStrategy => new HardStrategy();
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
        it('in 2v2, claims Blast to defeat both enemy bases and win, rather than deploy its leader', async function () {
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
            context.ignoreUnresolvedActionPhasePrompts = true;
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
        it('keeps Superlaser Blast rather than defeat more of its own units than its opponents\'', async function () {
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
        it('aims Bombing Run at the arena where its opponents\' units are, not its own', async function () {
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

        // two players, so the AT-ST can only be a threat to the bot: with a third, looking ahead Hard would rather leave it
        // to attack the third player, which is fair in free for all
        it('uses a removal event on the biggest threat, not the first one offered', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['vanquish'],
                    leader: { card: 'darth-vader#dark-lord-of-the-sith', deployed: true, exhausted: true },
                    resources: 10,
                    hasInitiative: true,
                },
                player2: { groundArena: ['battlefield-marine', 'atst', 'death-star-stormtrooper'] },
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

        // Normal uses the action too, but any counter would be worth more to Hard than that alone
        it('uses its leader\'s action before it claims a counter, while there are enough left to claim', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'count-dooku#offering-aid', base: { card: 'dagobah-swamp', damage: 5 }, resources: 0 },
                player2: { groundArena: ['wampa'], base: { card: 'dagobah-swamp', damage: 3 } },
                player3: { groundArena: ['atst'], base: { card: 'dagobah-swamp', damage: 8 } },
                player4: { groundArena: ['battlefield-marine'], base: { card: 'dagobah-swamp', damage: 2 }, hasInitiative: true },
            });
            const { context } = contextRef;
            context.player4.clickCard(context.battlefieldMarine);
            context.player4.clickCard(context.p3Base);

            takeAction(botFor(context.player1.player.id));

            expect(context.p1Leader.exhausted).toBeTrue();
            expect(context.player1.findCardsByName('battle-droid').length).toBe(1);
            context.ignoreUnresolvedActionPhasePrompts = true;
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

        // two players, as is the next: free for all, Hard weighs a rival's base above a point of damage (rivalBaseDamage
        // 1.5) and takes the healthy base first, which won more often in self-play there (TRACK-B-BOTS.md, b12)
        it('takes a trade that defeats a unit and survives, over an attack on a healthy base', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['consular-security-force'], resources: 0, hasInitiative: true },
                player2: { groundArena: ['death-star-stormtrooper'] },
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
            });
            const { context } = contextRef;

            takeAction(botFor(context.player1.player.id));

            expect(context.snowtrooper).toBeInZone('discard');
            expect(context.battlefieldMarine.exhausted).toBeTrue();
            expect(context.academyDefenseWalker.exhausted).toBeFalse();
        });

        // Hard that only plays out its own action plays the bigger unit, and the Marine then defeats its base: only looking
        // through the opponent's reply shows that
        it('looking ahead, guards its last HP with a Sentinel rather than play a bigger unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['wampa', 'pyke-sentinel'], resources: 4, hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'], resources: 0 },
            });
            const { context } = contextRef;
            setBaseHp(context.p1Base, 3);

            takeAction(new BotPlayer(context.game, context.player1.player.id, new HardStrategy({ lookAhead: 3 }), seedrandom('hard-positions')));

            expect(context.pykeSentinel).toBeInZone('groundArena');
            expect(context.wampa).toBeInZone('hand');
        });

        // Normal plays the dearest card it can afford, even a heal with nothing to heal, rather than attack
        it('keeps Repair when nothing is damaged', async function () {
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

        // The user's play test (2026-12-15): Hard tried the answer Normal declines at the game's "will have no effect"
        // prompt, scored it level with passing, and used both leader actions to no effect
        it('passes rather than use leader actions the game says will have no effect', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'anakin-skywalker#protect-her-at-all-costs',
                    secondLeader: 'padme-amidala#follow-my-lead',
                    groundArena: [{ card: '501st-veteran', exhausted: true }],
                    hand: ['relief-frigate'],
                    resources: 1,
                },
                player2: { groundArena: ['wampa'], hasInitiative: true },
                player3: { groundArena: ['battlefield-marine'] },
                player4: { spaceArena: ['tieln-fighter'], hand: ['atst'] },
            });
            const { context } = contextRef;

            // every counter is claimed: what is left to player1 is passing, or Anakin's and Padmé's actions, which need two
            // friendly units that entered play this phase
            context.player2.claimInitiative();
            context.player3.clickPrompt('Claim Blast');
            context.player4.clickPrompt('Claim Plan');
            context.player4.clickCard(context.atst);

            const bot = botFor(context.player1.player.id);
            const choice = bot.decide();

            expect(choice.label).toBe('Pass');
            expect(context.p1Leader.exhausted).toBeFalse();
            expect(context.padmeAmidala.exhausted).toBeFalse();
        });
    });
});
