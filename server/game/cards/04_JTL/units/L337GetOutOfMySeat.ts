import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { TriggeredAbilityContext } from '../../../core/ability/TriggeredAbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { Card } from '../../../core/card/Card';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { AbilityType, AttachmentRestriction, EventName, RelativePlayer, Trait } from '../../../core/Constants';
import { Contract } from '../../../core/utils/Contract';
import { TextHelper } from '../../../core/utils/TextHelper';

export default class L337GetOutOfMySeat extends NonLeaderUnitCard {
    protected override getImplementationId () {
        return {
            id: '6032641503',
            internalName: 'l337#get-out-of-my-seat',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addConstantAbility({
            title: `If this unit would be defeated, you may instead attach her as an upgrade to a friendly ${TextHelper.Trait.Vehicle} unit without a ${TextHelper.Trait.Pilot} on it.`,
            ongoingEffect: AbilityHelper.ongoingEffects.gainAbility({
                title: `Attach to a friendly ${TextHelper.Trait.Vehicle} unit without a pilot on it`,
                type: AbilityType.ReplacementEffect,
                when: {
                    onCardDefeated: (event, context) => event.card === context.source,
                },
                optional: true,
                replaceWith: {
                    replacementImmediateEffect: AbilityHelper.immediateEffects.selectCard({
                        controller: RelativePlayer.Self,
                        cardCondition: (card, context) =>
                            card.isUnit() &&
                            card.hasSomeTrait(Trait.Vehicle) &&
                            !card.upgrades.some((upgrade) => upgrade.hasSomeTrait(Trait.Pilot)) &&
                            !this.isDefeatedAtTheSameTime(card, context),
                        immediateEffect: AbilityHelper.immediateEffects.attachUpgrade<TriggeredAbilityContext<this>>((context) => ({
                            target: context.target,
                            upgrade: context.source,
                            attachmentRestriction: AttachmentRestriction.FriendlyVehicleWithoutPilot
                        }))
                    }),
                },
                effect: '{1}\'s ability attaches it to a vehicle unit instead of being defeated',
                effectArgs: (context) => [context.source],
            })
        });
    }

    /** A Vehicle that would be defeated together with her (e.g. by Superlaser Blast) won't be there to hold her */
    private isDefeatedAtTheSameTime(vehicle: Card, context: AbilityContext): boolean {
        Contract.assertTrue(context.isTriggered());

        return context.event.window.events.some((event) => event.name === EventName.OnCardDefeated && event.card === vehicle && event.canResolve);
    }
}
