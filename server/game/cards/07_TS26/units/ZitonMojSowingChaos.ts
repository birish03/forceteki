import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { RelativePlayer, WildcardCardType } from '../../../core/Constants';
import type { Player } from '../../../core/Player';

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
            // Twin Suns: Ziton Moj's controller picks a unit for each player, their own first and then each opponent's in
            // player order, and the damage is dealt to all of them together (CR 7.1.4a)
            immediateEffect: abilityHelper.immediateEffects.simultaneous((context) =>
                [context.player, ...context.player.opponentsInPlayerOrder].map((player) => this.damageAUnitControlledBy(player, abilityHelper))
            )
        });
    }

    private damageAUnitControlledBy<TContext extends AbilityContext>(player: Player, abilityHelper: IAbilityHelper) {
        // made once, outside the props factory: the selection points this system at the chosen unit, and a copy made
        // on each call to the factory would not be the one that was pointed at it
        const damage = abilityHelper.immediateEffects.damage<TContext>({ amount: 1 });

        return abilityHelper.immediateEffects.selectCard<TContext>((context) => {
            const isController = player === context.player;
            let activePromptTitle = 'Deal 1 damage to a friendly unit';
            if (!isController) {
                activePromptTitle = context.player.opponents.length > 1
                    ? `Deal 1 damage to a unit ${player.name} controls`
                    : 'Deal 1 damage to an enemy unit';
            }

            return {
                activePromptTitle,
                cardTypeFilter: WildcardCardType.Unit,
                controller: isController ? RelativePlayer.Self : RelativePlayer.Opponent,
                cardCondition: (card) => card.controller === player,
                immediateEffect: damage,
            };
        });
    }
}
