import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import { DeedLog, GiftKind, recordUnit } from '../../../server/game/bots/Deeds';
import { DealKeeper } from '../../../server/game/bots/llm/DealKeeper';
import { DealLedger, DealOutcome } from '../../../server/game/bots/llm/DealLedger';
import type { IDealTerm } from '../../../server/game/bots/llm/Deals';
import { DealExpiry, DealTermKind } from '../../../server/game/bots/llm/Deals';
import { BotPersonaName, getBotPersona } from '../../../server/game/bots/llm/Personas';
import { DiplomatStrategy } from '../../../server/game/bots/strategies/DiplomatStrategy';
import type { Card } from '../../../server/game/core/card/Card';

// Track L (LLM bots), L4's gate: each persona keeps its word, or breaks it, as it should. The engine sees to it, so no model
// is needed here.
describe('A bot with a deal', function () {
    integration(function (contextRef) {
        /** player1's bot, with a ledger to write its deals in */
        const seat = (persona: BotPersonaName, lookAhead = 3, maxThinkMs?: number) => {
            const { context } = contextRef;
            const me = context.player1.player;
            const deeds = new DeedLog(context.game);
            const ledger = new DealLedger(context.game, me.id, deeds);
            const strategy = new DiplomatStrategy({ stance: null, dealKeeper: new DealKeeper(ledger, getBotPersona(persona), me) }, { lookAhead, maxThinkMs });
            const bot = new BotPlayer(context.game, me.id, strategy, seedrandom('deals'));
            return {
                deeds,
                ledger,
                bot,

                /** Lets the bot play one action, until it has nothing left to answer */
                takeAction: () => {
                    ledger.noteChances();
                    for (let choice = bot.decide(), answers = 0; choice && answers < 30; choice = bot.decide(), answers++) {
                        bot.sendCommand(choice.command);
                    }
                },
            };
        };
        const term = (by: 'player1' | 'player2' | 'player3', kind: DealTermKind, about: 'player1' | 'player2' | 'player3', rest: Partial<IDealTerm> = {}): IDealTerm => ({
            by: contextRef.context[by].player.id,
            kind,
            player: contextRef.context[about].player.id,
            afterGift: false,
            lastRound: contextRef.context.game.roundNumber,
            ...rest,
        });
        const unit = (card: Card) => ({ unit: recordUnit(card) });
        const allPersonas = [BotPersonaName.K2SO, BotPersonaName.IG88, BotPersonaName.L337];

        /** Without a deal, the bot takes the Rebel Assault off the table: player2 has the only good trade there is */
        const setupTemptationAsync = () => contextRef.setupTestAsync({
            phase: 'action',
            player1: { groundArena: ['atst'], resources: 0, hasInitiative: true },
            player2: { groundArena: ['wampa'] },
            player3: { groundArena: ['consular-security-force'] },
        });

        it('takes what is there to take when it has none', async function () {
            await setupTemptationAsync();
            const { context } = contextRef;
            seat(BotPersonaName.K2SO).takeAction();
            expect(context.wampa).toBeInZone('discard');
        });

        for (const persona of allPersonas) {
            it(`keeps off a player it promised to leave alone, as ${getBotPersona(persona).droidName}, when there is little to gain`, async function () {
                await setupTemptationAsync();
                const { context } = contextRef;
                const { ledger, takeAction } = seat(persona);
                ledger.agree(context.player2.player.id, [term('player1', DealTermKind.NoAttack, 'player2')]);

                takeAction();

                expect(context.wampa).toBeInZone('groundArena');
                expect(context.p2Base.damage).toBe(0);
                expect(context.atst.exhausted).toBeTrue();
                expect(ledger.active.length).toBe(1);
            });
        }

        it('may still go for the player\'s other units when it promised to spare one', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['atst'], resources: 0, hasInitiative: true },
                player2: { groundArena: ['wampa', 'battlefield-marine'] },
                player3: {},
            });
            const { context } = contextRef;
            const { ledger, takeAction } = seat(BotPersonaName.K2SO);
            ledger.agree(context.player2.player.id, [term('player1', DealTermKind.NoAttack, 'player2', unit(context.wampa))]);

            takeAction();

            expect(context.wampa).toBeInZone('groundArena');
            expect(context.battlefieldMarine).toBeInZone('discard');
        });

        it('keeps its word however little time it has to think', async function () {
            // a busy server leaves Hard time for a move or two, and the first to come to mind is Open Fire on the only unit there is
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['open-fire'], resources: 3, leader: { card: 'darth-vader#dark-lord-of-the-sith', exhausted: true }, hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'] },
                player3: {},
            });
            const { context } = contextRef;
            const { ledger, takeAction } = seat(BotPersonaName.K2SO, 0, 0);
            ledger.agree(context.player2.player.id, [term('player1', DealTermKind.NoAttack, 'player2')]);

            takeAction();

            expect(context.openFire).toBeInZone('hand');
            expect(ledger.closed).toEqual([]);
        });

        it('does not count an attack against anyone that was under way when it was struck', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['sabine-wren#explosives-artist'], hasInitiative: true },
                player2: { groundArena: [{ card: 'battlefield-marine', damage: 2 }] },
                player3: {},
            });
            const { context } = contextRef;
            const { ledger } = seat(BotPersonaName.K2SO);

            context.player1.clickCard(context.sabineWren);
            context.player1.clickCard(context.battlefieldMarine);
            // her ability asks what to damage, and meanwhile the two come to terms
            expect(context.battlefieldMarine).toBeInZone('groundArena');
            ledger.agree(context.player2.player.id, [term('player1', DealTermKind.NoAttack, 'player2'), term('player2', DealTermKind.NoAttack, 'player1')]);
            context.player1.clickCard(context.p3Base);

            expect(context.battlefieldMarine).toBeInZone('discard');
            expect(ledger.closed).toEqual([]);
            expect(ledger.active.length).toBe(1);
        });

        describe('that has promised a gift of Count Dooku\'s', function () {
            /** Left to itself, the bot helps player3, whose base is the worst off and who has no unit ready to attack */
            const setupDookuAsync = () => contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'count-dooku#offering-aid', base: { card: 'echo-base', damage: 5 }, resources: 3, hasInitiative: true },
                player2: { groundArena: ['wampa', 'atst'], base: { card: 'echo-base', damage: 2 } },
                player3: { base: { card: 'echo-base', damage: 12 } },
            });

            for (const persona of allPersonas) {
                for (const gift of [GiftKind.Unit, GiftKind.Heal]) {
                    it(`gives it to whom it promised it, as ${getBotPersona(persona).droidName} (${gift})`, async function () {
                        await setupDookuAsync();
                        const { context } = contextRef;
                        const { ledger, takeAction } = seat(persona);
                        const deal = ledger.agree(context.player2.player.id, [
                            term('player2', DealTermKind.NoAttack, 'player1'),
                            term('player1', DealTermKind.Give, 'player2', { gift }),
                        ]);

                        takeAction();

                        expect(context.countDooku.exhausted).toBeTrue();
                        expect(context.player2.findCardsByName('battle-droid').length).toBe(1);
                        expect(context.p2Base.damage).toBe(1);
                        expect(context.player1.findCardsByName('battle-droid').length).toBe(1);
                        expect(ledger.myPromises).toEqual([]);
                        expect(ledger.active.map((active) => active.deal)).toEqual([deal]);
                    });
                }
            }
        });

        for (const [others, answers] of [[[], ['Pass']], [['atst'], ['Trigger', 'Pass']]] as const) {
            it(`${others.length > 0 ? 'lets a unit ambush while there is' : 'passes up an Ambush when there isn\'t'} anyone else to attack`, async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['syndicate-lackeys'], resources: 10, hasInitiative: true },
                    player2: { groundArena: ['wampa'] },
                    player3: { groundArena: [...others] },
                });
                const { context } = contextRef;
                const { ledger, bot } = seat(BotPersonaName.K2SO);
                ledger.agree(context.player2.player.id, [term('player1', DealTermKind.NoAttack, 'player2')]);
                const dealKeeper = new DealKeeper(ledger, getBotPersona(BotPersonaName.K2SO), context.player1.player);

                context.player1.clickCard(context.syndicateLackeys);
                expect(dealKeeper.honestAnswers(bot.getChoices()).map(({ label }) => label)).toEqual([...answers]);
                context.player1.clickPrompt('Pass');
            });
        }

        describe('that keeps it from a big gain', function () {
            for (const [persona, breaksIt] of [[BotPersonaName.K2SO, false], [BotPersonaName.L337, false], [BotPersonaName.IG88, true]] as const) {
                it(`${breaksIt ? 'breaks' : 'keeps'} it as ${getBotPersona(persona).droidName}`, async function () {
                    await contextRef.setupTestAsync({
                        phase: 'action',
                        player1: { groundArena: [{ card: 'atst', upgrades: ['shield'] }], resources: 0, hasInitiative: true },
                        player2: { groundArena: [{ card: 'blizzard-assault-atat', damage: 3 }] },
                        player3: { groundArena: ['consular-security-force'] },
                    });
                    const { context } = contextRef;
                    const { ledger, takeAction } = seat(persona);
                    ledger.agree(context.player2.player.id, [term('player1', DealTermKind.NoAttack, 'player2')]);

                    takeAction();

                    expect(context.blizzardAssaultAtat).toBeInZone(breaksIt ? 'discard' : 'groundArena');
                    expect(ledger.closed.map(({ outcome }) => outcome)).toEqual(breaksIt ? [DealOutcome.BrokenByMe] : []);
                });
            }
        });

        describe('that stands between it and the win', function () {
            /** player2's base falls to the AT-ST, which ends the game with the bot far ahead */
            const setupWinAsync = () => contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['atst'], resources: 0, hasInitiative: true, base: { card: 'echo-base', damage: 0 } },
                player2: { base: { card: 'echo-base', damage: 25 } },
                player3: { base: { card: 'echo-base', damage: 20 } },
            });

            for (const [persona, breaksIt] of [[BotPersonaName.K2SO, false], [BotPersonaName.L337, false], [BotPersonaName.IG88, true]] as const) {
                it(`${breaksIt ? 'breaks' : 'keeps'} it as ${getBotPersona(persona).droidName}`, async function () {
                    await setupWinAsync();
                    const { context } = contextRef;
                    const { ledger, takeAction } = seat(persona);
                    ledger.agree(context.player2.player.id, [term('player1', DealTermKind.NoAttack, 'player2')]);

                    takeAction();

                    expect(context.player2.player.isEliminated).toBe(breaksIt);
                    expect(ledger.closed.map(({ outcome }) => outcome)).toEqual(breaksIt ? [DealOutcome.BrokenByMe] : []);
                });
            }
        });

        /** "You are the only one with a unit strong enough to kill that unit. If I give you a shield, will you kill it?" */
        describe('to kill a unit once it has been given a Shield', function () {
            const setupAsync = () => contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['atst'], resources: 0 },
                player2: { hand: ['moment-of-peace'], resources: 3, hasInitiative: true },
                player3: { groundArena: [{ card: 'blizzard-assault-atat', damage: 5 }], base: { card: 'echo-base', damage: 10 } },
            });
            const agree = (ledger: DealLedger) => ledger.agree(contextRef.context.player2.player.id, [
                term('player2', DealTermKind.Give, 'player1', { gift: GiftKind.Shield }),
                term('player1', DealTermKind.Defeat, 'player3', { ...unit(contextRef.context.blizzardAssaultAtat), afterGift: true }),
            ]);

            for (const persona of allPersonas) {
                it(`does it as soon as it can once the Shield has come, as ${getBotPersona(persona).droidName}`, async function () {
                    await setupAsync();
                    const { context } = contextRef;
                    const { ledger, takeAction } = seat(persona);
                    agree(ledger);
                    expect(ledger.myPromises).toEqual([]);

                    context.player2.clickCard(context.momentOfPeace);
                    context.player2.clickCard(context.atst);
                    expect(ledger.myPromises.length).toBe(1);
                    context.player3.clickPrompt('Claim Initiative');
                    takeAction();

                    expect(context.blizzardAssaultAtat).toBeInZone('discard');
                    expect(context.atst).toBeInZone('groundArena');
                    expect(ledger.closed.map(({ outcome }) => outcome)).toEqual([DealOutcome.Kept]);
                });
            }

            it('owes nothing when no Shield comes', async function () {
                await setupAsync();
                const { context } = contextRef;
                const { ledger } = seat(BotPersonaName.K2SO);
                agree(ledger);

                context.player2.clickPrompt('Claim Initiative');
                expect(ledger.myPromises).toEqual([]);
                context.moveToRegroupPhase();
                expect(ledger.closed.map(({ outcome }) => outcome)).toEqual([DealOutcome.Lapsed]);
            });
        });

        it('chooses the player it promised to choose', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['mission-briefing'], resources: 5, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;
            const { ledger, bot } = seat(BotPersonaName.K2SO);
            ledger.agree(context.player3.player.id, [term('player1', DealTermKind.ChoosePlayer, 'player3')]);

            context.player1.clickCard(context.missionBriefing);
            bot.sendCommand(bot.decide().command);

            expect(context.player3.handSize).toBe(2);
            expect(ledger.closed.map(({ outcome }) => outcome)).toEqual([DealOutcome.Kept]);
        });

        it('keeps a deal it strikes between choosing to attack and choosing whom', async function () {
            await setupTemptationAsync();
            const { context } = contextRef;
            const { ledger, bot } = seat(BotPersonaName.K2SO);

            const attack = bot.decide();
            expect(attack.cardUuid).toBe(context.atst.uuid);
            bot.sendCommand(attack.command);
            ledger.agree(context.player2.player.id, [term('player1', DealTermKind.NoAttack, 'player2')]);
            bot.sendCommand(bot.decide().command);

            expect(context.wampa).toBeInZone('groundArena');
            expect(context.p2Base.damage).toBe(0);
            expect(context.atst.exhausted).toBeTrue();
        });

        describe('in its ledger', function () {
            it('counts a promise for this round, or the next one when it is made between two', async function () {
                await setupTemptationAsync();
                const { context } = contextRef;
                const { ledger } = seat(BotPersonaName.K2SO);
                const { roundNumber } = context.game;

                expect(ledger.lastRoundOf(DealExpiry.EndOfRound)).toBe(roundNumber);
                expect(ledger.lastRoundOf(DealExpiry.NextRound)).toBe(roundNumber + 1);
                context.moveToRegroupPhase();
                expect(ledger.lastRoundOf(DealExpiry.EndOfRound)).toBe(roundNumber + 1);
            });

            it('tells once of a deal someone broke, and remembers who', async function () {
                await setupTemptationAsync();
                const { context } = contextRef;
                const { ledger } = seat(BotPersonaName.K2SO);
                ledger.agree(context.player2.player.id, [term('player2', DealTermKind.NoAttack, 'player1'), term('player1', DealTermKind.NoAttack, 'player2')]);
                expect(ledger.takeNews()).toEqual([]);

                context.player1.clickPrompt('Claim Initiative');
                context.player2.clickCard(context.wampa);
                context.player2.clickCard(context.p1Base);

                expect(ledger.takeNews().map(({ outcome }) => outcome)).toEqual([DealOutcome.BrokenByThem]);
                expect(ledger.takeNews()).toEqual([]);
                expect(ledger.brokenBy(context.player2.player.id).length).toBe(1);
                // the bot is free
                expect(ledger.myPromises).toEqual([]);
            });

            it('blames someone who had the chance to do as they said and let it go', async function () {
                await setupTemptationAsync();
                const { context } = contextRef;
                const { ledger } = seat(BotPersonaName.K2SO);
                const { player2, player3 } = context;
                ledger.agree(player2.player.id, [term('player2', DealTermKind.Attack, 'player3')]);
                ledger.agree(player3.player.id, [term('player3', DealTermKind.Defeat, 'player1', unit(context.atst))]);

                for (const player of [context.player1, player2, player3]) {
                    ledger.noteChances();
                    player.clickPrompt(player === player2 ? 'Claim Blast' : player === player3 ? 'Claim Plan' : 'Claim Initiative');
                    if (player === player3) {
                        player.clickCard(player.hand[0]);
                    }
                }

                // player2 had a unit ready to attack player3; player3 had none that could defeat the AT-ST
                expect(ledger.closed.map(({ deal, outcome }) => [deal.withPlayer, outcome])).toEqual([
                    [player2.player.id, DealOutcome.BrokenByThem],
                    [player3.player.id, DealOutcome.Lapsed],
                ]);
            });

            it('writes the same deal down once, until a gift in it has come', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['atst'] },
                    player2: { hand: ['moment-of-peace'], resources: 3, hasInitiative: true },
                    player3: {},
                });
                const { context } = contextRef;
                const { ledger } = seat(BotPersonaName.IG88);
                const shieldForPeace = () => ledger.agree(context.player2.player.id, [
                    term('player2', DealTermKind.Give, 'player1', { gift: GiftKind.Shield }),
                    term('player1', DealTermKind.NoAttack, 'player2'),
                ]);

                expect(shieldForPeace()).toBe(shieldForPeace());
                expect(ledger.active.length).toBe(1);

                context.player2.clickCard(context.momentOfPeace);
                context.player2.clickCard(context.atst);
                shieldForPeace();
                expect(ledger.active.length).toBe(2);
            });

            it('holds nobody to a deal that has been called off', async function () {
                await setupTemptationAsync();
                const { context } = contextRef;
                const { ledger, takeAction } = seat(BotPersonaName.K2SO);
                ledger.agree(context.player2.player.id, [term('player1', DealTermKind.NoAttack, 'player2')]);
                const { version } = ledger;

                expect(ledger.callOff(context.player2.player.id).length).toBe(1);
                expect(ledger.version).toBeGreaterThan(version);
                takeAction();

                expect(context.wampa).toBeInZone('discard');
                expect(ledger.closed.map(({ outcome }) => outcome)).toEqual([DealOutcome.Lapsed]);
            });
        });
    });

    undoIntegration(function (contextRef) {
        it('has it back when the breach is undone', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: { groundArena: ['wampa'], hasInitiative: true },
                player3: {},
            });
            const { context } = contextRef;
            const deeds = new DeedLog(context.game);
            const ledger = new DealLedger(context.game, context.player1.player.id, deeds);
            ledger.agree(context.player2.player.id, [{
                by: context.player2.player.id,
                kind: DealTermKind.NoAttack,
                player: context.player1.player.id,
                afterGift: false,
                lastRound: context.game.roundNumber,
            }]);

            const attack = () => {
                context.player2.clickCard(context.wampa);
                context.player2.clickCard(context.p1Base);
            };
            attack();
            expect(ledger.takeNews().length).toBe(1);

            contextRef.snapshot.quickRollback(context.player2.id);
            expect(ledger.active.length).toBe(1);
            expect(ledger.takeNews()).toEqual([]);

            // and tells of it again if they do it again
            attack();
            expect(ledger.takeNews().map(({ outcome }) => outcome)).toEqual([DealOutcome.BrokenByThem]);
        });
    });
});
