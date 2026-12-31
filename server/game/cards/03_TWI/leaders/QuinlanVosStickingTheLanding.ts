import type { IAbilityHelper } from '../../../AbilityHelper';
import type { ILeaderUnitAbilityRegistrar, ILeaderUnitLeaderSideAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { LeaderUnitCard } from '../../../core/card/LeaderUnitCard';
import { CardType, RelativePlayer, WildcardCardType } from '../../../core/Constants';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';
import { getPlayedCardCost } from '../../../core/utils/PlayedCardCost';

export default class QuinlanVosStickingTheLanding extends LeaderUnitCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '2358113881',
            internalName: 'quinlan-vos#sticking-the-landing',
        };
    }

    protected override setupLeaderSideAbilities(registrar: ILeaderUnitLeaderSideAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.addTriggeredAbility({
            title: 'Exhaust this leader to deal 1 damage to an enemy unit that costs the same as the played unit',
            when: {
                onCardPlayed: (event, context) =>
                    event.player === context.player &&
                    event.cardTypeWhenInPlay === CardType.BasicUnit,
            },
            optional: true,
            immediateEffect: AbilityHelper.immediateEffects.exhaust(),
            ifYouDo: (ifYouDoContext) => ({
                title: 'Deal 1 damage to an enemy unit that costs the same as the played unit',
                targetResolver: {
                    controller: RelativePlayer.Opponent,
                    cardTypeFilter: WildcardCardType.Unit,
                    cardCondition: (card) => card.isUnit() && card.cost === getPlayedCardCost(ifYouDoContext.event.card, cardStates),
                    immediateEffect: AbilityHelper.immediateEffects.damage({ amount: 1 })
                }
            })
        });
    }

    protected override setupLeaderUnitSideAbilities(registrar: ILeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.addTriggeredAbility({
            title: 'Deal 1 damage to an enemy unit that costs the same as or less than the played unit',
            when: {
                onCardPlayed: (event, context) =>
                    event.player === context.player &&
                    event.cardTypeWhenInPlay === CardType.BasicUnit,
            },
            optional: true,
            targetResolver: {
                controller: RelativePlayer.Opponent,
                cardTypeFilter: WildcardCardType.Unit,
                cardCondition: (card, context) => card.isUnit() && card.cost <= getPlayedCardCost(context.event.card, cardStates),
                immediateEffect: AbilityHelper.immediateEffects.damage({ amount: 1 })
            }
        });
    }
}

