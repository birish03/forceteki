import type { IAbilityHelper } from '../../../AbilityHelper';
import type { TriggeredAbilityContext } from '../../../core/ability/TriggeredAbilityContext';
import type { IUpgradeAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { IUnitCard } from '../../../core/card/propertyMixins/UnitProperties';
import { UpgradeCard } from '../../../core/card/UpgradeCard';
import { TargetMode } from '../../../core/Constants';

export default class StolenStarpathUnit extends UpgradeCard {
    protected override getImplementationId () {
        return {
            id: '4966696528',
            internalName: 'stolen-starpath-unit',
        };
    }

    public override setupCardAbilities (registrar: IUpgradeAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addGainOnAttackAbilityTargetingAttached({
            title: 'Name a card, reveal opponent\'s hand, and create a Spy token for each card with that name',
            targetResolver: {
                mode: TargetMode.DropdownList,
                options: this.game.playableCardTitles,
                condition: (context) => this.defendingPlayersHands(context).length > 0   // skip ability if opponent has no cards in hand
            },
            then: (thenContext) => ({
                title: 'An opponent reveals their hand. Create a Spy token for each card in their hand with that name',
                thenCondition: (context) => this.defendingPlayersHands(context).length > 0,   // skip ability if opponent has no cards in hand
                immediateEffect: abilityHelper.immediateEffects.sequential([
                    abilityHelper.immediateEffects.reveal((context) => ({
                        target: this.defendingPlayersHands(context),
                        useDisplayPrompt: true
                    })),
                    abilityHelper.immediateEffects.createSpy((context) => ({
                        amount: this.defendingPlayersHands(context).filter((x) => x.title === thenContext.select).length,
                    }))
                ])
            })
        });
    }

    /** The cards in the defending player's hand, or in both if two opponents' units are attacked (ruling R60) */
    private defendingPlayersHands(context: TriggeredAbilityContext<IUnitCard>) {
        return context.event.attack.getDefendingPlayers().flatMap((player) => player.hand);
    }
}
