import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IUpgradeAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { UpgradeCard } from '../../../core/card/UpgradeCard';
import { Trait, ZoneName } from '../../../core/Constants';
import type { ICardStateGetter } from '../../../core/lki/CardStateGetter';

export default class BladeOfTalzinAGiftOfShadows extends UpgradeCard {
    public override readonly usesLkiRegistry = true;

    protected override getImplementationId() {
        return {
            id: '8297084135',
            internalName: 'blade-of-talzin#a-gift-of-shadows',
        };
    }

    public override setupCardAbilities(registrar: IUpgradeAbilityRegistrar, abilityHelper: IAbilityHelper, cardStates: ICardStateGetter) {
        registrar.setAttachCondition((context) => !context.attachTarget.hasSomeTrait(Trait.Vehicle));

        registrar.addWhenDefeatedAbility({
            title: 'Return this upgrade from your discard pile to your hand',
            immediateEffect: abilityHelper.immediateEffects.conditional({
                condition: (context) => {
                    const upgrade = cardStates.getLastKnownProperties(context.event.cardRef).asUpgrade()
                        .asInPlay();

                    // the unit may have left play together with the upgrade, so its traits are the ones it had then
                    return cardStates.getLastKnownProperties(upgrade.parentCard).hasSomeTrait(Trait.Night) &&
                      context.player.isFriendlyTo(upgrade.parentCardController) &&
                      context.source.zoneName === ZoneName.Discard;
                },
                onTrue: abilityHelper.immediateEffects.returnToHand((context) => ({ target: context.source }))
            })
        });
    }
}