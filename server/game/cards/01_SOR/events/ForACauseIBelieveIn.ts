import type { IAbilityHelper } from '../../../AbilityHelper';
import type { Card } from '../../../core/card/Card';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { Aspect, CardType, RelativePlayer } from '../../../core/Constants';

export default class ForACauseIBelieveIn extends EventCard {
    protected override getImplementationId() {
        return {
            id: '5767546527',
            internalName: 'for-a-cause-i-believe-in',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Reveal the top 4 cards of your deck',
            immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) => {
                const topCardsOfDeck = context.player.getTopCardsOfDeck(4);
                const heroicCount = this.getHeroicCountFromCards(topCardsOfDeck);
                const enemyBases = context.player.getEnemyBases();

                // Do a simple chat reveal if this will end the game
                const revealEffect = (enemyBases.length === 1 && heroicCount >= enemyBases[0].remainingHp)
                    ? AbilityHelper.immediateEffects.reveal({
                        target: topCardsOfDeck,
                    })
                    : AbilityHelper.immediateEffects.revealAndChooseOption({
                        target: topCardsOfDeck,
                        perCardButtons: [
                            {
                                text: 'Put on top',
                                arg: 'top',
                                immediateEffect: AbilityHelper.immediateEffects.moveToTopOfDeck({})
                            },
                            {
                                text: 'Discard',
                                arg: 'discard',
                                immediateEffect: AbilityHelper.immediateEffects.discardSpecificCard()
                            }
                        ]
                    });

                return [
                    revealEffect,
                    // "an enemy base" for each of the cards: with several, the damage can be split among them
                    enemyBases.length > 1
                        ? AbilityHelper.immediateEffects.distributeDamageAmong({
                            amountToDistribute: heroicCount,
                            canChooseNoTargets: false,
                            controller: RelativePlayer.Opponent,
                            cardTypeFilter: CardType.Base
                        })
                        : AbilityHelper.immediateEffects.damage({
                            target: enemyBases,
                            amount: heroicCount
                        })
                ];
            }),
        });
    }

    private getHeroicCountFromCards(cards: Card[]): number {
        return cards
            .reduce((acc, card) => {
                if (card.aspects.includes(Aspect.Heroism)) {
                    acc += 1;
                }
                return acc;
            }, 0);
    }
}