import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { EventCard } from '../../../core/card/EventCard';
import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import { TargetMode, WildcardCardType } from '../../../core/Constants';
import type { Player } from '../../../core/Player';

export default class MysteriousDisappearance extends EventCard {
    protected override getImplementationId() {
        return {
            id: '0692921257',
            internalName: 'mysterious-disappearance',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, abilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'A player chooses a non-leader unit they control. You may defeat that unit. If you do, that player creates a Beast token',
            targetResolvers: {
                player: {
                    mode: TargetMode.Player,
                },
                unit: {
                    dependsOn: 'player',
                    // The chosen player picks from their own units, regardless of who played this.
                    choosingPlayer: (context) => context.targets.player,
                    controller: (context) => context.targets.player,
                    cardTypeFilter: WildcardCardType.NonLeaderUnit,
                    // Worded from the chooser's point of view, since it may be another player reading it.
                    activePromptTitle: (context) => `Choose a non-leader unit. ${this.whoMayDefeatIt(context)} may defeat it.`,
                }
            },
            then: (thenContext) => ({
                title: `Defeat ${thenContext.targets.unit?.title}`,
                // Nothing to defeat if the chosen player had no non-leader units.
                thenCondition: () => !!thenContext.targets.unit,
                optional: true,
                immediateEffect: abilityHelper.immediateEffects.defeat({ target: thenContext.targets.unit }),
                ifYouDo: {
                    title: 'That player creates a Beast token',
                    immediateEffect: abilityHelper.immediateEffects.createBeast({ target: thenContext.targets.player })
                }
            })
        });
    }

    /** The player of this event, as the player who chooses the unit knows them */
    private whoMayDefeatIt(context: AbilityContext): string {
        const chooser: Player = context.targets.player;
        if (chooser === context.player) {
            return 'You';
        }
        return chooser.isTeammateOf(context.player) ? 'Your teammate' : 'Your opponent';
    }
}
