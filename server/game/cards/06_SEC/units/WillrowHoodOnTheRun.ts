import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { ZoneName } from '../../../core/Constants';
import { DefeatSourceType } from '../../../IDamageOrDefeatSource';

export default class WillrowHoodOnTheRun extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '1904193703',
            internalName: 'willrow-hood#on-the-run',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar) {
        registrar.addReplacementEffectAbility({
            title: 'Upgrade cannot be defeated or returned to hand by enemy card abilities',
            when: {
                onCardDefeated: (event, context) =>
                    context.source.upgrades.filter((upgrade) => context.player.isFriendlyCard(upgrade)).length === 1 &&
                    context.source.upgrades.includes(event.card) &&
                    context.player.isFriendlyCard(event.card) &&
                    event.defeatSource.type === DefeatSourceType.Ability &&
                    context.player.isOpponentOf(event.defeatSource.player),
                onCardMoved: (event, context) =>
                    context.source.upgrades.filter((upgrade) => context.player.isFriendlyCard(upgrade)).length === 1 &&
                    context.source.upgrades.includes(event.card) &&
                    context.player.isFriendlyCard(event.card) &&
                    event.destination === ZoneName.Hand &&
                    context.player.isOpponentOf(event.context.player)
            }
        });
    }
}