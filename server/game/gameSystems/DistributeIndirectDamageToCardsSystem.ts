import type { AbilityContext } from '../core/ability/AbilityContext';
import type { Card } from '../core/card/Card';
import type { Player } from '../core/Player';
import { DamageType, EffectName, MetaEventName, RelativePlayer } from '../core/Constants';
import type { DistributePromptType } from '../core/gameSteps/PromptInterfaces';
import { StatefulPromptType } from '../core/gameSteps/PromptInterfaces';
import { DamageSystem } from './DamageSystem';
import type { IDistributeAmongTargetsSystemProperties } from './DistributeAmongTargetsSystem';
import { DistributeAmongTargetsSystem } from './DistributeAmongTargetsSystem';

interface IIndirectDamageTargetPlayerProperties {

    /**
     * The player taking the indirect damage, when it is one of several opponents (Twin Suns): it goes only on their
     * cards, and they distribute it unless an effect lets the dealing player do so
     */
    targetPlayer?: Player;
}

export type IDistributeIndirectDamageToCardsSystemProperties<TContext extends AbilityContext = AbilityContext> =
  Omit<IDistributeAmongTargetsSystemProperties<TContext>, 'canChooseNoTargets' | 'controller' | 'maxTargets'> & IIndirectDamageTargetPlayerProperties;

/**
 * System for distributing indirect damage among target cards.
 * Will prompt the user to select where to put the damage (unless auto-selecting a single target is possible).
 */
export class DistributeIndirectDamageToCardsSystem<TContext extends AbilityContext = AbilityContext> extends DistributeAmongTargetsSystem<TContext> {
    public override readonly eventName = MetaEventName.DistributeIndirectDamageToCards;
    public override readonly name = 'distributeIndirectDamageToCards';

    public override promptType: DistributePromptType = StatefulPromptType.DistributeIndirectDamage;

    public constructor(properties: IDistributeIndirectDamageToCardsSystemProperties<TContext>) {
        super({
            ...properties,
            canChooseNoTargets: false,
            maxTargets: null,
        });
    }

    protected override generateEffectSystem(target: Card = null, amount = 1): DamageSystem {
        // the pending ability damage increase (e.g. Ty Yorrick) is already included in the distributed total
        return new DamageSystem({ type: DamageType.Ability, target, amount, isIndirect: true, ignoreAbilityDamageIncrease: true });
    }

    protected override canDistributeLessDefault(): boolean {
        return false;
    }

    protected override getDistributedAmountFromEvent(event): number {
        return event.damageDealt;
    }

    public override generatePropertiesFromContext(context: TContext, additionalProperties: Partial<IDistributeIndirectDamageToCardsSystemProperties<TContext>> = {}): IDistributeAmongTargetsSystemProperties<AbilityContext<Card>> {
        // with several opponents, the damage goes only on the targeted player's cards (the selector is built from cardCondition)
        const targetPlayer = (this.properties as IDistributeIndirectDamageToCardsSystemProperties<TContext>)?.targetPlayer;
        const targetsOnePlayer = targetPlayer != null && targetPlayer !== context.player;
        const cardCondition = additionalProperties.cardCondition ?? this.properties?.cardCondition;

        const properties = super.generatePropertiesFromContext(context, {
            ...additionalProperties,
            player: RelativePlayer.Opponent,
            controller: this.properties.player ?? RelativePlayer.Opponent,
            ...(targetsOnePlayer
                ? { cardCondition: (card: Card, context: TContext) => card.controller === targetPlayer && (cardCondition?.(card, context) ?? true) }
                : {}),
        });

        if (context.player.assignIndirectDamageDealtToOpponents()) {
            properties.player = RelativePlayer.Self;
        }
        if (context.source.isUnit() && context.source.hasOngoingEffect(EffectName.AssignIndirectDamageDealtByUnit)) {
            properties.player = RelativePlayer.Self;
        }
        if (targetsOnePlayer) {
            properties.choosingPlayer = properties.player === RelativePlayer.Self ? context.player : targetPlayer;
        }

        return properties;
    }

    protected override getDistributionNouns(): { singular: string } {
        return { singular: 'indirect damage' };
    }

    protected override getDistributionVerb(): string {
        return 'deal';
    }
}
