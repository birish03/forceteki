import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import type { Arena } from '../../../core/Constants';
import { AbilityType, RelativePlayer, WildcardCardType } from '../../../core/Constants';

export default class RecklessTorrent extends NonLeaderUnitCard {
    protected override getImplementationId () {
        return {
            id: '2298508689',
            internalName: 'reckless-torrent',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addCoordinateAbility({
            type: AbilityType.Triggered,
            title: 'Deal 2 damage to a friendly unit and 2 damage to an enemy unit in the same arena',
            optional: true,
            when: {
                whenPlayed: true,
            },
            targetResolvers: {
                // where there is no friendly unit, the enemy unit can still be dealt damage (official ruling, 2025-03-25)
                firstUnit: {
                    activePromptTitle: 'Choose a friendly unit to deal 2 damage to, or an enemy unit in an arena with no friendly units',
                    cardTypeFilter: WildcardCardType.Unit,
                    cardCondition: (card, context) =>
                        context.player.isFriendlyCard(card) ||
                        !context.player.hasSomeFriendlyArenaUnit({ arena: card.zoneName as Arena }),
                    immediateEffect: AbilityHelper.immediateEffects.damage({ amount: 2 }),
                },
                enemyUnit: {
                    activePromptTitle: 'Choose an enemy unit in the same arena to deal 2 damage to',
                    cardTypeFilter: WildcardCardType.Unit,
                    controller: RelativePlayer.Opponent,
                    cardCondition: (card, context) => {
                        const { firstUnit } = context.targets;
                        return !firstUnit || (context.player.isFriendlyCard(firstUnit) && card.zoneName === firstUnit.zoneName);
                    },
                    immediateEffect: AbilityHelper.immediateEffects.damage({ amount: 2 }),
                }
            },
        });
    }
}
