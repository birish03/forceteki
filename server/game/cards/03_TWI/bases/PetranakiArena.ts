import { BaseCard } from '../../../core/card/BaseCard';
import type { IAbilityHelper } from '../../../AbilityHelper';
import { RelativePlayer, WildcardCardType } from '../../../core/Constants';
import type { IBaseAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';

export default class PetranakiArena extends BaseCard {
    protected override getImplementationId () {
        return {
            id: '9652861741',
            internalName: 'petranaki-arena',
        };
    }

    public override setupCardAbilities(registrar: IBaseAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addConstantAbility({
            title: 'Each leader unit you control gets +1/+0',
            targetController: RelativePlayer.Self,
            // "you control": not a teammate's leader, though it is friendly
            matchTarget: (card, context) => card.controller === context.player,
            targetCardTypeFilter: WildcardCardType.LeaderUnit,
            ongoingEffect: AbilityHelper.ongoingEffects.modifyStats({ power: 1, hp: 0 })
        });
    }
}
