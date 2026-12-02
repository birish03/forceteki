import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { EventCard } from '../../../core/card/EventCard';
import { RelativePlayer, WildcardCardType } from '../../../core/Constants';

export default class BackedByBlackSun extends EventCard {
    protected override getImplementationId() {
        return {
            id: '5951272870',
            internalName: 'backed-by-black-sun',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, abilityHelper: IAbilityHelper): void {
        registrar.setEventAbility({
            title: 'Deal 1 damage to an enemy unit',
            targetResolver: {
                cardTypeFilter: WildcardCardType.Unit,
                controller: RelativePlayer.Opponent,
                immediateEffect: abilityHelper.immediateEffects.damage({
                    amount: 1
                })
            },
            then: {
                title: 'Deal damage to a unit equal to the number of damaged enemy units',
                optional: true,
                contextTitle: (context) => `Deal ${this.damagedEnemyUnitCount(context)} damage to a unit`,
                targetResolver: {
                    activePromptTitle: (context) => `Deal ${this.damagedEnemyUnitCount(context)} damage to a unit`,
                    cardTypeFilter: WildcardCardType.Unit,
                    immediateEffect: abilityHelper.immediateEffects.damage((context) => ({
                        amount: this.damagedEnemyUnitCount(context),
                    }))
                }
            }
        });
    }

    /** Damaged enemy units: those of every opponent */
    private damagedEnemyUnitCount(context: AbilityContext): number {
        return context.player.getEnemyArenaUnits({ condition: (unit) => unit.canBeDamaged() && unit.damage > 0 }).length;
    }
}
