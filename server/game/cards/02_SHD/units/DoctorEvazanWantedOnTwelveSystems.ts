import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { readyFriendlyResources } from '../../../core/utils/PlayerChoices';

export default class DoctorEvazanWantedOnTwelveSystems extends NonLeaderUnitCard {
    protected override getImplementationId () {
        return {
            id: '6135081953',
            internalName: 'doctor-evazan#wanted-on-twelve-systems'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addBountyAbility({
            title: 'Ready up to 12 resources',
            // force resolution of this just to skip prompting the player. we can safely assume they will always want to ready all resources
            optional: false,
            immediateEffect: readyFriendlyResources(AbilityHelper, 12)
        });
    }
}
