import type { IAbilityHelper } from '../../../AbilityHelper';
import type {
    ILeaderUnitAbilityRegistrar,
    ILeaderUnitLeaderSideAbilityRegistrar
} from '../../../core/card/AbilityRegistrationInterfaces';
import { LeaderUnitCard } from '../../../core/card/LeaderUnitCard';
import { TargetMode } from '../../../core/Constants';
import type { Player } from '../../../core/Player';
import { Helpers } from '../../../core/utils/Helpers';

export default class CountDookuOfferingAid extends LeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '7416439679',
            internalName: 'count-dooku#offering-aid',
        };
    }

    protected override setupLeaderSideAbilities(registrar: ILeaderUnitLeaderSideAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addActionAbility({
            title: 'Choose 2 players. They each heal 1 damage from their base and create a Battle Droid token',
            // with two players there is nothing to choose: both do
            contextTitle: (context) => (context.game.getRemainingPlayers().length === 2
                ? 'Both players heal 1 damage from their base and create a Battle Droid token'
                : 'Choose 2 players. They each heal 1 damage from their base and create a Battle Droid token'),
            cost: [abilityHelper.costs.exhaustSelf()],
            targetResolver: {
                activePromptTitle: 'Choose 2 players. They each heal 1 damage from their base and create a Battle Droid token',
                mode: TargetMode.MultiplePlayers,
                numPlayers: 2,
                immediateEffect: abilityHelper.immediateEffects.simultaneous([
                    abilityHelper.immediateEffects.heal((context) => ({
                        amount: 1,
                        // the chosen players' bases (a single player while the engine checks each player on their own)
                        target: Helpers.asArray<Player>(context.target).map((player) => player.base)
                    })),
                    abilityHelper.immediateEffects.createBattleDroid({ amount: 1 }),
                ])
            }
        });
    }

    protected override setupLeaderUnitSideAbilities(registrar: ILeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addOnAttackAbility({
            title: 'Create 2 Battle Droid tokens',
            immediateEffect: abilityHelper.immediateEffects.createBattleDroid({ amount: 2 })
        });
    }
}
