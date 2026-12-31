import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { ZoneName } from '../../../core/Constants';

export default class AurraSingCrackshotSniper extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '3693364726',
            internalName: 'aurra-sing#crackshot-sniper'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addTriggeredAbility({
            title: 'Ready this unit',
            when: {
                onAttackDeclared: (event, context) =>
                    context.player.isOpponentOf(event.attack.attacker.controller) &&
                    event.attack.attacker.zoneName === ZoneName.GroundArena &&
                    event.attack.getAllTargets().includes(context.player.base),
            },
            immediateEffect: AbilityHelper.immediateEffects.ready(),
        });
    }
}
