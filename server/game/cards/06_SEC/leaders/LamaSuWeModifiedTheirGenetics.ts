import type { IAbilityHelper } from '../../../AbilityHelper';
import type {
    ILeaderUnitAbilityRegistrar,
    ILeaderUnitLeaderSideAbilityRegistrar
} from '../../../core/card/AbilityRegistrationInterfaces';
import { LeaderUnitCard } from '../../../core/card/LeaderUnitCard';
import { RelativePlayer, Trait, WildcardCardType, ZoneName } from '../../../core/Constants';
import { CostAdjustType } from '../../../core/cost/CostAdjuster';
import { TextHelper } from '../../../core/utils/TextHelper';

export default class LamaSuWeModifiedTheirGenetics extends LeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '5244376854',
            internalName: 'lama-su#we-modified-their-genetics',
        };
    }

    protected override setupLeaderSideAbilities(registrar: ILeaderUnitLeaderSideAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addActionAbility({
            title: `Play an upgrade from your hand on a friendly non-${TextHelper.Trait.Vehicle} unit. It costs ${TextHelper.resource(1)} less. If you do, deal 1 damage to that unit.`,
            cost: [abilityHelper.costs.exhaustSelf()],
            targetResolver: {
                // TODO remove cardTypeFilter but fix Choose nothing button before
                cardTypeFilter: WildcardCardType.Upgrade,
                zoneFilter: ZoneName.Hand,
                controller: RelativePlayer.Self,
                immediateEffect: abilityHelper.immediateEffects.playCardFromHand({
                    adjustCost: { costAdjustType: CostAdjustType.Decrease, amount: 1 },
                    playAsType: WildcardCardType.Upgrade,
                    attachTargetCondition: (target, context) =>
                        target.isUnit() &&
                        context.player.isFriendlyCard(target) &&
                        !target.hasSomeTrait(Trait.Vehicle),
                }),
            },
            ifYouDo: (ifYouDoContext) => {
                return ({
                    title: 'Deal 1 damage to that unit',
                    immediateEffect: abilityHelper.immediateEffects.damage({
                        amount: 1,
                        // the upgrade may have left play already, e.g. when its HP penalty defeated that unit.
                        // TODO: if the unique rule defeats the upgrade while that unit stays, the unit should still
                        // take the damage; that needs the unit it was attached to, which the engine doesn't keep
                        target: ifYouDoContext.target.isInPlay() ? ifYouDoContext.target.parentCard : null
                    })
                });
            },
        });
    }

    protected override setupLeaderUnitSideAbilities(registrar: ILeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addWhenAttackEndsAbility({
            title: `Play an upgrade from your discard pile on a friendly non-${TextHelper.Trait.Vehicle} unit. It costs ${TextHelper.resource(1)} less.`,
            optional: true,
            attackerMustSurvive: true,
            targetResolver: {
                zoneFilter: ZoneName.Discard,
                controller: RelativePlayer.Self,
                immediateEffect: abilityHelper.immediateEffects.playCardFromOutOfPlay({
                    adjustCost: { costAdjustType: CostAdjustType.Decrease, amount: 1 },
                    playAsType: WildcardCardType.Upgrade,
                    attachTargetCondition: (target, context) =>
                        target.isUnit() &&
                        context.player.isFriendlyCard(target) &&
                        !target.hasSomeTrait(Trait.Vehicle),
                }),
            },
        });
    }
}