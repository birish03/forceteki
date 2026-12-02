import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { TargetMode } from '../../../core/Constants';
import type { IChoicesInterface } from '../../../TargetInterfaces';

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
                // with several opponents the 2 resources may come from any of them: both from one, or one each from two.
                // With one opponent, the only choice is made without a prompt
                choices: (context) => this.exhaustChoices(context, abilityHelper),
            }
        });
    }

    private exhaustChoices(context: AbilityContext, abilityHelper: IAbilityHelper): IChoicesInterface {
        const opponents = context.player.opponents;
        const choices: IChoicesInterface = {};

        for (const opponent of opponents) {
            choices[`Exhaust 2 of ${opponent.name}'s resources`] = abilityHelper.immediateEffects.exhaustResources({ amount: 2, target: opponent });
        }
        for (let i = 0; i < opponents.length; i++) {
            for (let j = i + 1; j < opponents.length; j++) {
                choices[`Exhaust 1 of ${opponents[i].name}'s and 1 of ${opponents[j].name}'s resources`] = abilityHelper.immediateEffects.simultaneous([
                    abilityHelper.immediateEffects.exhaustResources({ amount: 1, target: opponents[i] }),
                    abilityHelper.immediateEffects.exhaustResources({ amount: 1, target: opponents[j] }),
                ]);
            }
        }

        return choices;
    }
}
