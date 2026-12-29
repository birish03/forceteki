import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import type { Player } from '../../../core/Player';
import { selectAUnitOfEachPlayer } from '../../../core/utils/PlayerChoices';

export default class ZiroTheHuttColorfulSchemer extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '4489623180',
            internalName: 'ziro-the-hutt#colorful-schemer'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addWhenPlayedAbility({
            title: 'For each opponent, you may exhaust a unit that player controls',
            immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) =>
                selectAUnitOfEachPlayer(context.player.opponentsInPlayerOrder, {
                    AbilityHelper,
                    activePromptTitle: (opponent) => this.titleFor('unit', opponent, context),
                    optional: true,
                    effect: () => AbilityHelper.immediateEffects.exhaust()
                })
            )
        });

        registrar.addOnAttackAbility({
            title: 'For each opponent, you may exhaust a resource that player controls',
            immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) =>
                context.player.opponentsInPlayerOrder.map((opponent) =>
                    AbilityHelper.immediateEffects.optional({
                        title: this.titleFor('resource', opponent, context),
                        innerSystem: AbilityHelper.immediateEffects.exhaustResources({ target: opponent, amount: 1 })
                    })
                )
            )
        });
    }

    private titleFor(exhausting: string, opponent: Player, context: AbilityContext): string {
        return context.player.opponents.length > 1
            ? `Exhaust a ${exhausting} ${opponent.name} controls`
            : `Exhaust an enemy ${exhausting}`;
    }
}
