import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import type { Player } from '../../../core/Player';

export default class K2SOCassiansCounterpart extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '3232845719',
            internalName: 'k2so#cassians-counterpart',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addWhenDefeatedAbility({
            title: 'For each opponent, deal 3 damage to their base or they discard a card from their hand',
            // Twin Suns: one choice for each opponent, made one after another, and resolved together (CR 7.1.4a)
            immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) =>
                context.player.opponentsInPlayerOrder.map((opponent) => this.chooseForOpponent(opponent, AbilityHelper))
            )
        });
    }

    /** K-2SO's controller chooses what happens to `opponent`: 3 damage to their base, or they discard a card */
    private chooseForOpponent<TContext extends AbilityContext>(opponent: Player, AbilityHelper: IAbilityHelper) {
        return AbilityHelper.immediateEffects.chooseModalEffects<TContext>((context) => {
            const severalOpponents = context.player.opponents.length > 1;
            return {
                amountOfChoices: 1,
                choices: {
                    [severalOpponents ? `Deal 3 damage to ${opponent.name}'s base` : 'Deal 3 damage to opponent\'s base']:
                        AbilityHelper.immediateEffects.damage({ amount: 3, target: opponent.base }),
                    [severalOpponents ? `${opponent.name} discards a card` : 'The opponent discards a card']:
                        AbilityHelper.immediateEffects.discardCardsFromOwnHand({ amount: 1, target: opponent }),
                }
            };
        });
    }
}
