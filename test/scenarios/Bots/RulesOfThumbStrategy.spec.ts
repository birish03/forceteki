import seedrandom from 'seedrandom';
import { BotBoardView } from '../../../server/game/bots/BotBoardView';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import { RulesOfThumbStrategy } from '../../../server/game/bots/strategies/RulesOfThumbStrategy';

// Bots (roadmap Track B, milestone B2): the rules-of-thumb strategy picks among the legal answers by what they are worth
describe('Rules-of-thumb bot', function () {
    integration(function (contextRef) {
        const botFor = (playerId: string) => new BotPlayer(contextRef.context.game, playerId, new RulesOfThumbStrategy(), seedrandom('rules-of-thumb'));

        /** Lets the bot answer until it has nothing left to answer (its turn is over), and returns how many answers it gave */
        const playTurn = (bot: BotPlayer, limit = 30) => {
            let answers = 0;
            for (let choice = bot.decide(); choice && answers < limit; choice = bot.decide()) {
                bot.sendCommand(choice.command);
                answers++;
            }
            return answers;
        };

        it('plays the dearest card it can afford', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['battlefield-marine', 'wampa', 'avenger#hunting-star-destroyer'], resources: 6, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            playTurn(botFor(context.player1.player.id));

            expect(context.wampa).toBeInZone('groundArena');
            expect(context.battlefieldMarine).toBeInZone('hand');
            expect(context.avenger).toBeInZone('hand');
            expect(context.player2).toBeActivePlayer();
        });

        describe('keeps its Credits for what its resources can\'t pay:', function () {
            it('it plays a unit with resources alone when it has enough', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['wampa'], resources: 5, credits: 3, hasInitiative: true },
                    player2: {},
                    player3: {},
                });
                const { context } = contextRef;

                playTurn(botFor(context.player1.player.id));

                expect(context.wampa).toBeInZone('groundArena');
                expect(context.player1.player.creditTokenCount).toBe(3);
                expect(context.player1.player.readyResourceCount).toBe(1);
            });

            it('it uses as few as it can otherwise', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['wampa'], resources: 3, credits: 3, hasInitiative: true },
                    player2: {},
                    player3: {},
                });
                const { context } = contextRef;

                playTurn(botFor(context.player1.player.id));

                expect(context.wampa).toBeInZone('groundArena');
                expect(context.player1.player.creditTokenCount).toBe(2);
                expect(context.player1.player.readyResourceCount).toBe(0);
            });
        });

        it('takes a trade that defeats a unit and survives over an attack on a base', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'], resources: 2, hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'] },
                player3: {},
            });
            const { context } = contextRef;

            playTurn(botFor(context.player1.player.id));

            expect(context.battlefieldMarine).toBeInZone('discard');
            expect(context.wampa.damage).toBe(3);
            expect(context.p2Base.damage).toBe(1); // Wampa's Overwhelm
            expect(context.p3Base.damage).toBe(0);
        });

        it('finishes off a low player when the heal leaves it on top', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'], resources: 2, hasInitiative: true },
                player2: { base: { card: 'administrators-tower', damage: 27 } },
                player3: { base: { card: 'jedha-city', damage: 5 } },
            });
            const { context } = contextRef;

            playTurn(botFor(context.player1.player.id));

            expect(context.player2.player.isEliminated).toBeTrue();
            expect(context.p3Base.damage).toBe(5);
        });

        it('claims the Restore counter (a house rule) when its own base is the lowest near the end', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                houseRules: { creditCounter: true, restoreCounter: true },
                player1: { base: { card: 'administrators-tower', damage: 25 }, resources: 0, hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: {},
            });
            const { context } = contextRef;

            playTurn(botFor(context.player1.player.id));

            expect(context.getChatLogs(3).join('\n')).toContain('player1 claims the Restore counter and passes');
            expect(context.p1Base.damage).toBe(24);
        });

        it('leaves the Restore counter while its own base is undamaged', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                houseRules: { creditCounter: true, restoreCounter: true },
                player1: { resources: 0, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            playTurn(botFor(context.player1.player.id));

            const log = context.getChatLogs(3).join('\n');
            expect(log).toContain('player1 claims the');
            expect(log).not.toContain('player1 claims the Restore counter');
        });

        it('leaves a low player alone when finishing them would hand the win to someone well ahead, and goes after the leader', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'], base: { card: 'kestro-city', damage: 20 }, resources: 2, hasInitiative: true },
                player2: { base: { card: 'administrators-tower', damage: 27 } },
                player3: {},
            });
            const { context } = contextRef;

            playTurn(botFor(context.player1.player.id));

            expect(context.player2.player.isEliminated).toBeFalse();
            expect(context.p2Base.damage).toBe(27);
            expect(context.p3Base.damage).toBe(4);
        });

        it('uses a harmful event on the most threatening enemy unit, not its own', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: { card: 'darth-vader#dark-lord-of-the-sith', deployed: true, exhausted: true },
                    hand: ['vanquish'],
                    groundArena: [{ card: 'battlefield-marine', exhausted: true }],
                    resources: 20,
                    hasInitiative: true,
                },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['atst'] },
            });
            const { context } = contextRef;

            playTurn(botFor(context.player1.player.id));

            expect(context.vanquish).toBeInZone('discard');
            expect(context.atst).toBeInZone('discard');
            expect(context.wampa).toBeInZone('groundArena');
            expect(context.battlefieldMarine).toBeInZone('groundArena');
        });

        it('chooses 2 players from a list of names by selecting itself and one opponent, then Done', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'count-dooku#offering-aid', base: { card: 'echo-base', damage: 6 }, resources: 1, hasInitiative: true },
                player2: { base: { card: 'jabbas-palace', damage: 3 } },
                player3: { base: { card: 'tarkintown', damage: 4 } },
                player4: { base: { card: 'chopper-base', damage: 5 } },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.countDooku);
            expect(context.player1).toHaveExactPromptButtons(['You', 'player2', 'player3', 'player4', 'Done', 'Cancel']);

            // a heal and a Battle Droid for itself, and for one opponent rather than two; one click per player, then Done
            const answers = playTurn(botFor(context.player1.player.id));

            expect(answers).toBe(3);
            expect(context.p1Base.damage).toBe(5);
            expect(context.player1.findCardsByName('battle-droid').length).toBe(1);
            expect([context.player2, context.player3, context.player4]
                .map((player) => player.findCardsByName('battle-droid').length)
                .reduce((sum, droids) => sum + droids, 0)).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });

        it('gives the Credit an ability makes an opponent create to the opponent furthest behind', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'vel-sartha#aldhani-insurgent', groundArena: ['battlefield-marine'], resources: 0, hasInitiative: true },
                player2: { base: { card: 'jabbas-palace', damage: 20 } },
                player3: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.velSartha);
            context.player1.clickCard(context.battlefieldMarine);
            playTurn(botFor(context.player1.player.id));

            expect(context.player2.player.creditTokenCount).toBe(1);
            expect(context.player3.player.creditTokenCount).toBe(0);
        });

        it('splits divided damage to defeat what it can', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: [{ card: 'battlefield-marine', upgrades: ['vambrace-flamethrower'] }], hasInitiative: true },
                player2: { groundArena: ['consular-security-force'] },
                player3: { groundArena: ['death-star-stormtrooper'] },
            });
            const { context } = contextRef;

            // the attack is chosen here; the bot only answers the damage it divides
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p2Base);

            expect(playTurn(botFor(context.player1.player.id))).toBe(1);

            expect(context.deathStarStormtrooper).toBeInZone('discard');
            expect(context.consularSecurityForce.damage).toBe(2);
            expect(context.player2).toBeActivePlayer();
        });

        it('doesn\'t use an ability that damages its own base', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'satine-kryze#standing-on-principles',
                    groundArena: [{ card: 'wampa', damage: 2, exhausted: true }],
                    resources: 0,
                    hasInitiative: true,
                },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            const bot = botFor(context.player1.player.id);
            expect(bot.getChoices().some((choice) => choice.cardUuid === context.satineKryze.uuid)).toBeTrue();

            const choice = bot.decide();
            expect(choice.label).toMatch(/^Claim /);
        });

        describe('resources the way a player does:', function () {
            /**
             * Passes to the regroup phase, where everyone draws two cards and then resources, lets player1's bot
             * resource (and the other players resource nothing), and returns the names of the cards it resourced
             */
            const resourceWithBot = () => {
                const { context } = contextRef;
                context.moveToRegroupPhase();
                const before = new Set(context.player1.player.resources.map((card) => card.uuid));
                playTurn(botFor(context.player1.player.id));

                // the cards chosen go into the resources once everyone has chosen
                context.player2.clickDone();
                context.player3.clickDone();
                return context.player1.player.resources.filter((card) => !before.has(card.uuid)).map((card) => card.internalName);
            };

            it('early on, a card it can\'t play for several rounds', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['death-star-stormtrooper', 'wampa', 'atst', 'open-fire'], deck: ['tieln-fighter', 'tieln-fighter', 'tieln-fighter'], resources: 2 },
                    player2: {},
                    player3: {},
                });

                expect(resourceWithBot()).toEqual(['atst']);
            });

            it('early on, with nothing that dear, an event rather than a unit', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['death-star-stormtrooper', 'wampa', 'open-fire'], deck: ['tieln-fighter', 'tieln-fighter', 'tieln-fighter'], resources: 2 },
                    player2: {},
                    player3: {},
                });

                expect(resourceWithBot()).toEqual(['open-fire']);
            });

            it('in mid game, with many units in play, a unit, keeping the events they can use', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['wampa', 'wampa', 'death-star-stormtrooper'],
                        hand: ['open-fire', 'tieln-fighter'],
                        deck: ['force-choke', 'force-choke', 'force-choke'],
                        resources: 5,
                    },
                    player2: {},
                    player3: {},
                });

                expect(resourceWithBot()).toEqual(['tieln-fighter']);
            });

            it('in mid game, with no units in play, an event, keeping its units for the board', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['wampa', 'open-fire'], deck: ['tieln-fighter', 'tieln-fighter', 'tieln-fighter'], resources: 5 },
                    player2: {},
                    player3: {},
                });

                expect(resourceWithBot()).toEqual(['open-fire']);
            });

            it('late, a little unit, keeping its big ones', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['wampa'], hand: ['death-star-stormtrooper', 'atst'], deck: ['wampa', 'wampa', 'wampa'], resources: 8 },
                    player2: {},
                    player3: {},
                });

                expect(resourceWithBot()).toEqual(['death-star-stormtrooper']);
            });

            it('late, with no units in play, a card it couldn\'t play next round, keeping one it can', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['death-star-stormtrooper', 'avenger#hunting-star-destroyer'], deck: ['wampa', 'wampa', 'wampa'], resources: 7 },
                    player2: {},
                    player3: {},
                });

                // Avenger costs 9, and 2 more for the Vigilance its leader and base lack
                expect(resourceWithBot()).toEqual(['avenger#hunting-star-destroyer']);
            });
        });

        it('sees only what a player at the table could see', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['wampa'], deck: ['atst'], hasInitiative: true },
                player2: { hand: ['vanquish'], deck: ['resupply'], groundArena: ['battlefield-marine'] },
                player3: {},
            });
            const { context } = contextRef;

            const view = new BotBoardView(context.game, context.player1.player);

            expect(view.visibleCard(context.wampa.uuid)).toBe(context.wampa);
            expect(view.visibleCard(context.battlefieldMarine.uuid)).toBe(context.battlefieldMarine);
            expect(view.visibleCard(context.vanquish.uuid)).toBeNull();
            expect(view.visibleCard(context.resupply.uuid)).toBeNull();
            expect(view.visibleCard(context.atst.uuid)).toBeNull();
        });
    });
});
