import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';

export default class GuerillaAttackPod extends NonLeaderUnitCard {
    protected override getImplementationId () {
        return {
            id: '5335160564',
            internalName: 'guerilla-attack-pod'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'If a base has 15 or more damage on it, ready this unit',
            chooseOpponent: true,
            immediateEffect: AbilityHelper.immediateEffects.conditional({
                condition: (context) => context.player.base.damage >= 15 || context.getOpponent().base.damage >= 15,
                onTrue: AbilityHelper.immediateEffects.ready((context) => ({ target: context.source })),
            })
        });
    }
}
