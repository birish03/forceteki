import type { IAbilityHelper } from '../../../AbilityHelper';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { RelativePlayer, ZoneName } from '../../../core/Constants';
import { EventCard } from '../../../core/card/EventCard';
import { Trait, WildcardCardType } from '../../../core/Constants';
import { TextHelper } from '../../../core/utils/TextHelper';

export default class KouhunAssassination extends EventCard {
    protected override getImplementationId() {
        return {
            id: '6353405903',
            internalName: 'kouhun-assassination',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, abilityHelper: IAbilityHelper): void {
        registrar.setEventAbility({
            title: `Your opponent may discard a card from their hand. If they do, give a non-${TextHelper.Trait.Vehicle} unit -8/-8 for this phase`,
            chooseOpponent: true,
            // before the player chooses among several opponents, the opponent isn't known yet
            contextTitle: (context) => `${context.chosenOpponent?.name ?? (context.player.opponents.length === 1 ? context.getOpponent().name : 'An opponent')} may discard a card from hand. If they do, ${context.player.name} gives a non-${TextHelper.Trait.Vehicle} unit -8/-8 for this phase`,
            targetResolver: {
                activePromptTitle: 'Choose a card to discard from your hand',
                zoneFilter: ZoneName.Hand,
                controller: RelativePlayer.Opponent,
                choosingPlayer: RelativePlayer.Opponent,
                // "a card from their hand": only the chosen opponent's own hand, not another opponent's (Twin Suns). Before
                // an opponent is chosen (checking whether the event can do anything), any opponent's card counts.
                cardCondition: (card, context) => context.chosenOpponent == null || card.controller === context.chosenOpponent,
                canChooseNoCards: true,
                immediateEffect: abilityHelper.immediateEffects.discardSpecificCard()
            },
            ifYouDo: {
                title: `Give a non-${TextHelper.Trait.Vehicle} unit -8/-8 for this phase`,
                targetResolver: {
                    cardTypeFilter: WildcardCardType.Unit,
                    cardCondition: (card) => !card.hasSomeTrait(Trait.Vehicle),
                    immediateEffect: abilityHelper.immediateEffects.forThisPhaseCardEffect({
                        effect: abilityHelper.ongoingEffects.modifyStats({ power: -8, hp: -8 })
                    })
                }
            }
        });
    }
}