import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { RelativePlayer, WildcardCardType, WildcardZoneName } from '../../../core/Constants';
import type { StateWatcherRegistrar } from '../../../core/stateWatcher/StateWatcherRegistrar';
import { EnumHelpers } from '../../../core/utils/EnumHelpers';
import { TextHelper } from '../../../core/utils/TextHelper';
import type { CardsPlayedThisPhaseWatcher } from '../../../stateWatchers/CardsPlayedThisPhaseWatcher';

export default class CongressOfMalastare extends NonLeaderUnitCard {
    private cardsPlayedThisPhaseWatcher: CardsPlayedThisPhaseWatcher;

    protected override getImplementationId () {
        return {
            id: '1629192496',
            internalName: 'congress-of-malastare',
        };
    }

    protected override setupStateWatchers (registrar: StateWatcherRegistrar, AbilityHelper: IAbilityHelper): void {
        this.cardsPlayedThisPhaseWatcher = AbilityHelper.stateWatchers.cardsPlayedThisPhase();
    }

    public override setupCardAbilities (registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addConstantAbility({
            title: `The first Upgrade you play each phase costs ${TextHelper.resource(1)} less`,
            targetController: RelativePlayer.Self,
            targetZoneFilter: WildcardZoneName.AnyArena,
            ongoingEffect: abilityHelper.ongoingEffects.decreaseCost({
                cardTypeFilter: WildcardCardType.Upgrade,
                match: (_card, adjusterSource) =>
                    this.cardsPlayedThisPhaseWatcher.hasYetToPlay(adjusterSource.controller, (playedCardEntry) => EnumHelpers.isUpgrade(playedCardEntry.playedAsType)),
                amount: 1
            }),
        });
    }
}