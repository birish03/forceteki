import type { IAbilityHelper } from '../../../AbilityHelper';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';

export default class TheWrongRide extends EventCard {
    protected override getImplementationId() {
        return {
            id: '8796918121',
            internalName: 'the-wrong-ride',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Exhaust 2 enemy resources',
            // TSTODO: with several opponents the 2 resources may come from any of them; for now one chosen opponent's
            chooseOpponent: true,
            immediateEffect: abilityHelper.immediateEffects.exhaustResources((context) => ({ amount: 2, target: context.getOpponent() }))
        });
    }
}