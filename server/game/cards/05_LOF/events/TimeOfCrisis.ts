import type { IAbilityHelper } from '../../../AbilityHelper';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { WildcardCardType } from '../../../core/Constants';
import { eachPlayerSelectsAUnit, unitsEachPlayerSelected } from '../../../core/utils/PlayerChoices';

export default class TimeOfCrisis extends EventCard {
    protected override getImplementationId() {
        return {
            id: '0466077140',
            internalName: 'time-of-crisis',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Each player chooses a unit they control. Deal 3 damage to each unit not chosen this way',
            immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) => eachPlayerSelectsAUnit(context, {
                AbilityHelper,
                activePromptTitle: 'Choose a unit you control. Each unit not chosen is dealt 3 damage',
                cardTypeFilter: WildcardCardType.Unit,
                abilityPlayerChooses: 'first'
            })),
            then: (thenContext) => {
                const chosenUnits = unitsEachPlayerSelected(thenContext);
                return {
                    title: 'Deal 3 damage to each unit not chosen this way',
                    immediateEffect: AbilityHelper.immediateEffects.damage({
                        amount: 3,
                        target: thenContext.game.getArenaUnits({ condition: (card) => !chosenUnits.includes(card) })
                    })
                };
            }
        });
    }
}
