import type { IAbilityHelper } from '../../../AbilityHelper';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import type { IEventAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { EventCard } from '../../../core/card/EventCard';
import type { GameSystem } from '../../../core/gameSystem/GameSystem';
import type { Player } from '../../../core/Player';

export default class RevealIntentions extends EventCard {
    protected override getImplementationId() {
        return {
            id: '0706465142',
            internalName: 'reveal-intentions',
        };
    }

    public override setupCardAbilities(registrar: IEventAbilityRegistrar, abilityHelper: IAbilityHelper): void {
        registrar.setEventAbility({
            title: 'Each player reveals their hand. In player order, each player discards a card from the hand of the player to their right. Then, each player draws a card',
            immediateEffect: abilityHelper.immediateEffects.sequential((context) => [
                ...this.playersInPlayerOrder(context).map((player, index, players) =>
                    this.discardFromHandOfPlayerToTheRight(player, players[(index + players.length - 1) % players.length], abilityHelper)
                ),
                abilityHelper.immediateEffects.draw({ target: this.playersInPlayerOrder(context) }),
            ])
        });
    }

    /** The players still in the game, starting with the player who has the initiative and going on in turn order */
    private playersInPlayerOrder(context: AbilityContext): Player[] {
        return context.game.getPlayersInInitiativeOrder().filter((player) => !player.isEliminated);
    }

    /** `player` discards a card from the hand of `playerToTheRight` (the previous player in turn order; with two players, their opponent) */
    private discardFromHandOfPlayerToTheRight(player: Player, playerToTheRight: Player, abilityHelper: IAbilityHelper): GameSystem {
        // the hand is read when this discard resolves, after the discards before it
        return abilityHelper.immediateEffects.lookAtAndSelectCard(() => ({
            activePromptTitle: player.opponents.length > 1
                ? `Discard a card from ${playerToTheRight.name}'s hand`
                : 'Discard a card from opponent\'s hand',
            target: playerToTheRight.hand,
            player,
            canChooseFewer: false,
            immediateEffect: abilityHelper.immediateEffects.discardSpecificCard(),
        }));
    }
}
