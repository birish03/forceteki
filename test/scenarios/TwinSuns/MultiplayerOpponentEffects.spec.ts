import { Trait } from '../../../server/game/core/Constants';

// Effects that name "an opponent" or "enemy cards" with more than one opponent: some reach every opponent, and some only
// the one the player chooses (CR 11.4.2).
describe('Twin Suns opponent effects', function () {
    integration(function (contextRef) {
        it('The First Legion: every opponent\'s cards lose the named trait, the player\'s own keep it', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['the-first-legion#vaders-fist', 'snowtrooper-lieutenant'],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['scout-bike-pursuer'],
                },
                player3: {
                    hand: ['first-legion-snowtrooper'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.theFirstLegion);
            context.player1.clickCard(context.p3Base);
            context.player1.chooseListOption('Trooper');

            expect(context.scoutBikePursuer.hasSomeTrait(Trait.Trooper)).toBeFalse();
            expect(context.firstLegionSnowtrooper.hasSomeTrait(Trait.Trooper)).toBeFalse();
            expect(context.snowtrooperLieutenant.hasSomeTrait(Trait.Trooper)).toBeTrue();
        });

        it('Galen Erso: every opponent\'s cards with the named title lose their abilities, the player\'s own keep them', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['galen-erso#youll-never-win'],
                    groundArena: ['pyke-sentinel'],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['pyke-sentinel'],
                },
                player3: {
                    hand: ['pyke-sentinel'],
                },
            });
            const { context } = contextRef;
            const [p1Sentinel] = context.player1.findCardsByName('pyke-sentinel');
            const [p2Sentinel] = context.player2.findCardsByName('pyke-sentinel');
            const [p3Sentinel] = context.player3.findCardsByName('pyke-sentinel');

            context.player1.clickCard(context.galenErso);
            context.player1.chooseListOption('Pyke Sentinel');

            expect(p2Sentinel.isBlank()).toBeTrue();
            expect(p3Sentinel.isBlank()).toBeTrue();
            expect(p1Sentinel.isBlank()).toBeFalse();
        });

        it('Lurking TIE Phantom: no opponent\'s card ability can damage it', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    spaceArena: ['lurking-tie-phantom'],
                },
                player2: {
                    hand: ['daring-raid'],
                    hasInitiative: true,
                },
                player3: {
                    hand: ['daring-raid'],
                },
            });
            const { context } = contextRef;
            const [p2Raid] = context.player2.findCardsByName('daring-raid');
            const [p3Raid] = context.player3.findCardsByName('daring-raid');

            context.player2.clickCard(p2Raid);
            context.player2.clickCard(context.lurkingTiePhantom);
            expect(context.lurkingTiePhantom.damage).toBe(0);

            context.player3.clickCard(p3Raid);
            context.player3.clickCard(context.lurkingTiePhantom);
            expect(context.lurkingTiePhantom.damage).toBe(0);
        });

        it('Stolen AT-Hauler: only the opponent its controller chooses may play it from the discard pile', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    spaceArena: ['stolen-athauler'],
                },
                player2: {
                    hand: ['takedown'],
                    hasInitiative: true,
                },
                player3: {
                    groundArena: ['wampa'],
                },
            });
            const { context } = contextRef;

            context.player2.clickCard(context.takedown);
            context.player2.clickCard(context.stolenAthauler);

            expect(context.player1).toHavePrompt('Choose an opponent for \'For this phase, your opponent may play this unit from its owner\'s discard pile for free\'');
            context.player1.clickPrompt('player2');
            expect(context.stolenAthauler).toBeInZone('discard', context.player1);

            // player3 acts next and may not play it
            expect(context.player3).toBeActivePlayer();
            expect(context.player3).not.toBeAbleToSelect(context.stolenAthauler);
            // passing is not allowed while counters are available (CR 12.6.1a), so the others claim one
            context.player3.clickPrompt('Claim Blast');
            context.player1.clickPrompt('Claim Initiative');

            // the chosen opponent may, for free
            const readyResources = context.player2.readyResourceCount;
            expect(context.stolenAthauler).toHaveAvailableActionWhenClickedBy(context.player2);
            expect(context.stolenAthauler).toBeInZone('spaceArena', context.player2);
            expect(context.player2.readyResourceCount).toBe(readyResources);
        });
    });
});
