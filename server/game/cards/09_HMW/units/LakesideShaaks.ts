import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { readyFriendlyResources } from '../../../core/utils/PlayerChoices';

export default class LakesideShaaks extends NonLeaderUnitCard {
    protected override getImplementationId () {
        return {
            id: '8486848877',
            internalName: 'lakeside-shaaks'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'Ready a friendly resource.',
            immediateEffect: readyFriendlyResources(AbilityHelper, 1)
        });
    }
}