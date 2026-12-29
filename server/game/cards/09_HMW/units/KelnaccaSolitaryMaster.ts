import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { RelativePlayer, TargetMode, WildcardCardType } from '../../../core/Constants';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';

export default class KelnaccaSolitaryMaster extends NonLeaderUnitCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '7621020577',
            internalName: 'kelnacca#solitary-master',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.addWhenPlayedAbility({
            title: 'Pay any number of resources. For every 3 resources paid this way, deal damage equal to this unit\'s power to an enemy unit',
            contextTitle: (context) => `Pay any number of resources. For every 3 resources paid this way, deal ${this.lastKnownPower(context, cardStates)} damage to an enemy unit`,
            targetResolver: {
                mode: TargetMode.ChooseNumber,
                min: 0,
                max: (context) => context.player.readyResourceCount,
                immediateEffect: AbilityHelper.immediateEffects.payResourcesWithoutAdjustment((context) => ({
                    amount: parseInt(context.select),
                    target: context.player
                })),
            },
            then: (thenContext) => {
                const damageInstances = Math.floor(parseInt(thenContext.select) / 3);
                const power = this.lastKnownPower(thenContext, cardStates);
                return {
                    title: `Deal ${power} damage to an enemy unit`,
                    immediateEffect: AbilityHelper.immediateEffects.simultaneous(
                        Array.from({ length: damageInstances }, (_, i) =>
                            AbilityHelper.immediateEffects.selectCard({
                                activePromptTitle: `Deal ${power} damage to an enemy unit (${i + 1}/${damageInstances})`,
                                cardTypeFilter: WildcardCardType.Unit,
                                controller: RelativePlayer.Opponent,
                                immediateEffect: AbilityHelper.immediateEffects.damage({
                                    amount: power,
                                })
                            })
                        )
                    )
                };
            }
        });
    }

    /** This unit's power, or what it was if it has left play: a second copy may be defeated for uniqueness before its ability resolves */
    private lastKnownPower(context: AbilityContext, cardStates: ICardStateGetter): number {
        return cardStates.getLastKnownProperties(context.source).asUnit()
            .asInPlay().power;
    }
}
