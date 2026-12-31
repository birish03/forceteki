import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { IAbilityHelper } from '../../../AbilityHelper';
import { exchangeControlTargetResolvers } from '../../../core/utils/ExchangeControl';

export default class ChooseSides extends EventCard {
    protected override getImplementationId() {
        return {
            id: '2346145249',
            internalName: 'choose-sides'
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Choose a friendly non-leader unit and an enemy non-leader unit. Exchange control of those units.',
            targetResolvers: exchangeControlTargetResolvers(AbilityHelper)
        });
    }
}
