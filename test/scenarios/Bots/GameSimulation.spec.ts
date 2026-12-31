import { UndoOutcome } from '../../../server/game/core/snapshot/SnapshotInterfaces';
import { GameChat } from '../../../server/game/core/chat/GameChat';
import { AlertType, SnapshotType } from '../../../server/game/core/Constants';
import { participantStatesNow, settledParticipantStates } from '../../helpers/ParticipantStates';

// Bots (roadmap Track B, B4 step 2): `game.simulate` plays a "what if" on the live game and puts it back, so that the
// Hard bot can try an action and see where it leads. Nobody may see the try, it may not count as an undo, and it may
// not tell the bot anything it couldn't know (the order of a deck, how a random effect will fall).
describe('Game simulation', function () {
    const statesNow = participantStatesNow;
    const settledStates = settledParticipantStates;

    const seed = { seed: 'simulation-spec' };

    integration(function (contextRef) {
        const participants = () => [...contextRef.context.allPlayers.map((player) => player.id), 'spectator'];

        /** The wrapper of the player whose action it is */
        const activePlayer = () => contextRef.context.allPlayers.find((player) => player.player === contextRef.context.game.actionPhaseActivePlayer);

        it('puts the board, the chat and every player\'s state back as they were, and the game goes on from there', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'], hand: ['atst'], resources: 8 },
                player2: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;
            const before = settledStates(context.game, participants());
            const chatLength = context.game.gameChat.messages.length;

            const result = context.game.simulate(() => {
                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.battlefieldMarine);
                context.player2.passAction();
                context.player1.clickCard(context.atst);
                return {
                    marineZone: context.battlefieldMarine.zoneName,
                    wampaDamage: context.wampa.damage,
                    atstZone: context.atst.zoneName,
                    chatGrew: context.game.gameChat.messages.length > chatLength,
                };
            }, seed);

            expect(result.error).toBeUndefined();
            expect(result.restored).toBeTrue();
            expect(result.value).toEqual({ marineZone: 'discard', wampaDamage: 3, atstZone: 'groundArena', chatGrew: true });

            expect(statesNow(context.game, participants())).toEqual(before);
            expect(context.game.gameChat.messages.length).toBe(chatLength);
            expect(context.battlefieldMarine).toBeInZone('groundArena');
            expect(context.wampa.damage).toBe(0);
            expect(context.atst).toBeInZone('hand');
            expect(context.player1).toBeActivePlayer();

            // and the real game goes on from where it was
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p2Base);
            expect(context.p2Base.damage).toBe(4);
            expect(context.battlefieldMarine).toBeInZone('groundArena');
            expect(context.player2).toBeActivePlayer();
        });

        const multiplayerSetups = [
            { description: 'a 3-player game', teams: false, player4: undefined },
            { description: 'a 2v2 game', teams: true, player4: { groundArena: ['atst'] } },
        ];
        for (const { description, teams, player4 } of multiplayerSetups) {
            it(`puts every player's state back as it was in ${description}`, async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams,
                    player1: { groundArena: ['wampa'], hasInitiative: true },
                    player2: { groundArena: ['battlefield-marine'] },
                    player3: { groundArena: ['consular-security-force'] },
                    player4,
                });
                const { context } = contextRef;
                const before = settledStates(context.game, participants());

                const result = context.game.simulate(() => {
                    context.player1.clickCard(context.wampa);
                    context.player1.clickCard(context.p2Base);
                    // the next players take their actions too, so the simulation runs into other players' turns
                    activePlayer().claimInitiative();
                    activePlayer().clickPrompt('Claim Plan');
                    return context.p2Base.damage;
                }, seed);

                expect(result.error).toBeUndefined();
                expect(result.restored).toBeTrue();
                expect(result.value).toBe(4);
                expect(statesNow(context.game, participants())).toEqual(before);
                expect(context.p2Base.damage).toBe(0);
                expect(context.game.initiativePlayer).toBe(context.player1.player);
                expect(context.player1).toBeActivePlayer();
            });
        }

        it('sends nobody anything while it runs', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;
            const pushUpdate = jasmine.createSpy('pushUpdate');
            context.game.gameChat = new GameChat(pushUpdate);

            const result = context.game.simulate(() => {
                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.battlefieldMarine);
                // an alert sends everyone an update, outside a simulation
                context.game.addAlert(AlertType.Notification, '{0} has requested to undo', context.player2.player);
                context.player2.passAction();
            }, seed);

            expect(result.restored).toBeTrue();
            expect(pushUpdate).not.toHaveBeenCalled();

            // the spy does see an alert's update outside a simulation
            context.game.addAlert(AlertType.Notification, '{0} has requested to undo', context.player2.player);
            expect(pushUpdate).toHaveBeenCalledTimes(1);
        });

        it('keeps an error the game reports for its result, rather than report it', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: {},
            });
            const { context } = contextRef;
            const error = new Error('an error in a simulated action');
            const errorsBefore = context.game.getErrorHistory();

            // the test's router throws an error it is given, so the simulation would end here if the error reached it
            const result = context.game.simulate(() => {
                context.game.reportError(error);
                return 'went on';
            }, seed);

            expect(result.value).toBe('went on');
            expect(result.error).toBe(error);
            expect(result.restored).toBeTrue();
            expect(context.game.getErrorHistory()).toEqual(errorsBefore);
        });

        it('puts the board back when the simulation throws', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;
            const before = settledStates(context.game, participants());
            const error = new Error('a bot gave up partway through an attack');

            const result = context.game.simulate(() => {
                context.player1.clickCard(context.wampa);
                throw error;
            }, seed);

            expect(result.error).toBe(error);
            expect(result.value).toBeUndefined();
            expect(result.restored).toBeTrue();
            expect(statesNow(context.game, participants())).toEqual(before);
            expect(context.wampa.exhausted).toBeFalse();
            expect(context.player1).toBeActivePlayer();
        });

        it('does not end a game that ends in the simulation, where play stops as at a game\'s end', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: {},
            });
            const { context } = contextRef;
            context.setDamage(context.p2Base, context.p2Base.getHp() - 3);
            const before = settledStates(context.game, participants());
            const finishedAt = context.game.finishedAt;

            const result = context.game.simulate(() => {
                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.p2Base);
                return { winners: [...context.game.winnerNames], player2Prompt: context.player2.player.currentPrompt().promptTitle };
            }, seed);

            // player2 doesn't take the next action
            expect(result.value).toEqual({ winners: [context.player1.player.name], player2Prompt: 'Game Won' });
            expect(result.restored).toBeTrue();
            expect(context.game.isEnded).toBeFalse();
            expect(context.game.winnerNames).toEqual([]);
            expect(context.game.finishedAt).toBe(finishedAt);
            expect(statesNow(context.game, participants())).toEqual(before);

            // the real attack does end it
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p2Base);
            expect(context.game.winnerNames).toEqual([context.player1.player.name]);
            context.ignoreUnresolvedActionPhasePrompts = true;
        });

        it('cannot foresee how a deck is shuffled or a random effect falls', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['wampa'],
                    deck: ['atst', 'battlefield-marine', 'consular-security-force', 'snowtrooper', 'death-star-stormtrooper', 'alliance-xwing', 'tieln-fighter', 'repair'],
                },
                player2: {},
            });
            const { context } = contextRef;
            const deckOrder = () => context.player1.player.drawDeck.map((card) => card.internalName);
            const realOrder = deckOrder();
            const realRngState = JSON.stringify(context.game.randomGenerator.rngState);

            const result = context.game.simulate(() => ({ deckOrder: deckOrder(), random: context.game.randomGenerator.next() }), seed);

            expect(result.value.deckOrder).not.toEqual(realOrder);
            expect(result.value.deckOrder).toEqual(jasmine.arrayWithExactContents(realOrder));
            expect(deckOrder()).toEqual(realOrder);
            expect(JSON.stringify(context.game.randomGenerator.rngState)).toBe(realRngState);
            expect(context.game.randomGenerator.next()).not.toBe(result.value.random);
        });

        it('deals again the hands the player it is for can\'t see, from their own decks, and puts them back afterwards', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['wampa', 'repair'], hasInitiative: true },
                player2: {
                    hand: ['atst', 'snowtrooper', 'tieln-fighter'],
                    deck: ['battlefield-marine', 'consular-security-force', 'death-star-stormtrooper', 'alliance-xwing', 'pyke-sentinel', 'fleet-lieutenant', 'rebel-pathfinder', 'cartel-spacer'],
                },
                player3: { hand: ['vanquish', 'disarm'] },
                player4: { hand: ['moment-of-peace'] },
            });
            const { context } = contextRef;
            const names = (cards: readonly { internalName: string }[]) => cards.map((card) => card.internalName).sort();
            const hands = () => context.allPlayers.map((player) => names(player.player.hand));
            const realHands = hands();
            const player2Cards = names([...context.player2.player.hand, ...context.player2.player.drawDeck]);

            const result = context.game.simulate(() => ({ hands: hands(), player2Deck: names(context.player2.player.drawDeck) }), { ...seed, seenBy: context.player1.player });

            const [mine, opponents, teammates, otherOpponents] = result.value.hands;
            // the player's own hand and their teammate's they can see
            expect(mine).toEqual(realHands[0]);
            expect(teammates).toEqual(realHands[2]);
            // an opponent's is as many cards from their hand and deck, which only the shuffle decides
            expect(opponents.length).toBe(3);
            expect(opponents).not.toEqual(realHands[1]);
            expect([...opponents, ...result.value.player2Deck].sort()).toEqual(player2Cards);
            expect(otherOpponents.length).toBe(1);

            expect(hands()).toEqual(realHands);
        });

        it('can only start at the start of an action, in its action window', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;
            expect(context.game.canSimulate()).toBeTrue();

            context.player1.clickCard(context.wampa);
            expect(context.game.canSimulate()).toBeFalse();
            expect(() => context.game.simulate(() => null, seed)).toThrowError(/start of an action/);

            context.player1.clickCard(context.battlefieldMarine);
            expect(context.battlefieldMarine).toBeInZone('discard');
            expect(context.game.canSimulate()).toBeTrue();
        });

        it('cannot run inside another simulation', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: {},
            });
            const { context } = contextRef;

            const result = context.game.simulate(() => context.game.canSimulate(), seed);

            expect(result.value).toBeFalse();
            expect(context.game.canSimulate()).toBeTrue();
        });
    });

    // with undo on, as in a lobby with free undo or undo by request
    undoIntegration(function (contextRef) {
        for (const enableConfirmationToUndo of [false, true]) {
            it(`leaves the undo history and each player's undo as they were (${enableConfirmationToUndo ? 'undo by request' : 'free undo'})`, async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    enableConfirmationToUndo,
                    player1: { groundArena: ['wampa'], hand: ['atst'], resources: 8 },
                    player2: { groundArena: ['battlefield-marine'] },
                });
                const { context } = contextRef;
                const { snapshot } = contextRef;
                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.p2Base);

                const undoState = () => [context.player1, context.player2].map((player) => ({
                    actionSnapshots: snapshot.countAvailableActionSnapshots(player.id),
                    quickUndo: snapshot.availableQuickSnapshotState(player.id),
                }));
                const undoBefore = undoState();
                const snapshotIdBefore = snapshot.getCurrentSnapshotId();

                const result = context.game.simulate(() => {
                    context.player2.clickCard(context.battlefieldMarine);
                    context.player2.clickCard(context.p1Base);
                    // an undo in a simulation does nothing
                    const undone = context.game.rollbackToSnapshot(context.player1.id, { type: SnapshotType.Quick, playerId: context.player1.id });
                    context.player1.clickCard(context.atst);
                    context.player2.passAction();
                    return undone;
                }, seed);

                expect(result.value).toBe(UndoOutcome.Refused);
                expect(result.restored).toBeTrue();
                expect(undoState()).toEqual(undoBefore);
                expect(snapshot.getCurrentSnapshotId()).toBe(snapshotIdBefore);
                expect(context.p1Base.damage).toBe(0);
                expect(context.player2).toBeActivePlayer();

                // player2's undo still goes back to the start of their action, and player1's to before their attack
                context.player2.clickCard(context.battlefieldMarine);
                context.player2.clickCard(context.p1Base);
                snapshot.quickRollback(context.player2.id);
                expect(context.p1Base.damage).toBe(0);
                expect(context.player2).toBeActivePlayer();

                if (!enableConfirmationToUndo) {
                    snapshot.quickRollback(context.player1.id);
                    expect(context.p2Base.damage).toBe(0);
                    expect(context.wampa.exhausted).toBeFalse();
                    expect(context.player1).toBeActivePlayer();
                }
            });
        }
    });
});
