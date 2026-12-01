import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IUpgradeAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { UpgradeCard } from '../../../core/card/UpgradeCard';

export default class OldAccessCodes extends UpgradeCard {
    protected override getImplementationId () {
        return {
            id: '3840495762',
            internalName: 'old-access-codes',
        };
    }

    public override setupCardAbilities(registrar: IUpgradeAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'Draw a card',
            chooseOpponent: true,
            immediateEffect: AbilityHelper.immediateEffects.conditional({
                condition: (context) => context.player.getArenaUnits().length < context.getOpponent().getArenaUnits().length,
                onTrue: AbilityHelper.immediateEffects.draw(),
            })
        });
    }
}
