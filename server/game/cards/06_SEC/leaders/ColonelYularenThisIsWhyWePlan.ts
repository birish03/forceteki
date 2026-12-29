import type { IAbilityHelper } from '../../../AbilityHelper';
import type { ILeaderUnitAbilityRegistrar, ILeaderUnitLeaderSideAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { LeaderUnitCard } from '../../../core/card/LeaderUnitCard';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';

export default class ColonelYularenThisIsWhyWePlan extends LeaderUnitCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '2334944054',
            internalName: 'colonel-yularen#this-is-why-we-plan',
        };
    }

    protected override setupLeaderSideAbilities(registrar: ILeaderUnitLeaderSideAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.addActionAbility({
            title: 'Attack with a unit',
            cost: AbilityHelper.costs.exhaustSelf(),
            targetResolver: {
                immediateEffect: AbilityHelper.immediateEffects.attack()
            },
            ifYouDo: (ifYouDoContext) => ({
                title: 'Attack with a unit that costs less',
                optional: true,
                initiateAttack: {
                    // the first unit may have been defeated by its attack
                    attackerCondition: (card) =>
                        card.isUnit() && card.cost < cardStates.getLastKnownProperties(ifYouDoContext.target).asUnit().cost,
                }
            })
        });
    }

    protected override setupLeaderUnitSideAbilities(registrar: ILeaderUnitAbilityRegistrar) {
        registrar.addWhenAttackEndsAbility({
            title: 'Attack with another unit that costs 4 or less',
            attackerMustSurvive: true,
            optional: true,
            initiateAttack: {
                attackerCondition: (card) => card.isUnit() && card.cost <= 4,
            }
        });
    }
}