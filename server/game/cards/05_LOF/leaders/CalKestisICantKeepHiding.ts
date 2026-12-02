import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { Card } from '../../../core/card/Card';
import type { IAbilityHelper } from '../../../AbilityHelper';
import type { ILeaderUnitAbilityRegistrar, ILeaderUnitLeaderSideAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { LeaderUnitCard } from '../../../core/card/LeaderUnitCard';
import { RelativePlayer, WildcardCardType } from '../../../core/Constants';

export default class CalKestisICantKeepHiding extends LeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '6677799440',
            internalName: 'cal-kestis#i-cant-keep-hiding',
        };
    }

    protected override setupLeaderSideAbilities(registrar: ILeaderUnitLeaderSideAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addActionAbility({
            title: 'An opponent chooses a ready unit they control. Exhaust that unit',
            cost: [AbilityHelper.costs.exhaustSelf(), AbilityHelper.costs.useTheForce()],
            targetResolver: {
                choosingPlayer: RelativePlayer.Opponent,
                controller: RelativePlayer.Opponent,
                cardTypeFilter: WildcardCardType.Unit,
                cardCondition: (card, context) => this.isReadyUnitOfChosenOpponent(card, context),
                immediateEffect: AbilityHelper.immediateEffects.exhaust()
            },
        });
    }

    protected override setupLeaderUnitSideAbilities(registrar: ILeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addOnAttackAbility({
            title: 'An opponent chooses a ready unit they control. Exhaust that unit',
            targetResolver: {
                choosingPlayer: RelativePlayer.Opponent,
                controller: RelativePlayer.Opponent,
                cardTypeFilter: WildcardCardType.Unit,
                cardCondition: (card, context) => this.isReadyUnitOfChosenOpponent(card, context),
                immediateEffect: AbilityHelper.immediateEffects.exhaust()
            },
        });
    }

    /**
     * A ready unit the opponent controls. With several opponents, the player first chooses the opponent (who then
     * chooses one of their own units); before that choice any opponent's ready unit counts.
     */
    private isReadyUnitOfChosenOpponent(card: Card, context: AbilityContext): boolean {
        return card.canBeExhausted() && !card.exhausted && (context.chosenOpponent == null || card.controller === context.chosenOpponent);
    }
}
