import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { WildcardCardType } from '../../../core/Constants';
import { eachPlayerSelectsAUnit } from '../../../core/utils/PlayerChoices';

export default class WreckerWreckingTheEmpire extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '3294976485',
            internalName: 'wrecker#wrecking-the-empire',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'Each player chooses a unit they control. Deal 3 damage to each chosen unit',
            immediateEffect: abilityHelper.immediateEffects.simultaneous((context) => eachPlayerSelectsAUnit(context, {
                AbilityHelper: abilityHelper,
                activePromptTitle: 'Choose a unit you control to deal 3 damage to',
                cardTypeFilter: WildcardCardType.Unit,
                abilityPlayerChooses: 'last',
                effect: () => abilityHelper.immediateEffects.damage({ amount: 3 })
            }))
        });
    }
}
