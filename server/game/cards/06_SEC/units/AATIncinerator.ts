import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { EventName, TargetMode, WildcardCardType, ZoneName } from '../../../core/Constants';

export default class AATIncinerator extends NonLeaderUnitCard {
    protected override getImplementationId () {
        return {
            id: '6702516903',
            internalName: 'aat-incinerator',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'Deal 1 damage to each of up to 4 other ground units. If no friendly units were damaged, deal 2 damage to your base',
            targetResolver: ({
                mode: TargetMode.UpTo,
                cardTypeFilter: WildcardCardType.Unit,
                zoneFilter: ZoneName.GroundArena,
                cardCondition: (card, context) => card !== context.source,
                canChooseNoCards: true,
                numCards: 4,
                immediateEffect: AbilityHelper.immediateEffects.damage({ amount: 1 }),
            }),
            then: (thenContext) => ({
                title: 'If no friendly units were damaged, deal 2 damage to your base',
                // only damage that was dealt counts: a unit whose Shield took the hit wasn't damaged (its damage event was
                // replaced, and carries no last known information)
                thenCondition: (context) => !thenContext.resolvedEvents.some((event) =>
                    event.name === EventName.OnDamageDealt &&
                    (event.lastKnownInformation?.controller ?? event.card.controller) === context.source.controller
                ),
                immediateEffect: AbilityHelper.immediateEffects.damage({ amount: 2, target: thenContext.player.base }),
            }),
        });
    }
}