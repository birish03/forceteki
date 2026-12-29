import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { CardType, DamageModificationType, RelativePlayer, Trait, WildcardCardType, WildcardZoneName } from '../../../core/Constants';
import type { StateWatcherRegistrar } from '../../../core/stateWatcher/StateWatcherRegistrar';
import type { CardsPlayedThisPhaseWatcher } from '../../../stateWatchers/CardsPlayedThisPhaseWatcher';
import type { IAbilityHelper } from '../../../AbilityHelper';
import type { Card } from '../../../core/card/Card';
import type { Player } from '../../../core/Player';
import { TextHelper } from '../../../core/utils/TextHelper';

export default class MalakiliLovingRancorKeeper extends NonLeaderUnitCard {
    private cardsPlayedThisPhaseWatcher: CardsPlayedThisPhaseWatcher;

    protected override getImplementationId() {
        return {
            id: '4945479132',
            internalName: 'malakili#loving-rancor-keeper',
        };
    }

    protected override setupStateWatchers(registrar: StateWatcherRegistrar, AbilityHelper: IAbilityHelper): void {
        this.cardsPlayedThisPhaseWatcher = AbilityHelper.stateWatchers.cardsPlayedThisPhase();
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addConstantAbility({
            title: `The first ${TextHelper.Trait.Creature} unit you play each phase costs ${TextHelper.resource(1)} less`,
            targetController: RelativePlayer.Self,
            targetCardTypeFilter: WildcardCardType.Unit,
            targetZoneFilter: WildcardZoneName.AnyArena,
            ongoingEffect: AbilityHelper.ongoingEffects.decreaseCost({
                cardTypeFilter: WildcardCardType.NonLeaderUnit,
                match: (card, adjusterSource) => this.isFirstCreatureUnitPlayedThisPhase(card, adjusterSource.controller),
                amount: 1
            }),
        });

        registrar.addDamageModificationAbility({
            title: `If a friendly ${TextHelper.Trait.Creature} unit would deal damage to a friendly unit, prevent that damage`,
            modificationType: DamageModificationType.PreventAll,
            shouldCardHaveDamageModification: (card, context) => this.isDamageFromFriendlyCreatureUnit(card, context),
        });
    }

    private isDamageFromFriendlyCreatureUnit(card, context) {
        const event = context.event;
        if (!context.player.isFriendlyCard(card)) {
            return false;
        }
        if (!context.player.isFriendlyTo(event.damageSource.player)) {
            return false;
        }
        if (!event.damageSource.card?.isUnit()) {
            return false;
        }
        if (!event.damageSource.card?.hasSomeTrait(Trait.Creature)) {
            return false;
        }
        return true;
    }

    private isFirstCreatureUnitPlayedThisPhase(card: Card, player: Player) {
        return card.hasSomeTrait(Trait.Creature) &&
          this.cardsPlayedThisPhaseWatcher.hasYetToPlay(player, (playedCardEntry) =>
              playedCardEntry.playedAsType === CardType.BasicUnit &&
              playedCardEntry.card.hasSomeTrait(Trait.Creature)
          );
    }
}
