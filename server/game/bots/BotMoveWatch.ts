import type { Card } from '../core/card/Card';
import { Stage, ZoneName } from '../core/Constants';
import type { Game } from '../core/Game';
import { PromptType } from '../core/gameSteps/PromptInterfaces';
import { AnimationKind } from '../core/animation/AnimationTypes';
import { GameCommand } from '../../gamenode/SocketCommands';
import type { IBotCommand } from './BotChoices';

// Twin Suns fork, roadmap phase 6 (clarity): what a bot's click does that the people at the table cannot see. When a
// person clicks a card, only they see it selected, so of the clicks a bot makes in one action (its leader, the unit it
// attacks with, what it attacks, an ability's target) half change nothing anyone else sees. The lobby's slow mode shows
// them, and waits longer after a click that dealt damage.

/** What a card a bot clicked is to the action it is taking */
export enum BotPickRole {

    /** The card whose ability or action the bot takes (a leader, a unit's action ability) */
    Using = 'using',
    Attacker = 'attacker',
    Defender = 'defender',

    /** Any other card it picks, such as the target of an ability */
    Target = 'target',
}

/** A card a bot clicked, which everyone at the table can see */
export interface IBotPick {
    uuid: string;
    role: BotPickRole;

    /** The bot that clicked it */
    playerId: string;
}

/** What the bots have clicked in the action under way, in order: a card has one role, the latest */
export interface IBotPicks {

    /** The game's action number when they clicked them */
    actionNumber: number;
    picks: IBotPick[];
}

/** What one bot move did, that its next move waits for */
export interface IBotMoveEffect {

    /** How many times damage was dealt or cards defeated, counting what resolved together once */
    damageSteps: number;
}

/** The zones whose cards everyone sees on the board: a bot's click on a card anywhere else stays its own */
const zonesEveryoneSees: ReadonlySet<ZoneName> = new Set([ZoneName.GroundArena, ZoneName.SpaceArena, ZoneName.Base]);

/** Records what the bots of a game click, for the lobby's slow mode */
export class BotMoveWatch {
    private current: IBotPicks | null = null;

    public constructor(private readonly game: Game) {}

    /**
     * What the bots have clicked in the action under way, or in the one before it: the click that ends an action (the
     * target of its attack) leads straight to the next one, and the picks are shown with what that click did. Nothing
     * once the action after them is over too, or once they are undone.
     */
    public get picks(): IBotPicks | null {
        const actionsSince = this.game.actionNumber - (this.current?.actionNumber ?? Number.NaN);
        return actionsSince === 0 || actionsSince === 1 ? this.current : null;
    }

    /**
     * Called just before a bot's move is applied; the function it returns, just after. That records the card the move
     * clicked, if everyone can see it, and the unit it chose to attack with or declared an attack with, and returns what
     * the move did.
     */
    public watch(playerId: string, command: IBotCommand): () => IBotMoveEffect {
        const player = this.game.getPlayerById(playerId);
        const wasChoosingAction = player.promptState.promptType === PromptType.ActionWindow;
        const attackerBefore = this.attackerAimedBy(playerId);
        const clicked = command.command === GameCommand.CardClicked && typeof command.args[0] === 'string'
            ? this.game.findAnyCardInAnyList(command.args[0]) ?? null
            : null;
        const clickedIsSeen = clicked != null && this.isSeenByEveryone(clicked);
        const firstRecord = this.game.animations.head;

        // the click belongs to the action it is made in, even if it ends that action
        const actionNumber = this.game.actionNumber;

        return () => {
            const records = this.game.animations.recordsSince(firstRecord);
            const attackerAfter = this.attackerAimedBy(playerId);
            if (clickedIsSeen) {
                this.record(actionNumber, playerId, clicked, this.roleOf(clicked, wasChoosingAction, attackerBefore, attackerAfter));
            }

            // the unit the bot now chooses a target for, however it came to (a prompt's button, say)
            if (attackerAfter != null && attackerAfter !== attackerBefore && this.isSeenByEveryone(attackerAfter)) {
                this.record(actionNumber, playerId, attackerAfter, BotPickRole.Attacker);
            }

            // an attack declared without the bot picking its target (it had only one) is shown as if it had
            for (const record of records) {
                if (record.kind === AnimationKind.Attack) {
                    this.recordAttack(actionNumber, playerId, record.attackerId, record.targetIds);
                }
            }

            const damageBatches = new Set(records
                .filter((record) => record.kind === AnimationKind.Damage || record.kind === AnimationKind.Defeat)
                .map((record) => record.batch));
            return { damageSteps: damageBatches.size };
        };
    }

    /**
     * The unit the player is choosing an attack's target for, if they are: the attack is the ability resolving, before
     * its targets are chosen. (The prompt does not say which unit attacks.)
     */
    private attackerAimedBy(playerId: string): Card | null {
        const context = this.game.currentAbilityResolver?.context;
        if (context?.ability?.isAttackAction() && context.stage === Stage.PreTarget && context.player?.id === playerId) {
            return context.source;
        }
        return null;
    }

    private roleOf(clicked: Card, wasChoosingAction: boolean, attackerBefore: Card | null, attackerAfter: Card | null): BotPickRole {
        if (attackerBefore != null && clicked !== attackerBefore) {
            return BotPickRole.Defender;
        }
        if (attackerAfter === clicked) {
            return BotPickRole.Attacker;
        }
        return wasChoosingAction ? BotPickRole.Using : BotPickRole.Target;
    }

    private isSeenByEveryone(card: Card): boolean {
        return zonesEveryoneSees.has(card.zoneName);
    }

    /** An attack the bot declared: an attack it was made to declare with another player's unit is not its pick */
    private recordAttack(actionNumber: number, playerId: string, attackerId: string, targetIds: string[]): void {
        const attacker = this.game.findAnyCardInAnyList(attackerId);
        if (attacker == null || attacker.controller?.id !== playerId) {
            return;
        }
        if (this.isSeenByEveryone(attacker)) {
            this.record(actionNumber, playerId, attacker, BotPickRole.Attacker);
        }
        for (const targetId of targetIds) {
            const target = this.game.findAnyCardInAnyList(targetId);
            if (target != null && this.isSeenByEveryone(target)) {
                this.record(actionNumber, playerId, target, BotPickRole.Defender);
            }
        }
    }

    /**
     * Adds a pick to the action under way, starting the list afresh in a new action. A new attacker starts a new attack:
     * the picks of the one before go, apart from what the bots are using (Leia Organa's second attack).
     */
    private record(actionNumber: number, playerId: string, card: Card, role: BotPickRole): void {
        if (this.current?.actionNumber !== actionNumber) {
            this.current = { actionNumber, picks: [] };
        }
        const existing = this.current.picks.find((pick) => pick.uuid === card.uuid);
        if (existing?.role === role) {
            return;
        }
        this.current.picks = role === BotPickRole.Attacker
            ? this.current.picks.filter((pick) => pick.role === BotPickRole.Using && pick !== existing)
            : this.current.picks.filter((pick) => pick !== existing);
        this.current.picks.push({ uuid: card.uuid, role, playerId });
    }
}
