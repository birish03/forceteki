import type { IAbilityHelper } from '../../AbilityHelper';
import type { IActionTargetsResolver } from '../../TargetInterfaces';
import type { AbilityContext } from '../ability/AbilityContext';
import { RelativePlayer, WildcardCardType, WildcardZoneName } from '../Constants';

/**
 * Target resolvers for "Choose a friendly non-leader unit and an enemy non-leader unit. Exchange control of those units."
 *
 * Each unit goes to the other one's controller: with several opponents, only the enemy unit's controller gets the friendly unit,
 * and in 2v2 Twin Suns a teammate whose unit is given away gets the enemy unit (upstream ruling R22).
 */
export function exchangeControlTargetResolvers<TContext extends AbilityContext>(AbilityHelper: IAbilityHelper): IActionTargetsResolver<TContext> {
    return {
        friendlyUnit: {
            activePromptTitle: 'Choose a friendly non-leader unit',
            controller: RelativePlayer.Self,
            cardTypeFilter: WildcardCardType.NonLeaderUnit,
            zoneFilter: WildcardZoneName.AnyArena,
        },
        enemyUnit: {
            dependsOn: 'friendlyUnit',
            activePromptTitle: 'Choose an enemy non-leader unit',
            controller: RelativePlayer.Opponent,
            cardTypeFilter: WildcardCardType.NonLeaderUnit,
            zoneFilter: WildcardZoneName.AnyArena,
            immediateEffect: AbilityHelper.immediateEffects.simultaneous([
                AbilityHelper.immediateEffects.takeControlOfUnit((context) => ({
                    target: context.targets.friendlyUnit,
                    newController: context.targets.enemyUnit.controller,
                })),
                AbilityHelper.immediateEffects.takeControlOfUnit((context) => ({
                    target: context.targets.enemyUnit,
                    newController: context.targets.friendlyUnit.controller,
                })),
            ])
        }
    };
}
