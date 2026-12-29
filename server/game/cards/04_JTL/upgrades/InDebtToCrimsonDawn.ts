import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IUpgradeAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { UpgradeCard } from '../../../core/card/UpgradeCard';
import { NamedAction, TargetMode } from '../../../core/Constants';
import { TextHelper } from '../../../core/utils/TextHelper';

export default class InDebtToCrimsonDawn extends UpgradeCard {
    protected override getImplementationId () {
        return {
            id: '7962923506',
            internalName: 'in-debt-to-crimson-dawn',
        };
    }

    public override setupCardAbilities(registrar: IUpgradeAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addTriggeredAbility({
            title: `Exhaust attached unit unless its controller pays ${TextHelper.resource(2)}`,
            contextTitle: (context) => `Exhaust ${context.source.attachedUnit?.title ?? 'attached unit'} unless its controller pays ${TextHelper.resource(2)}`,
            when: {
                onCardReadied: (event, context) => context.source.attachedUnit === event.card
            },
            targetResolver: {
                mode: TargetMode.SelectUnless,
                condition: (context) => context.source.attachedUnit != null,
                choosingPlayer: (context) => context.source.parentCard.controller,
                activePromptTitle: (context) => `[Exhaust] ${context.source.parentCard.title} or [Pay] ${TextHelper.resource(2)}`,
                unlessEffect: {
                    effect: (context) => AbilityHelper.immediateEffects.payResources({
                        target: context.source.parentCard.controller,
                        amount: 2
                    }),
                    promptButtonText: NamedAction.Pay
                },
                defaultEffect: {
                    effect: (context) => AbilityHelper.immediateEffects.exhaust({
                        target: context.source.parentCard
                    }),
                    promptButtonText: NamedAction.Exhaust
                },
                highlightCards: (context) => context.source.parentCard
            }
        });
    }
}
