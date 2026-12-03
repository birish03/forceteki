import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { CardType, RelativePlayer, Trait, WildcardCardType, ZoneName } from '../../../core/Constants';
import type { Player } from '../../../core/Player';
import type { AbilityContext } from '../../../core/ability/AbilityContext';

export default class GiantGorax extends NonLeaderUnitCard {
    protected override getImplementationId () {
        return {
            id: '3695328235',
            internalName: 'giant-gorax',
        };
    }

    public override setupCardAbilities (registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addTriggeredAbility({
            title: 'Each opponent chooses an effect',
            when: {
                onAttack: true,
                whenDefeated: true,
            },
            immediateEffect: abilityHelper.immediateEffects.conditional({
                condition: (context) => context.player.base.hasSomeTrait(Trait.Endor),
                // Twin Suns: each opponent makes their own choice, one after another in player order, and the effects
                // they chose resolve together (CR 7.1.4a)
                onTrue: abilityHelper.immediateEffects.simultaneous((context) =>
                    context.player.opponentsInPlayerOrder.map((opponent) => this.opponentChoosesAnEffect(opponent, abilityHelper))
                )
            })
        });
    }

    /** `opponent` chooses: Gorax's controller deals 3 damage to a unit or base they control, or they discard a card and defeat a resource */
    private opponentChoosesAnEffect<TContext extends AbilityContext>(opponent: Player, abilityHelper: IAbilityHelper) {
        return abilityHelper.immediateEffects.chooseModalEffects<TContext>((context) => ({
            amountOfChoices: 1,
            choosingPlayer: opponent,
            choices: {
                ['Your opponent deals 3 damage to your base or a unit you control']:
                    abilityHelper.immediateEffects.selectCard({
                        activePromptTitle: context.player.opponents.length > 1
                            ? `Deal 3 damage to a unit or base ${opponent.name} controls`
                            : 'Deal 3 damage to an enemy unit or base',
                        cardTypeFilter: [WildcardCardType.Unit, CardType.Base],
                        controller: RelativePlayer.Opponent,
                        cardCondition: (card) => card.controller === opponent,
                        immediateEffect: abilityHelper.immediateEffects.damage({ amount: 3 })
                    }),
                ['Discard a card from your hand and defeat a resource you control']:
                    abilityHelper.immediateEffects.simultaneous([
                        abilityHelper.immediateEffects.discardCardsFromOwnHand({
                            amount: 1,
                            target: opponent,
                        }),
                        abilityHelper.immediateEffects.selectCard({
                            activePromptTitle: 'Defeat a resource you control',
                            choosingPlayer: opponent,
                            zoneFilter: ZoneName.Resource,
                            controller: RelativePlayer.Opponent,
                            cardCondition: (card) => card.controller === opponent,
                            immediateEffect: abilityHelper.immediateEffects.defeat(),
                        }),
                    ])
            }
        }));
    }
}
