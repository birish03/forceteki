import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { RelativePlayer, TargetMode, WildcardCardType } from '../../../core/Constants';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';
import type { Player } from '../../../core/Player';

export default class AnnihilatorTaggesFlagship extends NonLeaderUnitCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '8582806124',
            internalName: 'annihilator#tagges-flagship'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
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
                title: `Discard all cards named ${this.getTargetTitle(ifYouDoContext, cardStates)} from the opponent's hand and deck`,
                immediateEffect: AbilityHelper.immediateEffects.sequential([
                    AbilityHelper.immediateEffects.conditional({
                        condition: this.getTargetController(ifYouDoContext, cardStates).hand.length > 0,
                        onTrue: AbilityHelper.immediateEffects.sequential(() => {
                            const matchingCardNames = this.getTargetController(ifYouDoContext, cardStates).hand.filter((card) => card.title === this.getTargetTitle(ifYouDoContext, cardStates));
                            return [
                                AbilityHelper.immediateEffects.lookAt(() => ({
                                    target: this.getTargetController(ifYouDoContext, cardStates).hand,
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
                        cardCondition: (card) => card.title === this.getTargetTitle(ifYouDoContext, cardStates),
                        selectedCardsImmediateEffect: AbilityHelper.immediateEffects.discardSpecificCard(),
                        targetMode: TargetMode.Unlimited,
                        activePromptTitle: `Select which cards named ${this.getTargetTitle(ifYouDoContext, cardStates)} to discard from the opponent's deck`,
                        target: this.getTargetController(ifYouDoContext, cardStates),
                        choosingPlayer: ifYouDoContext.player
                    })
                ])
            })
        });
    }

    /** The defeated unit's controller, whose hand and deck are searched (with several opponents, only theirs) */
    private getTargetController(context: AbilityContext, cardStates: ICardStateGetter): Player {
        return cardStates.getLastKnownProperties(context.target).controller;
    }

    /** The name it had as it was defeated: a Clone's is that of the unit it copied */
    private getTargetTitle(context: AbilityContext, cardStates: ICardStateGetter): string {
        return cardStates.getLastKnownProperties(context.target).title;
    }
}