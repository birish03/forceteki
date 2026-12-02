import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { EventName, RelativePlayer, TargetMode, WildcardCardType } from '../../../core/Constants';
import type { Player } from '../../../core/Player';

export default class AnnihilatorTaggesFlagship extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '8582806124',
            internalName: 'annihilator#tagges-flagship'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addTriggeredAbility({
            title: 'Defeat an enemy unit',
            optional: true,
            when: {
                whenPlayed: true,
                whenDefeated: true
            },
            targetResolver: {
                controller: RelativePlayer.Opponent,
                cardTypeFilter: WildcardCardType.Unit,
                immediateEffect: AbilityHelper.immediateEffects.defeat()
            },
            ifYouDo: (ifYouDoContext) => ({
                title: `Discard all cards named ${this.getTargetTitle(ifYouDoContext)} from the opponent's hand and deck`,
                immediateEffect: AbilityHelper.immediateEffects.sequential([
                    AbilityHelper.immediateEffects.conditional({
                        condition: this.getTargetController(ifYouDoContext).hand.length > 0,
                        onTrue: AbilityHelper.immediateEffects.sequential(() => {
                            const matchingCardNames = this.getTargetController(ifYouDoContext).hand.filter((card) => card.title === this.getTargetTitle(ifYouDoContext));
                            return [
                                AbilityHelper.immediateEffects.lookAt(() => ({
                                    target: this.getTargetController(ifYouDoContext).hand,
                                    useDisplayPrompt: true
                                })),
                                AbilityHelper.immediateEffects.simultaneous(
                                    matchingCardNames.map((target) =>
                                        AbilityHelper.immediateEffects.discardSpecificCard({
                                            target: target
                                        })
                                    )
                                )
                            ];
                        }),
                    }),
                    AbilityHelper.immediateEffects.deckSearch({
                        searchWholeDeck: true,
                        cardCondition: (card) => card.title === this.getTargetTitle(ifYouDoContext),
                        selectedCardsImmediateEffect: AbilityHelper.immediateEffects.discardSpecificCard(),
                        targetMode: TargetMode.Unlimited,
                        activePromptTitle: `Select which cards named ${this.getTargetTitle(ifYouDoContext)} to discard from the opponent's deck`,
                        target: this.getTargetController(ifYouDoContext),
                        choosingPlayer: ifYouDoContext.player
                    })
                ])
            })
        });
    }

    /** The defeated unit's controller, whose hand and deck are searched (with several opponents, only theirs) */
    private getTargetController(context: AbilityContext): Player {
        return context.events.find((event) => event.name === EventName.OnCardDefeated)?.lastKnownInformation?.controller ?? context.target.controller;
    }

    private getTargetTitle(context: AbilityContext): string {
        return context.events.find((event) => event.name === EventName.OnCardDefeated)?.lastKnownInformation?.title ?? context.target.title;
    }
}