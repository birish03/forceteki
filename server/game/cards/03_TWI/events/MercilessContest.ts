import type { IAbilityHelper } from '../../../AbilityHelper';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { WildcardCardType } from '../../../core/Constants';
import { eachPlayerSelectsAUnit } from '../../../core/utils/PlayerChoices';

export default class MercilessContest extends EventCard {
    protected override getImplementationId() {
        return {
            id: '4412828936',
            internalName: 'merciless-contest',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Each player chooses a non-leader unit they control. Defeat those units.',
            immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) => eachPlayerSelectsAUnit(context, {
                AbilityHelper,
                activePromptTitle: 'Choose a non-leader unit you control to defeat',
                cardTypeFilter: WildcardCardType.NonLeaderUnit,
                abilityPlayerChooses: 'last',
                effect: () => AbilityHelper.immediateEffects.defeat()
            }))
        });
    }
}
