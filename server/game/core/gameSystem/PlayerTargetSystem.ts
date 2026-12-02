import type { AbilityContext } from '../ability/AbilityContext';
import { GameStateChangeRequired } from '../Constants';
import type { TriggerHandlingMode } from '../event/EventWindow';
import type { GameEvent } from '../event/GameEvent';
import type { GameObject } from '../GameObject';
import type { Player } from '../Player';
import { Helpers } from '../utils/Helpers';
import { GameSystem, type IGameSystemProperties } from './GameSystem';

export interface IPlayerTargetSystemProperties extends IGameSystemProperties {
    target?: Player | Player[];
}

/**
 * A {@link GameSystem} which targets a player for its effect
 */
export abstract class PlayerTargetSystem<TContext extends AbilityContext = AbilityContext, TProperties extends IPlayerTargetSystemProperties = IPlayerTargetSystemProperties> extends GameSystem<TContext, TProperties> {
    protected override isTargetTypeValid(target: GameObject | GameObject[]): boolean {
        const targetAra = Helpers.asArray(target);

        return targetAra.length > 0 && targetAra.every((targetItem) => targetItem.isPlayer());
    }

    public override defaultTargets(context: TContext): Player[] {
        if (!context.player) {
            return [];
        }

        // with several opponents and none chosen yet (a legality check made before the player chooses one), any of them
        // could be the one, so each is considered (Twin Suns)
        return context.chosenOpponent || context.player.opponents.length <= 1 ? [context.getOpponent()] : context.player.opponents;
    }

    public override checkEventCondition(event, additionalProperties: Partial<TProperties>): boolean {
        return this.canAffect(event.player, event.context, additionalProperties, GameStateChangeRequired.MustFullyOrPartiallyResolve);
    }

    // override to force the argument type to be Player
    public override canAffectInternal(target: Player | Player[], context: TContext, additionalProperties?: Partial<TProperties>, mustChangeGameState?: GameStateChangeRequired): boolean {
        // an eliminated player can't be affected by abilities (CR 11.3.2)
        if (Array.isArray(target) ? target.every((player) => player.isEliminated) : target?.isEliminated) {
            return false;
        }

        return super.canAffectInternal(target, context, additionalProperties, mustChangeGameState);
    }

    // override to force the argument type to be Player
    public override resolve(target: undefined | Player | Player[], context: TContext, triggerHandlingMode?: TriggerHandlingMode) {
        super.resolve(target, context, triggerHandlingMode);
    }

    // override to force the argument type to be Player
    protected override updateEvent(event: GameEvent, player: Player, context: TContext, additionalProperties?: Partial<TProperties>): void {
        super.updateEvent(event, player, context, additionalProperties);
    }

    // override to force the argument type to be Player
    protected override createEvent(player: Player, context: TContext, additionalProperties: Partial<TProperties>) {
        return super.createEvent(player, context, additionalProperties);
    }

    protected override addPropertiesToEvent(event, player: Player, context: TContext, additionalProperties: Partial<TProperties> = {}): void {
        super.addPropertiesToEvent(event, player, context, additionalProperties);
        event.player = player;
    }
}
