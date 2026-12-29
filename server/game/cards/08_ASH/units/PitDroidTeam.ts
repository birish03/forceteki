import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { Card } from '../../../core/card/Card';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { RelativePlayer, WildcardCardType, WildcardZoneName } from '../../../core/Constants';
import type { StateWatcherRegistrar } from '../../../core/stateWatcher/StateWatcherRegistrar';
import { TextHelper } from '../../../core/utils/TextHelper';
import type { CardsPlayedThisPhaseWatcher } from '../../../stateWatchers/CardsPlayedThisPhaseWatcher';

export default class PitDroidTeam extends NonLeaderUnitCard {
    private cardsPlayedThisPhaseWatcher: CardsPlayedThisPhaseWatcher;

    protected override getImplementationId() {
        return {
            id: '1178697110',
            internalName: 'pit-droid-team',
        };
    }

    protected override setupStateWatchers(registrar: StateWatcherRegistrar, AbilityHelper: IAbilityHelper): void {
        this.cardsPlayedThisPhaseWatcher = AbilityHelper.stateWatchers.cardsPlayedThisPhase();
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addConstantAbility({
            title: `The first upgrade you play on another friendly unit each phase costs ${TextHelper.resource(1)} less`,
            targetController: RelativePlayer.Self,
            targetZoneFilter: WildcardZoneName.AnyArena,
            ongoingEffect: AbilityHelper.ongoingEffects.decreaseCost({
                cardTypeFilter: WildcardCardType.Upgrade,
                amount: 1,
                match: (_card, adjusterSource) => this.isFirstUpgradePlayedOnAnotherFriendlyUnitThisPhase(adjusterSource),
                attachTargetCondition: (attachTarget, context, adjusterSource) =>
                    attachTarget.isUnit() &&
                    context.player.isFriendlyCard(attachTarget) &&
                    attachTarget !== adjusterSource,
            }),
        });
    }

    private isFirstUpgradePlayedOnAnotherFriendlyUnitThisPhase(adjusterSource: Card) {
        return this.cardsPlayedThisPhaseWatcher.hasYetToPlay(adjusterSource.controller, (playedCardEntry) =>
            playedCardEntry.parentCard?.isUnit() &&
            adjusterSource.controller.isFriendlyTo(playedCardEntry.parentCardController) &&
            playedCardEntry.parentCard !== adjusterSource
        );
    }
}
