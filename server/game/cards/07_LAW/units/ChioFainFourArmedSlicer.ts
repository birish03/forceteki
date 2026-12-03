import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { TargetMode } from '../../../core/Constants';
import { choicesForEachPairOfPlayers } from '../../../core/utils/PlayerChoices';

export default class ChioFainFourArmedSlicer extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '3569658495',
            internalName: 'chio-fain#fourarmed-slicer'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addOnAttackAbility({
            title: 'Choose 2 players. They each draw a card',
            // with two players there is nothing to choose: both draw
            contextTitle: (context) => (context.game.getRemainingPlayers().length === 2 ? 'Both players draw a card' : 'Choose 2 players. They each draw a card'),
            optional: true,
            targetResolver: {
                activePromptTitle: 'Choose 2 players. They each draw a card',
                mode: TargetMode.Select,
                choices: (context) => choicesForEachPairOfPlayers(context, (players) => AbilityHelper.immediateEffects.draw({
                    target: players,
                    amount: 1
                }))
            }
        });
    }
}