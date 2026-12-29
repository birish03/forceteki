import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';
import { DamageSystem } from '../../../gameSystems/DamageSystem';

export default class SupremeLeaderSnokeDarknessRising extends NonLeaderUnitCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '3491132056',
            internalName: 'supreme-leader-snoke#darkness-rising',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.addWhenPlayedAbility({
            title: 'Deal 4 damage to each other unit. Draw a card for each friendly unit defeated this way',
            immediateEffect: AbilityHelper.immediateEffects.damage((context) => ({
                amount: 4,
                target: context.game.getArenaUnits({ otherThan: context.source })
            })),
            then: (thenContext) => {
                const friendlyUnitsDefeated = this.countFriendlyUnitsDefeated(thenContext, cardStates);

                return {
                    title: 'Draw a card for each friendly unit defeated this way',
                    thenCondition: () => friendlyUnitsDefeated > 0,
                    immediateEffect: AbilityHelper.immediateEffects.draw({ amount: friendlyUnitsDefeated })
                };
            }
        });
    }

    /** A unit is friendly by who controlled it when it was defeated, not by who owns it */
    private countFriendlyUnitsDefeated(context: AbilityContext, cardStates: ICardStateGetter): number {
        return context.resolvedEvents
            .filter((event) => DamageSystem.defeatedUnit(event) && context.player.isFriendlyTo(cardStates.getLastKnownProperties(event.card).controller))
            .length;
    }
}
