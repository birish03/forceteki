import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NamedAction, PlayType, RelativePlayer, TargetMode, WildcardCardType, ZoneName } from '../../../core/Constants';
import { CostAdjustType } from '../../../core/cost/CostAdjuster';

export default class APrecariousPredicament extends EventCard {
    protected override getImplementationId() {
        return {
            id: '5562351003',
            internalName: 'a-precarious-predicament',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Return an enemy non-leader unit to its owner\'s hand unless its controller says, “It could be worse”. If they do, you may play a card named It\'s Worse from your hand or resources for free',
            targetResolvers: {
                targetUnit: {
                    controller: RelativePlayer.Opponent,
                    cardTypeFilter: WildcardCardType.NonLeaderUnit
                },
                opponentsChoice: {
                    mode: TargetMode.Select,
                    dependsOn: 'targetUnit',
                    choosingPlayer: (context) => context.targets.targetUnit.controller,
                    showUnresolvable: true,
                    activePromptTitle: (context) => this.buildChoiceTitle(context),
                    choices: (context) => ({
                        [NamedAction.Return]: AbilityHelper.immediateEffects.returnToHand({
                            target: context.targets.targetUnit,
                        }),
                        [NamedAction.Play]: AbilityHelper.immediateEffects.selectCard({
                            controller: RelativePlayer.Self,
                            zoneFilter: [ZoneName.Hand, ZoneName.Resource],
                            cardCondition: (card) => card.title === 'It\'s Worse',
                            immediateEffect: AbilityHelper.immediateEffects.playCard((context) => ({
                                adjustCost: { costAdjustType: CostAdjustType.Free },
                                playAsType: WildcardCardType.Any,
                                playType: context.target?.zoneName === ZoneName.Resource ? PlayType.PlayFromOutOfPlay : PlayType.PlayFromHand,
                            })),
                        })
                    }),
                    highlightCards: (context) => context.targets.targetUnit,
                }
            }
        });
    }

    /** For the player who controls the unit. With more than two players, "opponent" wouldn't say which one */
    private buildChoiceTitle(context: AbilityContext): string {
        const { targetUnit } = context.targets;
        const nameOpponents = context.game.getPlayers().length > 2;
        const opponentsHand = nameOpponents ? `${targetUnit.owner.name}'s` : 'opponent\'s';
        const eventPlayer = nameOpponents ? context.player.name : 'Opponent';

        return `[Return] ${targetUnit.title} to ${targetUnit.owner === targetUnit.controller ? 'your' : opponentsHand} hand or ${eventPlayer} can [Play] It's Worse from their hand or resources for free`;
    }
}
