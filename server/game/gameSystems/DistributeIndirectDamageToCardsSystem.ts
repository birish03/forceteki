import type { AbilityContext } from '../core/ability/AbilityContext';
import type { Card } from '../core/card/Card';
import type { Player } from '../core/Player';
import { DamageType, EffectName, MetaEventName } from '../core/Constants';
import type { DistributePromptType } from '../core/gameSteps/PromptInterfaces';
import { StatefulPromptType } from '../core/gameSteps/PromptInterfaces';
import { DamageSystem } from './DamageSystem';
import type { IDistributeAmongTargetsSystemProperties } from './DistributeAmongTargetsSystem';
import { DistributeAmongTargetsSystem } from './DistributeAmongTargetsSystem';

interface IIndirectDamageAmongTargetsProperties<TContext extends AbilityContext = AbilityContext> extends IDistributeAmongTargetsSystemProperties<TContext> {

    /** The player taking the indirect damage: it goes only on their cards, and they assign it unless an effect lets the dealing player do so */
    targetPlayer: Player;
}

export type IDistributeIndirectDamageToCardsSystemProperties<TContext extends AbilityContext = AbilityContext> =
  Omit<IIndirectDamageAmongTargetsProperties<TContext>, 'canChooseNoTargets' | 'controller' | 'player' | 'choosingPlayer' | 'maxTargets'>;

/**
 * System for distributing indirect damage among target cards.
 * Will prompt the user to select where to put the damage (unless auto-selecting a single target is possible).
 */
export class DistributeIndirectDamageToCardsSystem<TContext extends AbilityContext = AbilityContext> extends DistributeAmongTargetsSystem<TContext, IIndirectDamageAmongTargetsProperties<TContext>> {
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

    public override generatePropertiesFromContext(context: TContext, additionalProperties: Partial<IIndirectDamageAmongTargetsProperties<TContext>> = {}) {
        const { targetPlayer } = this.properties;

        const properties = super.generatePropertiesFromContext(context, {
            ...additionalProperties,
            controller: targetPlayer,
        });

        // a teammate (2v2 Twin Suns) isn't an opponent, so they assign the damage dealt to them
        const dealingPlayerAssigns = (context.player.assignIndirectDamageDealtToOpponents() && context.player.isOpponentOf(targetPlayer)) ||
          (context.source.isUnit() && context.source.hasOngoingEffect(EffectName.AssignIndirectDamageDealtByUnit));
        properties.choosingPlayer = dealingPlayerAssigns ? context.player : targetPlayer;

        return properties;
    }

    protected override getDistributionNouns(): { singular: string } {
        return { singular: 'indirect damage' };
    }

    protected override getDistributionVerb(): string {
        return 'deal';
    }
}
