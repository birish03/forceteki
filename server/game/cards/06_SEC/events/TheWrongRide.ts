import type { IAbilityHelper } from '../../../AbilityHelper';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { TargetMode } from '../../../core/Constants';
import { choicesOfEnemyResources } from '../../../core/utils/PlayerChoices';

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
            targetResolver: {
                mode: TargetMode.Select,
                activePromptTitle: 'Choose whose resources to exhaust',
                choices: (context) => choicesOfEnemyResources(context, 2, 'Exhaust', (shares) => abilityHelper.immediateEffects.simultaneous(
                    shares.map(({ player, amount }) => abilityHelper.immediateEffects.exhaustResources({ amount, target: player }))
                )),
            }
        });
    }
}
