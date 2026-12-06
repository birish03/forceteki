import type { IAbilityHelper } from '../../../AbilityHelper';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import type { IUnitCard } from '../../../core/card/propertyMixins/UnitProperties';
import { AbilityRestriction, WildcardCardType, ZoneName } from '../../../core/Constants';

export default class TatooineRepulsorTrain extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '9629363501',
            internalName: 'tatooine-repulsor-train',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.addConstantAbility({
            title: 'This unit can\'t be attacked while you control 2 or more exhausted units',
            condition: (context) => this.countExhausted(context.player.getArenaUnits()) >= 2,
            ongoingEffect: abilityHelper.ongoingEffects.cardCannot(AbilityRestriction.BeAttacked)
        });

        registrar.addOnAttackAbility({
            title: 'Deal 2 damage to a ground unit for each friendly exhausted unit',
            targetResolver: {
                activePromptTitle: (context) => `Choose a ground unit to deal ${this.getAttackDamage(context)} damage to`,
                cardTypeFilter: WildcardCardType.Unit,
                zoneFilter: ZoneName.GroundArena,
                immediateEffect: abilityHelper.immediateEffects.damage((context) => ({ amount: this.getAttackDamage(context) })),
            }
        });
    }

    private countExhausted(units: IUnitCard[]): number {
        return units.filter((unit) => unit.exhausted).length;
    }

    private getAttackDamage(context): number {
        return 2 * this.countExhausted(context.player.getFriendlyArenaUnits());
    }
}
