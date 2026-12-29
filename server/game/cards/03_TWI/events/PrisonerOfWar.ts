import type { IAbilityHelper } from '../../../AbilityHelper';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';
import { RelativePlayer, Trait, WildcardCardType, WildcardZoneName } from '../../../core/Constants';
import { TextHelper } from '../../../core/utils/TextHelper';

export default class PrisonerOfWar extends EventCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '3799780905',
            internalName: 'prisoner-of-war',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.setEventAbility({
            title: `A friendly unit captures an enemy non-leader, non-${TextHelper.Trait.Vehicle} unit. If the enemy unit costs less than the friendly unit, create 2 Battle Droid tokens.`,
            targetResolvers: {
                friendlyUnit: {
                    controller: RelativePlayer.Self,
                    cardTypeFilter: WildcardCardType.Unit,
                    zoneFilter: WildcardZoneName.AnyArena
                },
                captureUnit: {
                    dependsOn: 'friendlyUnit',
                    controller: RelativePlayer.Opponent,
                    zoneFilter: WildcardZoneName.AnyArena,
                    cardCondition: (card, context) => card.isNonLeaderUnit() && !card.hasSomeTrait(Trait.Vehicle),
                    immediateEffect: AbilityHelper.immediateEffects.sequential([
                        AbilityHelper.immediateEffects.capture((context) => ({
                            captor: context.targets.friendlyUnit
                        })),
                        AbilityHelper.immediateEffects.conditional({
                            // the captured unit's cost as it was in play: a captured Clone is an ordinary Clone again
                            condition: (context) => cardStates.getLastKnownProperties(context.targets.captureUnit).asUnit().cost < context.targets.friendlyUnit.cost,
                            onTrue: AbilityHelper.immediateEffects.createBattleDroid((context) => ({
                                target: context.player,
                                amount: 2
                            })),
                        })
                    ])
                }
            }
        });
    }
}
