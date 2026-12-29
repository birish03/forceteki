import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IUpgradeAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { UpgradeCard } from '../../../core/card/UpgradeCard';
import { Aspect } from '../../../core/Constants';
import { TextHelper } from '../../../core/utils/TextHelper';

export default class Condemn extends UpgradeCard {
    protected override getImplementationId() {
        return {
            id: '3056375127',
            internalName: 'condemn'
        };
    }

    public override setupCardAbilities(
        registrar: IUpgradeAbilityRegistrar,
        AbilityHelper: IAbilityHelper
    ) {
        const aspects = [Aspect.Vigilance, Aspect.Villainy];

        // an attack on units of two different opponents has two defending players, who may each disclose, in the order that
        // the attacking player chooses (rulings R60 and R64)
        for (const [defenderIndex, discloser] of ['The defending player', 'The other defending player'].entries()) {
            const buildTitle = (name: string) => `${name} discloses ${TextHelper.aspectList(aspects)} to give this unit -6/-0 for this attack`;

            registrar.addGainOnAttackAbilityTargetingAttached({
                title: buildTitle(discloser),
                contextTitle: (context) => {
                    const defendingPlayers = context.event.attack.getDefendingPlayers();
                    return buildTitle(defendingPlayers.length > 1 ? defendingPlayers[defenderIndex].name : discloser);
                },
                gainCondition: (context) => context.source.parentUnit?.isAttacking() &&
                  context.source.parentUnit.attackAsAttacker.getDefendingPlayers().length > defenderIndex,
                immediateEffect: AbilityHelper.immediateEffects.disclose((context) => ({
                    activePromptTitle: `Disclose ${TextHelper.aspectList(aspects)} to give ${context.source.title} -6/-0 for this attack`,
                    aspects: aspects,
                    target: context.event.attack.getDefendingPlayers()[defenderIndex]
                })),
                ifYouDo: {
                    title: 'This unit gets -6/-0 for this attack',
                    immediateEffect: AbilityHelper.immediateEffects.forThisAttackCardEffect({
                        effect: AbilityHelper.ongoingEffects.modifyStats({ power: -6, hp: 0 })
                    })
                }
            });
        }

        registrar.addConstantAbilityTargetingAttached({
            title: 'While this unit is attacking, it loses all other abilities',
            condition: (context) => context.source.parentUnit.isAttacking(),
            ongoingEffect: AbilityHelper.ongoingEffects.loseAllAbilitiesExceptFromSource()
        });
    }
}