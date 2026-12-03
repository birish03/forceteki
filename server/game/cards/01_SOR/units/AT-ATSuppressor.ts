import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { ZoneName } from '../../../core/Constants';

export default class ATATSuppressor extends NonLeaderUnitCard {
    protected override getImplementationId () {
        return {
            id: '6663619377',
            internalName: 'atat-suppressor'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'Exhaust all ground units',
            immediateEffect: AbilityHelper.immediateEffects.exhaust((context) => ({
                target: context.game.getArenaUnits({ arena: ZoneName.GroundArena })
            }))
        });
    }
}
