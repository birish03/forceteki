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
