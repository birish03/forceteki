import type { IDeed } from '../../../server/game/bots/Deeds';
import { DeedKind, DeedLog, DeedSource, GiftKind, observeDeeds } from '../../../server/game/bots/Deeds';

// Track L (LLM bots), L4: what the players do to each other and for each other, as the bots' deals and grudges read it
describe('Deeds at the table', function () {
    const watch = (contextRef: SwuTestContextRef) => new DeedLog(contextRef.context.game);

    integration(function (contextRef) {
        /** The deeds of a log without their numbers, with players by name */
        const deedsOf = (log: DeedLog) => log.deeds.map((deed) => summaryOf(deed));
        const summaryOf = ({ kind, by, to, unit, amount, gift, chosen, via }: IDeed): Record<string, unknown> => {
            const { context } = contextRef;
            const name = (id: string) => ['player1', 'player2', 'player3'].find((player) => context[player].player.id === id);
            return {
                kind, by: name(by), to: name(to), via,
                ...(unit && { unit: unit.title }),
                ...(amount !== undefined && { amount }),
                ...(gift && { gift }),
                ...(chosen && { chosen: chosen.map(name) }),
            };
        };
        it('tell what a player went for from what went off in someone else\'s action', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'], hand: ['vanquish'], resources: 10, hasInitiative: true },
                player2: { groundArena: ['assassin-probe', 'atst'] },
                player3: {},
            });
            const { context } = contextRef;
            const log = watch(contextRef);
            context.exhaustCard(context.wampa);
            context.setDamage(context.wampa, 4);

            // the Probe's last act is to damage every exhausted enemy
            context.player1.clickCard(context.vanquish);
            context.player1.clickCard(context.assassinProbe);
            expect(context.wampa).toBeInZone('discard');
            const removals = log.deeds.filter(({ kind }) => kind === DeedKind.Remove);
            expect(removals.map(({ unit, inOwnAction }) => [unit.title, inOwnAction])).toEqual([['Assassin Probe', true], ['Wampa', false]]);
        });

        it('are nobody\'s when a unit\'s own player hands it over', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['c3po#die-jedi-dogs'], resources: 10, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;
            const log = watch(contextRef);

            context.player1.clickCard(context.c3po);
            context.player1.clickPrompt('player2');
            expect(context.c3po.controller).toBe(context.player2.player);
            expect(deedsOf(log).filter(({ kind }) => kind !== DeedKind.Choice)).toEqual([]);
        });

        it('are an attack and what it does: base damage, or a unit lost by whoever was attacked', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa', 'battlefield-marine'], hasInitiative: true },
                player2: { groundArena: ['death-star-stormtrooper'] },
                player3: { groundArena: ['atst'] },
            });
            const { context } = contextRef;
            const log = watch(contextRef);

            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p2Base);
            expect(deedsOf(log)).toEqual([
                { kind: DeedKind.Attack, by: 'player1', to: 'player2', via: 'Wampa' },
                { kind: DeedKind.BaseDamage, by: 'player1', to: 'player2', via: 'Wampa', amount: 4 },
            ]);

            context.player2.clickCard(context.deathStarStormtrooper);
            context.player2.clickCard(context.battlefieldMarine);
            // each falls to the other, but only the one attacked was gone after
            expect(deedsOf(log).slice(2)).toEqual([
                { kind: DeedKind.Attack, by: 'player2', to: 'player1', via: 'Death Star Stormtrooper', unit: 'Battlefield Marine' },
                { kind: DeedKind.Remove, by: 'player2', to: 'player1', via: 'Death Star Stormtrooper', unit: 'Battlefield Marine' },
            ]);
            expect(log.deeds[3].unit.value).toBe(9);
        });

        it('are every unit a board wipe takes from someone, and whose card did it', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['single-reactor-ignition'], groundArena: ['atst'], resources: 20, hasInitiative: true },
                player2: { groundArena: ['wampa', 'battlefield-marine'] },
                player3: { groundArena: ['death-star-stormtrooper'] },
            });
            const { context } = contextRef;
            const log = watch(contextRef);

            context.player1.clickCard(context.singleReactorIgnition);

            const removed = deedsOf(log).filter(({ kind }) => kind === DeedKind.Remove);
            expect(removed).toEqual(jasmine.arrayWithExactContents([
                { kind: DeedKind.Remove, by: 'player1', to: 'player2', via: 'Single Reactor Ignition', unit: 'Wampa' },
                { kind: DeedKind.Remove, by: 'player1', to: 'player2', via: 'Single Reactor Ignition', unit: 'Battlefield Marine' },
                { kind: DeedKind.Remove, by: 'player1', to: 'player3', via: 'Single Reactor Ignition', unit: 'Death Star Stormtrooper' },
            ]));
            expect(deedsOf(log).filter(({ kind }) => kind === DeedKind.BaseDamage)
                .map(({ to, amount }) => [to, amount])).toEqual([['player2', 2], ['player3', 1]]);
        });

        it('are gifts: a token unit, a heal, a Shield, a Credit and cards, but not what someone gives themselves', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'count-dooku#offering-aid', secondLeader: 'vel-sartha#aldhani-insurgent', hand: ['moment-of-peace', 'mission-briefing', 'repair'], resources: 20, hasInitiative: true, base: { card: 'echo-base', damage: 5 } },
                player2: { groundArena: ['wampa'], base: { card: 'echo-base', damage: 5 } },
                player3: { hand: ['confiscate'] },
            });
            const { context } = contextRef;
            const log = watch(contextRef);
            const letOthersPass = () => {
                context.player2.claimInitiative();
                context.player3.clickPrompt('Claim Blast');
            };

            context.player1.clickCard(context.countDookuOfferingAid);
            context.player1.clickPrompt('Choose 2 players. They each heal 1 damage from their base and create a Battle Droid token');
            context.player1.clickPrompt('You');
            context.player1.clickPrompt('player2');
            context.player1.clickPrompt('Done');

            expect(deedsOf(log)).toEqual(jasmine.arrayWithExactContents([
                { kind: DeedKind.Choice, by: 'player1', to: 'player1', via: 'Count Dooku', chosen: ['player1', 'player2'] },
                { kind: DeedKind.Gift, by: 'player1', to: 'player2', via: 'Count Dooku', gift: GiftKind.Heal, amount: 1 },
                { kind: DeedKind.Gift, by: 'player1', to: 'player2', via: 'Count Dooku', gift: GiftKind.Unit, amount: 1 },
            ]));

            letOthersPass();
            let seen = log.deeds.length;
            const fresh = () => {
                const deeds = deedsOf(log).slice(seen);
                seen = log.deeds.length;
                return deeds;
            };
            fresh();

            context.player1.clickCard(context.momentOfPeace);
            context.player1.clickCard(context.wampa);
            expect(fresh()).toEqual([{ kind: DeedKind.Gift, by: 'player1', to: 'player2', via: 'Moment of Peace', gift: GiftKind.Shield, amount: 1, unit: 'Wampa' }]);

            context.player1.clickCard(context.missionBriefing);
            context.player1.clickPrompt('Opponent: player2');
            expect(fresh()).toEqual(jasmine.arrayWithExactContents([
                { kind: DeedKind.Gift, by: 'player1', to: 'player2', via: 'Mission Briefing', gift: GiftKind.Card, amount: 2 },
                { kind: DeedKind.Choice, by: 'player1', to: 'player2', via: 'Mission Briefing', chosen: ['player2'] },
            ]));

            context.player1.clickCard(context.velSarthaAldhaniInsurgent);
            context.player1.clickPrompt('Give an experience token to a unit, an opponent creates a Credit token');
            context.player1.clickCard(context.wampa);
            context.player1.clickPrompt('player2');
            expect(fresh().filter(({ kind }) => kind === DeedKind.Gift)).toEqual([
                { kind: DeedKind.Gift, by: 'player1', to: 'player2', via: 'Vel Sartha', gift: GiftKind.Experience, amount: 1, unit: 'Wampa' },
                { kind: DeedKind.Gift, by: 'player1', to: 'player2', via: 'Vel Sartha', gift: GiftKind.Credit, amount: 1 },
            ]);
        });
    });

    undoIntegration(function (contextRef) {
        it('are only what really happens: not what a bot tries out, nor what is undone', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'], hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;
            const { game } = context;
            const log = watch(contextRef);
            const attack = () => {
                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.p2Base);
            };

            const tried: DeedKind[] = [];
            const stop = observeDeeds(game, DeedSource.Simulation, (deed) => tried.push(deed.kind));
            game.simulate(attack, { seed: 'deeds', seenBy: context.player1.player });
            stop();
            expect(tried).toEqual([DeedKind.Attack, DeedKind.BaseDamage]);
            expect(log.deeds).toEqual([]);

            attack();
            expect(log.deeds.length).toBe(2);
            contextRef.snapshot.quickRollback(context.player1.id);
            expect(log.deeds).toEqual([]);

            attack();
            expect(log.deeds.length).toBe(2);
            log.dispose();
            expect(log.deeds.length).toBe(2);
        });
    });
});
