import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import type { Player } from '../../../core/Player';
import { selectAUnitOfEachPlayer } from '../../../core/utils/PlayerChoices';

export default class ZitonMojSowingChaos extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '4124659733',
            internalName: 'ziton-moj#sowing-chaos',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addOnAttackAbility({
            title: 'For each player, deal 1 damage to a unit that player controls',
            // Twin Suns: Ziton Moj's controller picks a unit for each player, their own first and then the others' round the
            // table (in 2v2 their teammate's too), and the damage is dealt to all of them together (CR 7.1.4a)
            immediateEffect: abilityHelper.immediateEffects.simultaneous((context) =>
                selectAUnitOfEachPlayer(context.player.playersInTurnOrder, {
                    AbilityHelper: abilityHelper,
                    activePromptTitle: (player) => this.titleFor(player, context),
                    effect: () => abilityHelper.immediateEffects.damage({ amount: 1 })
                })
            )
        });
    }

    private titleFor(player: Player, context: AbilityContext): string {
        if (player === context.player) {
            return 'Deal 1 damage to a friendly unit';
        }
        return context.player.playersInTurnOrder.length > 2
            ? `Deal 1 damage to a unit ${player.name} controls`
            : 'Deal 1 damage to an enemy unit';
    }
}
