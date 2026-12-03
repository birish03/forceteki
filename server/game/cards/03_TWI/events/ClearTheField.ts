import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { EventCard } from '../../../core/card/EventCard';

export default class ClearTheField extends EventCard {
    protected override getImplementationId () {
        return {
            id: '9620454519',
            internalName: 'clear-the-field'
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Choose a non-leader that costs 3 or less. Return it and each enemy non-leader unit with the same name as it to their owner\'s hand.',
            targetResolver: {
                cardCondition: (card) => card.isNonLeaderUnit() && card.cost <= 3,
                immediateEffect: AbilityHelper.immediateEffects.returnToHand((context) => {
                    // every opponent's units with that name (Twin Suns), and the chosen unit whoever controls it
                    const sameNameEnemyUnits = context.player.getEnemyArenaUnits({ condition: (card) => card.isNonLeaderUnit() && card.title === context.target.title });
                    return { target: sameNameEnemyUnits.includes(context.target) ? sameNameEnemyUnits : [context.target, ...sameNameEnemyUnits] };
                }),
            }
        });
    }
}
