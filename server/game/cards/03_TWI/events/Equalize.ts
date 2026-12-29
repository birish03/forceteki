import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';
import { WildcardCardType } from '../../../core/Constants';
import type { IAbilityHelper } from '../../../AbilityHelper';

export default class Equalize extends EventCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '5013214638',
            internalName: 'equalize',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.setEventAbility({
            title: 'Give a unit –2/–2 for this phase. Then, if you control fewer units than that unit\'s controller, give another unit –2/–2 for this phase.',
            targetResolver: {
                cardTypeFilter: WildcardCardType.Unit,
                immediateEffect: AbilityHelper.immediateEffects.forThisPhaseCardEffect({
                    effect: AbilityHelper.ongoingEffects.modifyStats({ power: -2, hp: -2 })
                })
            },
            then: (thenContext) => ({
                title: 'Give another unit –2/–2 for this phase',
                // compared with that unit's controller (with several opponents, not a choice), also if the first -2/-2 defeated it
                thenCondition: (context) => thenContext.target != null && context.player.getArenaUnits().length < cardStates.getLastKnownProperties(thenContext.target).controller.getArenaUnits().length,
                targetResolver: {
                    cardTypeFilter: WildcardCardType.Unit,
                    cardCondition: (card) => thenContext.target !== card,
                    immediateEffect: AbilityHelper.immediateEffects.forThisPhaseCardEffect({
                        effect: AbilityHelper.ongoingEffects.modifyStats({ power: -2, hp: -2 })
                    })
                }
            })
        });
    }
}
