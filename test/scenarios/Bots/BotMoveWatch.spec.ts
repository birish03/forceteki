import type { IBotMoveEffect } from '../../../server/game/bots/BotMoveWatch';
import { BotMoveWatch, BotPickRole } from '../../../server/game/bots/BotMoveWatch';
import { GameCommand } from '../../../server/gamenode/SocketCommands';
import { defaultSlowModeSettings, InOrderStepMs, slowModeExtraWaitMs } from '../../../server/gamenode/SlowMode';

// Clarity (Twin Suns fork, roadmap phase 6): what the lobby's slow mode learns from each bot move. Here a person's
// clicks stand in for a bot's: the watch sees the same prompts and the same game either way.
describe('Bot move watch', function () {
    integration(function (contextRef) {
        /** A click on a card, watched as a bot's move would be */
        function clickWatched(watch: BotMoveWatch, player: any, card: any): IBotMoveEffect {
            const moveApplied = watch.watch(player.player.id, { command: GameCommand.CardClicked, args: [card.uuid] });
            player.clickCard(card);
            return moveApplied();
        }

        /** A click on a prompt's button, watched as a bot's move would be */
        function clickPromptWatched(watch: BotMoveWatch, player: any, text: string): IBotMoveEffect {
            const moveApplied = watch.watch(player.player.id, { command: GameCommand.MenuButton, args: [] });
            player.clickPrompt(text);
            return moveApplied();
        }

        const pick = (card: any, role: BotPickRole, player: any) => ({ uuid: card.uuid, role, playerId: player.player.id });

        it('records an attack\'s attacker and defender as they are clicked, and the steps its damage resolves in', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;
            const watch = new BotMoveWatch(context.game);

            const choosingTheAttacker = clickWatched(watch, context.player1, context.wampa);
            expect(watch.picks.picks).toEqual([pick(context.wampa, BotPickRole.Attacker, context.player1)]);
            expect(choosingTheAttacker.damageSteps).toBe(0);

            // the combat damage, then the marine's defeat
            const attacking = clickWatched(watch, context.player1, context.battlefieldMarine);
            expect(watch.picks.picks).toEqual([
                pick(context.wampa, BotPickRole.Attacker, context.player1),
                pick(context.battlefieldMarine, BotPickRole.Defender, context.player1),
            ]);
            expect(attacking.damageSteps).toBe(2);

            // the picks are still there in the next action, which the attack led to, and gone after it
            expect(context.player2).toBeActivePlayer();
            expect(watch.picks).not.toBeNull();
            context.player2.passAction();
            expect(watch.picks).toBeNull();
        });

        it('records the leader a bot uses, then each attack it makes, a new attacker starting a new attack', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['battlefield-marine'],
                    spaceArena: ['alliance-xwing'],
                    leader: 'leia-organa#alliance-general',
                },
                player2: {
                    groundArena: ['sundari-peacekeeper'],
                },
            });
            const { context } = contextRef;
            const watch = new BotMoveWatch(context.game);

            clickWatched(watch, context.player1, context.leiaOrgana);
            clickPromptWatched(watch, context.player1, 'Attack with a Rebel unit');
            expect(watch.picks.picks).toEqual([pick(context.leiaOrgana, BotPickRole.Using, context.player1)]);

            clickWatched(watch, context.player1, context.battlefieldMarine);
            clickWatched(watch, context.player1, context.sundariPeacekeeper);
            expect(watch.picks.picks).toEqual([
                pick(context.leiaOrgana, BotPickRole.Using, context.player1),
                pick(context.battlefieldMarine, BotPickRole.Attacker, context.player1),
                pick(context.sundariPeacekeeper, BotPickRole.Defender, context.player1),
            ]);

            // Leia's second attack
            clickWatched(watch, context.player1, context.allianceXwing);
            expect(watch.picks.picks).toEqual([
                pick(context.leiaOrgana, BotPickRole.Using, context.player1),
                pick(context.allianceXwing, BotPickRole.Attacker, context.player1),
            ]);
            clickWatched(watch, context.player1, context.p2Base);
            expect(watch.picks.picks).toEqual([
                pick(context.leiaOrgana, BotPickRole.Using, context.player1),
                pick(context.allianceXwing, BotPickRole.Attacker, context.player1),
                pick(context.p2Base, BotPickRole.Defender, context.player1),
            ]);
        });

        it('records the target of a card played from hand, but not the card, which only its player sees', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['vanquish'],
                    groundArena: ['battlefield-marine'],
                    resources: 10,
                },
                player2: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;
            const watch = new BotMoveWatch(context.game);

            clickWatched(watch, context.player1, context.vanquish);
            expect(watch.picks).toBeNull();

            const defeating = clickWatched(watch, context.player1, context.wampa);
            expect(watch.picks.picks).toEqual([pick(context.wampa, BotPickRole.Target, context.player1)]);
            expect(defeating.damageSteps).toBe(1);
        });

        it('forgets the picks of an action that is undone', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['battlefield-marine'] },
                player2: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;
            const watch = new BotMoveWatch(context.game);
            const actionNumber = context.game.actionNumber;

            context.player1.passAction();
            clickWatched(watch, context.player2, context.wampa);
            expect(watch.picks).not.toBeNull();

            // as a rollback to before the action would (the action number is part of the game's state)
            context.game.actionNumber = actionNumber;
            expect(watch.picks).toBeNull();

            context.player2.clickPrompt('Cancel');
        });
    });

    describe('the slow mode\'s pause after a bot move', function () {
        const slowMode = { ...defaultSlowModeSettings(), enabled: true, pauseAfterDamageMs: 750 };

        it('is nothing after a move that dealt no damage and defeated nothing', function () {
            expect(slowModeExtraWaitMs(slowMode, { damageSteps: 0 })).toBe(0);
        });

        it('is the pause after damage, and with in order on as long again as each further step is shown', function () {
            expect(slowModeExtraWaitMs(slowMode, { damageSteps: 1 })).toBe(750);
            expect(slowModeExtraWaitMs(slowMode, { damageSteps: 3 })).toBe(750 + 2 * InOrderStepMs);
            expect(slowModeExtraWaitMs({ ...slowMode, inOrder: false }, { damageSteps: 3 })).toBe(750);
        });
    });
});
