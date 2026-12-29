import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import type { IAbilityHelper } from '../../../AbilityHelper';
import type { TriggeredAbilityContext } from '../../../core/ability/TriggeredAbilityContext';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';
import { Helpers } from '../../../core/utils/Helpers';

export default class TheGreatProgenitorFirstOfTheDrengir extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '1666373167',
            internalName: 'the-great-progenitor#first-of-the-drengir',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.addWhenAttackEndsAbility({
            title: 'Give a Weakness token to this unit. If you do, create a Beast token for each Weakness token on this unit',
            contextTitle: (context) => `Give a Weakness token to this unit. If you do, create ${Helpers.pluralize(this.weaknessTokenCount(context, cardStates) + 1, '1 Beast token', 'Beast tokens')}`,
            attackerMustSurvive: true,
            optional: true,
            immediateEffect: abilityHelper.immediateEffects.giveWeakness((context) => ({ target: context.source })),
            ifYouDo: (ifYouDoContext) => {
                const weaknessCount = this.weaknessTokenCount(ifYouDoContext, cardStates);
                return {
                    title: `Create ${weaknessCount} Beast tokens`,
                    immediateEffect: abilityHelper.immediateEffects.createBeast({
                        amount: weaknessCount,
                        target: ifYouDoContext.player
                    })
                };
            }
        });
    }

    private weaknessTokenCount(context: TriggeredAbilityContext<NonLeaderUnitCard>, cardStates: ICardStateGetter): number {
        return context.thisUnit.upgrades.filter((upgrade) => cardStates.getLastKnownProperties(upgrade).isWeakness()).length;
    }
}