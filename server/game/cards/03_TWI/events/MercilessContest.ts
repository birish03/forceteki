import type { IAbilityHelper } from '../../../AbilityHelper';
import { EventCard } from '../../../core/card/EventCard';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { Player } from '../../../core/Player';
import { WildcardCardType, WildcardRelativePlayer, WildcardZoneName } from '../../../core/Constants';

export default class MercilessContest extends EventCard {
    protected override getImplementationId() {
        return {
            id: '4412828936',
            internalName: 'merciless-contest',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        registrar.setEventAbility({
            title: 'Each player chooses a non-leader unit they control. Defeat those units.',
            // "Each player": every player still in the game, teammates included, chooses one of their own units. They
            // choose one after another round the table, starting with the player after this card's player, who
            // chooses last (as the opponent chose first in 1v1), and the chosen units are defeated together.
            immediateEffect: AbilityHelper.immediateEffects.simultaneous((context) => {
                const [cardPlayer, ...others] = context.player.playersInTurnOrder;
                return [...others, cardPlayer].map((player) => this.playerDefeatsAUnitTheyControl(player, AbilityHelper));
            })
        });
    }

    /** `player` chooses a non-leader unit they control, to be defeated */
    private playerDefeatsAUnitTheyControl<TContext extends AbilityContext>(player: Player, AbilityHelper: IAbilityHelper) {
        // made once, outside the props factory: the selection points this system at the chosen unit, and a copy made
        // on each call to the factory would not be the one that was pointed at it
        const defeat = AbilityHelper.immediateEffects.defeat<TContext>();

        return AbilityHelper.immediateEffects.selectCard<TContext>({
            activePromptTitle: 'Choose a non-leader unit you control to defeat',
            choosingPlayer: player,
            cardTypeFilter: WildcardCardType.NonLeaderUnit,
            zoneFilter: WildcardZoneName.AnyArena,
            controller: WildcardRelativePlayer.Any,
            cardCondition: (card) => card.controller === player,
            immediateEffect: defeat
        });
    }
}
