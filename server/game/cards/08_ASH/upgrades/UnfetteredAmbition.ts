import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IUpgradeAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { UpgradeCard } from '../../../core/card/UpgradeCard';

export default class UnfetteredAmbition extends UpgradeCard {
    protected override getImplementationId() {
        return {
            id: '3431725769',
            internalName: 'unfettered-ambition',
        };
    }

    public override setupCardAbilities(registrar: IUpgradeAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'Give Advantage tokens for each upgrade which is not Advantage',
            contextTitle: (context) => {
                const attachedUnit = context.source.attachedUnit;
                if (!attachedUnit) {
                    return 'Give Advantage tokens for each upgrade which is not Advantage';
                }

                const nonAdvantageUpgrades = attachedUnit.upgrades.filter((u) => !u.isAdvantage());
                return `Give ${nonAdvantageUpgrades.length} Advantage tokens to ${attachedUnit.title}`;
            },
            immediateEffect: AbilityHelper.immediateEffects.giveAdvantage((context) => {
                const attachedUnit = context.source.attachedUnit;
                if (!attachedUnit) {
                    return { amount: 0, target: null };
                }

                const nonAdvantageUpgrades = attachedUnit.upgrades.filter((u) => !u.isAdvantage());
                return { amount: nonAdvantageUpgrades.length, target: attachedUnit };
            })
        });
    }
}