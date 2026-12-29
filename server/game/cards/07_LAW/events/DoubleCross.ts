import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { Card } from '../../../core/card/Card';
import { EventCard } from '../../../core/card/EventCard';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';
import { exchangeControlTargetResolvers } from '../../../core/utils/ExchangeControl';

export default class DoubleCross extends EventCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '3933327047',
            internalName: 'doublecross',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, abilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.setEventAbility({
            title: 'Choose a friendly non-leader unit and an enemy non-leader unit. Exchange control of those units.',
            targetResolvers: exchangeControlTargetResolvers(abilityHelper),
            then: (thenContext) => {
                // Calculate cost difference and determine who gets the credits
                const friendlyUnit = thenContext.targets.friendlyUnit;
                const enemyUnit = thenContext.targets.enemyUnit;
                const hasTargets = friendlyUnit && enemyUnit;
                // a unit may have been defeated by changing sides (e.g. a second copy of a unique unit)
                const costOf = (unit: Card) => cardStates.getLastKnownProperties(unit).asUnit().cost;
                const costDifference = hasTargets ? Math.abs(costOf(friendlyUnit) - costOf(enemyUnit)) : 0;

                // Determine which unit is lower-cost and who took control of it.
                const lowerCostUnit = hasTargets
                    ? (costOf(friendlyUnit) < costOf(enemyUnit) ? friendlyUnit : enemyUnit)
                    : null;
                const lowerCostUnitEvent = lowerCostUnit
                    ? thenContext.events.find((event) => event.card === lowerCostUnit)
                    : null;

                // If the lower-cost unit's exchange was cancelled (e.g. by Rey), no credits are generated
                const effectiveAmount = lowerCostUnitEvent?.isResolvedOrReplacementResolved
                    ? costDifference : 0;

                const creditRecipient = lowerCostUnit?.isInPlay()
                    ? lowerCostUnit.controller
                    : lowerCostUnitEvent?.newController;

                return {
                    title: 'The player who takes control of the lower-cost unit creates Credit tokens equal to the difference between those units\' costs.',
                    thenCondition: (_) => effectiveAmount > 0 && creditRecipient,
                    immediateEffect: abilityHelper.immediateEffects.createCreditToken({
                        amount: effectiveAmount,
                        target: creditRecipient
                    })
                };
            }
        });
    }
}