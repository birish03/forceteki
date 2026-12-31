import type { AbilityContext } from '../core/ability/AbilityContext';
import { GameStateChangeRequired, MetaEventName } from '../core/Constants';
import type { Card } from '../core/card/Card';
import type { MsgArg } from '../core/chat/GameChat';
import type { GameEvent } from '../core/event/GameEvent';
import { AggregateSystem } from '../core/gameSystem/AggregateSystem';
import type { GameSystem, IGameSystemProperties } from '../core/gameSystem/GameSystem';
import type { Player } from '../core/Player';
import { promptForOpponent } from '../core/utils/PlayerChoices';

export interface ISelectOpponentProperties<TContext extends AbilityContext = AbilityContext> extends IGameSystemProperties {

    /**
     * The effect on the chosen opponent. Inside it `context.getOpponent()` is that opponent, who is also the default
     * target of the systems that affect "the opponent" (e.g. `exhaustResources`).
     */
    immediateEffect: GameSystem<TContext>;

    /** What the opponent is chosen for, shown in the prompt. Default: the card's title */
    title?: string;

    /**
     * Limits who can be chosen, for "an enemy resource" and the like: only an opponent who has one. Don't use it for "an
     * opponent": any of them may be chosen then, even one for whom the effect does nothing (ruling R40).
     */
    opponentCondition?: (opponent: Player, context: TContext) => boolean;
}

/**
 * "An opponent ..." as one part of an ability: with several opponents, the ability's player chooses one when this part
 * resolves (CR 11.4.2). With one opponent there is no prompt.
 *
 * An ability that is about a single opponent as a whole sets `chooseOpponent: true` on its properties instead. Use this
 * when only an option or a later sentence needs an opponent, or when each of two sentences chooses its own (ruling R55).
 */
export class SelectOpponentSystem<TContext extends AbilityContext = AbilityContext> extends AggregateSystem<TContext, ISelectOpponentProperties<TContext>> {
    public override readonly name = 'selectOpponent';
    public override readonly eventName = MetaEventName.SelectOpponent;

    public override getInnerSystems(properties: ISelectOpponentProperties<TContext>) {
        return [properties.immediateEffect];
    }

    public override getEffectMessage(context: TContext, additionalProperties: Partial<ISelectOpponentProperties<TContext>> = {}): [string, any[]] {
        const properties = this.generatePropertiesFromContext(context, additionalProperties);
        const opponents = this.selectableOpponents(properties, context);

        // with several, the effect is reported once one is chosen
        return opponents.length === 1
            ? properties.immediateEffect.getEffectMessage(this.contextWithOpponent(context, opponents[0]))
            : ['choose an opponent', []];
    }

    public override canAffectInternal(target: Player | Card, context: TContext, additionalProperties: Partial<ISelectOpponentProperties<TContext>> = {}, mustChangeGameState = GameStateChangeRequired.None): boolean {
        const properties = this.generatePropertiesFromContext(context, additionalProperties);
        return this.selectableOpponents(properties, context).some((opponent) =>
            properties.immediateEffect.canAffect(target, this.contextWithOpponent(context, opponent), additionalProperties, mustChangeGameState));
    }

    /** Legal if the effect would be, for some opponent who can be chosen */
    public override hasLegalTarget(context: TContext, additionalProperties: Partial<ISelectOpponentProperties<TContext>> = {}, mustChangeGameState = GameStateChangeRequired.None): boolean {
        const properties = this.generatePropertiesFromContext(context, additionalProperties);
        return this.selectableOpponents(properties, context).some((opponent) =>
            properties.immediateEffect.hasLegalTarget(this.contextWithOpponent(context, opponent), additionalProperties, mustChangeGameState));
    }

    public override queueGenerateEventGameSteps(events: GameEvent[], context: TContext, additionalProperties: Partial<ISelectOpponentProperties<TContext>> = {}): void {
        const properties = this.generatePropertiesFromContext(context, additionalProperties);
        const opponents = this.selectableOpponents(properties, context);
        if (opponents.length === 0) {
            return;
        }

        promptForOpponent(context, properties.title ?? context.source.title, opponents);

        context.game.queueSimpleStep(() => {
            if (opponents.length > 1) {
                this.addOnSelectEffectMessage(context, properties.immediateEffect);
            }
            properties.immediateEffect.queueGenerateEventGameSteps(events, context, additionalProperties);
        }, `Execute immediate effect for select opponent system of "${context.source.title}"`);
    }

    public override hasTargetsChosenByPlayer(context: TContext, player: Player = context.player, additionalProperties: Partial<ISelectOpponentProperties<TContext>> = {}): boolean {
        const properties = this.generatePropertiesFromContext(context, additionalProperties);
        return this.selectableOpponents(properties, context).some((opponent) =>
            properties.immediateEffect.hasTargetsChosenByPlayer(this.contextWithOpponent(context, opponent), player, additionalProperties));
    }

    private selectableOpponents(properties: ISelectOpponentProperties<TContext>, context: TContext): Player[] {
        return context.player?.opponents.filter((opponent) => properties.opponentCondition?.(opponent, context) ?? true) ?? [];
    }

    /** The context as it would be once `opponent` is chosen, to look at what the effect could do */
    private contextWithOpponent(context: TContext, opponent: Player): TContext {
        const contextForOpponent = context.copy() as TContext;
        contextForOpponent.chosenOpponent = opponent;
        return contextForOpponent;
    }

    private addOnSelectEffectMessage(context: TContext, immediateEffect: GameSystem<TContext>): void {
        const [effectMessage, effectArgs] = immediateEffect.getEffectMessage(context);
        if (!effectMessage) {
            return;
        }

        const messageArgs: MsgArg[] = [context.player, ' uses ', context.source, ' to ', { format: effectMessage, args: effectArgs }];
        context.game.addMessage(`{${[...Array(messageArgs.length).keys()].join('}{')}}`, ...messageArgs);
    }
}
