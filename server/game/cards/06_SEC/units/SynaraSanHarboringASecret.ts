import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { readyFriendlyResources } from '../../../core/utils/PlayerChoices';

export default class SynaraSanHarboringASecret extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '7111202788',
            internalName: 'synara-san#harboring-a-secret',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addOnAttackAbility({
            title: 'For each friendly unit, ready a friendly resource',
            immediateEffect: readyFriendlyResources(abilityHelper, (context) => context.player.getFriendlyArenaUnits().length)
        });
    }
}
