import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { Card } from '../../../core/card/Card';
import { EventCard } from '../../../core/card/EventCard';
import { RelativePlayer, Trait, WildcardCardType, WildcardZoneName } from '../../../core/Constants';
import { Helpers } from '../../../core/utils/Helpers';
import { TextHelper } from '../../../core/utils/TextHelper';
import type { IEventAbilityProps, IThenAbilityPropsWithSystems } from '../../../Interfaces';

export default class FireAcrossTheGalaxy extends EventCard {
    protected override getImplementationId () {
        return {
            id: '3669825370',
            internalName: 'fire-across-the-galaxy',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: `Use any number of "When Played" abilities on friendly ${TextHelper.Trait.Spectre} units`,
            ...this.useNextAbility(AbilityHelper)
        });
    }

    /** The abilities are used one at a time, so the player sees what each one does before choosing the next */
    private useNextAbility(AbilityHelper: IAbilityHelper, usedUnits: Card[] = []): Omit<IEventAbilityProps, 'title'> {
        const selectName = `unit-${usedUnits.length + 1}`;

        return {
            immediateEffect: AbilityHelper.immediateEffects.selectCard({
                activePromptTitle: `Choose a ${TextHelper.Trait.Spectre} unit with a "When Played" ability to use`,
                name: selectName,
                optional: true,
                controller: RelativePlayer.Self,
                cardTypeFilter: WildcardCardType.Unit,
                zoneFilter: WildcardZoneName.AnyArena,
                cardCondition: (card) =>
                    !usedUnits.includes(card) &&
                    card.hasSomeTrait(Trait.Spectre) &&
                    card.canRegisterTriggeredAbilities() &&
                    card.getTriggeredAbilities().some((ability) => ability.isWhenPlayed),
                immediateEffect: AbilityHelper.immediateEffects.useWhenPlayedAbility()
            }),
            then: (thenContext) => this.useAnotherAbility(AbilityHelper, usedUnits, Helpers.asArray(thenContext.targets[selectName] ?? []))
        };
    }

    private useAnotherAbility(AbilityHelper: IAbilityHelper, usedUnits: Card[], chosenUnits: Card[]): IThenAbilityPropsWithSystems<AbilityContext> {
        const title = `Use another "When Played" ability on a friendly ${TextHelper.Trait.Spectre} unit`;

        return chosenUnits.length > 0
            ? { title, ...this.useNextAbility(AbilityHelper, [...usedUnits, ...chosenUnits]) }
            : { title, immediateEffect: AbilityHelper.immediateEffects.noAction() };
    }
}
