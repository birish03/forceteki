import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import type { IHardStrategyOptions } from '../../../server/game/bots/strategies/HardStrategy';
import { HardStrategy } from '../../../server/game/bots/strategies/HardStrategy';

// Bots (Track B, B6): the plays the user describes for their own decks (PlayerDecks.ts), as positions for Hard. The bot is
// player1 and plays one action.
describe('Player deck positions', function () {
    integration(function (contextRef) {
        /** Hard reading the cards: their profiles in its board score, and in its Normal's answers and model of the others */
        const readingTheCards: IHardStrategyOptions = { cardProfiles: true, weights: { cardThreat: 1, cardKeep: 1 } };

        /** Lets the bot play its action, and returns what it answered */
        const takeAction = (options: IHardStrategyOptions) => {
            const { context } = contextRef;
            context.ignoreUnresolvedActionPhasePrompts = true;
            const bot = new BotPlayer(context.game, context.player1.player.id, new HardStrategy(options), seedrandom('player-deck-positions'));
            const answers: string[] = [];
            for (let choice = bot.decide(); choice && answers.length < 30; choice = bot.decide()) {
                answers.push(choice.label);
                bot.sendCommand(choice.command);
            }
            return answers;
        };

        describe('Krennic and Thrawn, with K-2SO (Cassian\'s Counterpart) spent', function () {
            beforeEach(async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        leader: 'director-krennic#amidst-my-achievement',
                        secondLeader: 'grand-admiral-thrawn#how-unfortunate',
                        groundArena: [{ card: 'k2so#cassians-counterpart', exhausted: true }],
                        resources: 0,
                        hasInitiative: true,
                    },
                    player2: { groundArena: ['wampa'] },
                    player3: {},
                });
            });

            // Krennic defeats K-2SO for a Credit; its When Defeated deals 3 damage to each opponent's base, and Thrawn uses it again
            const expectKrennicOnK2so = (answers: string[]) => {
                const { context } = contextRef;
                expect(answers.slice(0, 2)).toEqual(['Director Krennic', 'K-2SO']);
                expect(context.player1.player.creditTokenCount).toBe(1);
                expect(context.p2Base.damage).toBe(6);
                expect(context.p3Base.damage).toBe(6);
            };

            it('defeat it for a Credit and its ability twice, though Normal won\'t pay with a friendly unit: Hard tries the answer it declined', function () {
                expectKrennicOnK2so(takeAction({ lookAhead: 0 }));
            });

            it('which Hard as it was never tried, and claimed a counter', function () {
                expect(takeAction({ lookAhead: 0, tryDeclinedAnswers: false })).toEqual(['Claim Blast']);
            });

            it('reading the cards, looking ahead, it doesn\'t count on an opponent defeating K-2SO for it, as nobody should', function () {
                expectKrennicOnK2so(takeAction(readingTheCards));
            });

            // TODO (B6): without the cards, looking ahead, Hard expects player2's Wampa to defeat K-2SO for it, which gives
            // it the same damage without spending Krennic, and claims Blast. Reading the cards fixes it (above).
        });

        describe('Krennic and Thrawn, with a spent Devastator and an enemy Home One', function () {
            it('deploy Krennic for his When Deployed hit: the Devastator\'s 9 defeats Home One, in space, without attacking', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        leader: 'director-krennic#amidst-my-achievement',
                        secondLeader: 'grand-admiral-thrawn#how-unfortunate',
                        spaceArena: [{ card: 'devastator#hunting-the-rebellion', exhausted: true }],
                        resources: 7,
                        hasInitiative: true,
                    },
                    player2: { spaceArena: ['home-one#alliance-flagship'] },
                    player3: { groundArena: ['wampa'] },
                });
                const { context } = contextRef;

                expect(takeAction({})).toEqual(['Director Krennic', 'Deploy Director Krennic', 'Devastator', 'Home One']);
                expect(context.homeOne).toBeInZone('discard');
            });

            // TODO (B6): with only a Battlefield Marine to hit with, Hard deploys Krennic all the same, for 3 damage that
            // defeats nothing. He deploys once a game, and the deck's plan (DeckPlanData.ts) waits for a big hitter.
        });

        describe('Saw Gerrera (Bring Down the Empire), with a Battlefield Marine ready', function () {
            const setupAgainstAsync = (enemy: string) => contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'saw-gerrera#bring-down-the-empire',
                    secondLeader: 'vel-sartha#aldhani-insurgent',
                    groundArena: ['battlefield-marine'],
                    resources: 0,
                    hasInitiative: true,
                },
                player2: { groundArena: [enemy] },
                player3: {},
            });

            it('sends it to its end when the 2 more damage defeat a unit worth it: reading the cards, Rancor Keeper', async function () {
                await setupAgainstAsync('rancor-keeper');
                const { context } = contextRef;

                expect(takeAction(readingTheCards)).toEqual(['Saw Gerrera', 'Battlefield Marine', 'Rancor Keeper']);
                expect(context.rancorKeeper).toBeInZone('discard');
                expect(context.battlefieldMarine).toBeInZone('discard');
            });

            it('and otherwise keeps it, and attacks a base', async function () {
                await setupAgainstAsync('wampa');
                const { context } = contextRef;

                expect(takeAction(readingTheCards)[0]).toBe('Battlefield Marine');
                expect(context.battlefieldMarine).toBeInZone('groundArena');
            });
        });

        describe('Leia and Luke (I Can Save Him)', function () {
            it('deploy Luke as soon as there are 7 resources, to heal on every attack from then on', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        leader: 'leia-organa#alliance-general',
                        secondLeader: 'luke-skywalker#i-can-save-him',
                        groundArena: ['battlefield-marine'],
                        hand: ['alliance-xwing', 'rebel-pathfinder'],
                        resources: 7,
                        hasInitiative: true,
                    },
                    player2: { groundArena: ['wampa'] },
                    player3: { groundArena: ['atst'] },
                });

                expect(takeAction(readingTheCards)).toEqual(['Luke Skywalker', 'Deploy Luke Skywalker']);
            });

            it('attack with two Rebels in one action through Leia', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        leader: 'leia-organa#alliance-general',
                        secondLeader: 'luke-skywalker#i-can-save-him',
                        groundArena: ['battlefield-marine', 'rebel-pathfinder'],
                        resources: 0,
                        hasInitiative: true,
                    },
                    player2: {},
                    player3: {},
                });
                const { context } = contextRef;

                const answers = takeAction(readingTheCards);

                expect(answers[0]).toBe('Leia Organa');
                expect(context.battlefieldMarine.exhausted).toBeTrue();
                expect(context.rebelPathfinder.exhausted).toBeTrue();
            });
        });
    });
});
