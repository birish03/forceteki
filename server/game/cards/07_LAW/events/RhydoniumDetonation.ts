import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { EventCard } from '../../../core/card/EventCard';
import { WildcardCardType } from '../../../core/Constants';
import { eachPlayerSelectsAUnit } from '../../../core/utils/PlayerChoices';

export default class RhydoniumDetonation extends EventCard {
    protected override getImplementationId() {
        return {
            id: '9032736769',
            internalName: 'rhydonium-detonation',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper): void {
        registrar.setEventAbility({
            title: 'Each player may return a non-leader unit to its owner\'s hand',
            immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) => eachPlayerSelectsAUnit(context, {
                AbilityHelper,
                activePromptTitle: 'Choose a non-leader unit to return to its owner\'s hand',
                cardTypeFilter: WildcardCardType.NonLeaderUnit,
                abilityPlayerChooses: 'first',
                anyPlayersUnits: true,
                optional: true,
                effect: () => AbilityHelper.immediateEffects.returnToHand()
            })),
            then: {
                title: 'Defeat all non-leader units',
                immediateEffect: AbilityHelper.immediateEffects.defeat((context) => ({
                    target: context.game.getArenaUnits({
                        condition: (card) => card.isNonLeaderUnit()
                    })
                }))
            }
        });
    }
}
