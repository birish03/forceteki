import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { WildcardCardType } from '../../../core/Constants';

export default class BladeSquadronBWing extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '1965647391',
            internalName: 'blade-squadron-bwing',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'Give a Shield token to a unit',
            immediateEffect: AbilityHelper.immediateEffects.conditional({
                condition: (context) => this.anotherPlayerHasAtLeastThreeExhausted(context),
                onTrue: AbilityHelper.immediateEffects.selectCard({
                    cardTypeFilter: WildcardCardType.Unit,
                    immediateEffect: AbilityHelper.immediateEffects.giveShield()
                }),
            })
        });
    }

    private anotherPlayerHasAtLeastThreeExhausted(context: AbilityContext) {
        // any one other player (in 2v2 the teammate counts too), not summed across players
        return context.player.playersInTurnOrder.some((player) =>
            player !== context.player && player.getArenaUnits().filter((card) => card.isUnit() && card.exhausted).length >= 3
        );
    }
}
