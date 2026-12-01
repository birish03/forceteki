import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { ZoneName } from '../../../core/Constants';

export default class AggrievedParliamentarian extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '2535372432',
            internalName: 'aggrieved-parliamentarian',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        // TODO need a target resolver for twin suns
        registrar.addWhenPlayedAbility({
            title: 'Your opponent shuffle their discard pile and put it on the bottom of their deck',
            chooseOpponent: true,
            immediateEffect: AbilityHelper.immediateEffects.moveToBottomOfDeck((context) => ({
                target: context.getOpponent().getCardsInZone(ZoneName.Discard),
                shuffleMovedCards: true,
            }))
        });
    }
}
