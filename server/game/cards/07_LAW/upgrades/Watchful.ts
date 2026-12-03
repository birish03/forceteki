import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IUpgradeAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { UpgradeCard } from '../../../core/card/UpgradeCard';
import { TargetMode } from '../../../core/Constants';
import { choicesForEachPlayer, DeckChoiceLabels } from '../../../core/utils/PlayerChoices';

export default class Watchful extends UpgradeCard {
    protected override getImplementationId () {
        return {
            id: '6533680901',
            internalName: 'watchful'
        };
    }

    public override setupCardAbilities (registrar: IUpgradeAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addGainOnAttackAbilityTargetingAttached({
            title: 'Look at the top card of a deck. You may put it on the bottom of that deck.',
            targetResolver: {
                activePromptTitle: 'Choose a deck and look at the top card',
                mode: TargetMode.Select,
                // every deck is offered, even an empty one (which then shows nothing)
                showUnresolvable: true,
                choices: (context) => choicesForEachPlayer(context, DeckChoiceLabels, (player) => AbilityHelper.immediateEffects.lookMoveDeckCardsTopOrBottom({ amount: 1, target: player }))
            }
        });
    }
}