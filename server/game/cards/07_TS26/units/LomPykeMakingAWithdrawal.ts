import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { EventName, WildcardCardType } from '../../../core/Constants';

export default class LomPykeMakingAWithdrawal extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '4392072397',
            internalName: 'lom-pyke#making-a-withdrawal',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'In player order, each opponent may heal 5 damage from their base. For each player that does, give 2 Experience tokens to a unit',
            // Twin Suns: each opponent decides for themselves, in player order (from the player with the initiative)
            immediateEffect: abilityHelper.immediateEffects.sequential((context) =>
                context.player.opponentsInPlayerOrder.map((opponent) =>
                    abilityHelper.immediateEffects.optional({
                        title: 'Heal 5 damage from your base. If you do, your opponent gives 2 Experience tokens to a unit',
                        player: opponent,
                        innerSystem: abilityHelper.immediateEffects.heal({ amount: 5, target: opponent.base })
                    })
                )
            ),
            then: (thenContext) => {
                const playersWhoHealed = this.playersWhoHealed(thenContext);
                return {
                    title: 'Give 2 Experience tokens to a unit for each player that healed their base',
                    thenCondition: () => playersWhoHealed > 0,
                    immediateEffect: abilityHelper.immediateEffects.sequential(
                        Array.from({ length: playersWhoHealed }, (_, index) =>
                            abilityHelper.immediateEffects.selectCard({
                                // numbered when there are several, so each player can tell how many are left
                                activePromptTitle: playersWhoHealed > 1
                                    ? `Give 2 Experience tokens to a unit (${index + 1} of ${playersWhoHealed})`
                                    : 'Give 2 Experience tokens to a unit',
                                cardTypeFilter: WildcardCardType.Unit,
                                immediateEffect: abilityHelper.immediateEffects.giveExperience({ amount: 2 })
                            })
                        )
                    )
                };
            }
        });
    }

    /** How many players healed their base with this ability (a heal that was prevented, e.g. by Confederate Tri-Fighter, didn't happen) */
    private playersWhoHealed(context: AbilityContext): number {
        const healedBases = context.resolvedEvents
            .filter((event) => event.name === EventName.OnDamageHealed)
            .map((event) => event.card);
        return new Set(healedBases).size;
    }
}
