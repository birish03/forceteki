import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { CardType, Trait } from '../../../core/Constants';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';
import { getPlayedCardCost } from '../../../core/utils/PlayedCardCost';

export default class TacticalDroidCommander extends NonLeaderUnitCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId () {
        return {
            id: '3589814405',
            internalName: 'tactical-droid-commander',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter): void {
        registrar.addTriggeredAbility({
            title: 'You may exhaust a unit that costs the same or less than the played unit.',
            optional: true,
            when: {
                onCardPlayed: (event, context) =>
                    event.cardTypeWhenInPlay === CardType.BasicUnit &&
                    event.card !== context.source &&
                    event.player === context.player &&
                    event.card.hasSomeTrait(Trait.Separatist)
            },
            targetResolver: {
                cardCondition: (card, context) => card.isUnit() && card.cost <= getPlayedCardCost(context.event.card, cardStates),
                immediateEffect: AbilityHelper.immediateEffects.exhaust()
            }
        });
    }
}
