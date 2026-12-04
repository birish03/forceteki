import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';

export default class EmissarysSheathipede extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '2511177657',
            internalName: 'emissarys-sheathipede',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addWhenDefeatedAbility({
            title: 'Each opponent may ready a resource',
            // Twin Suns: each opponent decides for themselves, one after another, and the resources ready together (CR 7.1.4a)
            immediateEffect: abilityHelper.immediateEffects.simultaneous((context) =>
                context.player.opponentsInPlayerOrder.map((opponent) =>
                    abilityHelper.immediateEffects.optional({
                        title: 'Ready a resource',
                        player: opponent,
                        innerSystem: abilityHelper.immediateEffects.readyResources({ target: opponent, amount: 1 })
                    })
                )
            )
        });
    }
}