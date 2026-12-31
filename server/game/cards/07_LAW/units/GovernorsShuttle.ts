import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { WildcardCardType } from '../../../core/Constants';
import { eachPlayerSelectsAUnit } from '../../../core/utils/PlayerChoices';

export default class GovernorsShuttle extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '2268751344',
            internalName: 'governors-shuttle',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'Each player chooses a unit they control. Defeat those units.',
            immediateEffect: abilityHelper.immediateEffects.simultaneous((context) => eachPlayerSelectsAUnit(context, {
                AbilityHelper: abilityHelper,
                activePromptTitle: 'Choose a unit you control to defeat',
                cardTypeFilter: WildcardCardType.Unit,
                abilityPlayerChooses: 'last',
                effect: () => abilityHelper.immediateEffects.defeat()
            }))
        });
    }
}
