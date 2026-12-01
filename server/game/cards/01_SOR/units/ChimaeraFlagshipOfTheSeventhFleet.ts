import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { TargetMode } from '../../../core/Constants';

export default class ChimaeraFlagshipOfTheSeventhFleet extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '7728042035',
            internalName: 'chimaera#flagship-of-the-seventh-fleet',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addOnAttackAbility({
            title: 'Name a card',
            chooseOpponent: true,
            targetResolver: {
                mode: TargetMode.DropdownList,
                options: this.game.playableCardTitles,
                condition: (context) => context.getOpponent().hand.length > 0   // skip ability if opponent has no cards in hand
            },
            then: (thenContext) => ({
                title: 'An opponent reveals their hand and discards a card with that name from it',
                chooseOpponent: true,
                thenCondition: (context) => context.getOpponent().hand.length > 0,   // skip ability if opponent has no cards in hand
                immediateEffect: AbilityHelper.immediateEffects.sequential([
                    AbilityHelper.immediateEffects.reveal((context) => ({
                        target: context.getOpponent().hand,
                        useDisplayPrompt: true
                    })),
                    AbilityHelper.immediateEffects.discardCardsFromOwnHand((context) => ({
                        target: context.getOpponent(),
                        cardCondition: (card, _context) => card.title === thenContext.select,
                        amount: 1
                    }))
                ])
            })
        });
    }
}
