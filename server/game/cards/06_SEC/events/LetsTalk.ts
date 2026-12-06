import type { IAbilityHelper } from '../../../AbilityHelper';
import { Contract } from '../../../core/utils/Contract';
import { EnumHelpers } from '../../../core/utils/EnumHelpers';
import { ZoneName } from '../../../core/Constants';
import type { Card } from '../../../core/card/Card';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { StateWatcherRegistrar } from '../../../core/stateWatcher/StateWatcherRegistrar';
import { EventCard } from '../../../core/card/EventCard';
import { EventName, RelativePlayer, TargetMode, WildcardCardType, WildcardZoneName } from '../../../core/Constants';
import type { CardsLeftPlayThisPhaseWatcher } from '../../../stateWatchers/CardsLeftPlayThisPhaseWatcher';
import { TextHelper } from '../../../core/utils/TextHelper';

export default class LetsTalk extends EventCard {
    private cardsLeftPlayThisPhaseWatcher: CardsLeftPlayThisPhaseWatcher;

    protected override getImplementationId() {
        return {
            id: '8619707446',
            internalName: 'lets-talk',
        };
    }

    protected override setupStateWatchers(registrar: StateWatcherRegistrar, AbilityHelper: IAbilityHelper): void {
        this.cardsLeftPlayThisPhaseWatcher = AbilityHelper.stateWatchers.cardsLeftPlayThisPhase();
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.addDecreaseCostAbility({
            title: `If a friendly unit left play this phase, this event costs ${TextHelper.resource(3)} less to play`,
            amount: 3,
            condition: (context) => this.cardsLeftPlayThisPhaseWatcher.someFriendlyUnitLeftPlay(context.player)
        });

        registrar.setEventAbility({
            title: 'Each friendly unit captures an enemy non-leader unit in the same arena',
            targetResolver: {
                activePromptTitle: 'Choose the order for each friendly unit to capture an enemy non-leader unit in the same arena',
                mode: TargetMode.ExactlyVariable,
                cardTypeFilter: WildcardCardType.Unit,
                zoneFilter: WildcardZoneName.AnyArena,
                controller: RelativePlayer.Self,
                numCardsFunc: (context) => this.countValidCaptureTargets(context),
                multiSelectCardCondition: (card, selectedCards, context) => this.countOpponentNonLeaderUnitsInPlay(context, card.zoneName) > this.countSelectedCardsInZone(selectedCards, card.zoneName),
            },
            then: (chosenUnitsContext) => ({
                title: 'Each friendly unit captures an enemy non-leader unit in the same arena',
                immediateEffect: AbilityHelper.immediateEffects.simultaneous(
                    chosenUnitsContext.target?.map((target) =>
                        AbilityHelper.immediateEffects.selectCard({
                            activePromptTitle: `Choose a unit to capture with ${target.title}`,
                            player: RelativePlayer.Self,
                            cardTypeFilter: WildcardCardType.NonLeaderUnit,
                            zoneFilter: target.zoneName,
                            controller: RelativePlayer.Opponent,
                            cardCondition: (card, context) => !this.capturedCardsFromContext(context).has(card),
                            immediateEffect: AbilityHelper.immediateEffects.capture({ captor: target })
                        })
                    )
                )
            })
        });
    }

    private countValidCaptureTargets(context: AbilityContext): number {
        const minSpaceUnits = Math.min(
            context.player.getFriendlyArenaUnits({ arena: ZoneName.SpaceArena }).length,
            this.countOpponentNonLeaderUnitsInPlay(context, ZoneName.SpaceArena)
        );
        const minGroundUnits = Math.min(
            context.player.getFriendlyArenaUnits({ arena: ZoneName.GroundArena }).length,
            this.countOpponentNonLeaderUnitsInPlay(context, ZoneName.GroundArena)
        );
        return minSpaceUnits + minGroundUnits;
    }

    private countOpponentNonLeaderUnitsInPlay(context: AbilityContext, zoneName: ZoneName | WildcardZoneName.AnyArena): number {
        Contract.assertTrue(EnumHelpers.isArena(zoneName), `Zone ${zoneName} must be an arena`);
        // enemy units of every opponent
        return context.player.opponents.reduce((total, opponent) => total + opponent.getArenaUnits({
            arena: zoneName,
            condition: (card) => card.isNonLeaderUnit()
        }).length, 0);
    }

    private countSelectedCardsInZone(selectedCards: Card[], zoneName: ZoneName): number {
        return selectedCards.filter((selectedCard) => selectedCard.zoneName === zoneName).length;
    }

    private capturedCardsFromContext(context: AbilityContext): Set<Card> {
        return new Set(context.events.filter((event) => event.name === EventName.OnCardCaptured).map((event) => event.card));
    }
}
