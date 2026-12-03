import type { AbilityContext } from '../ability/AbilityContext';
import type { GameSystem } from '../gameSystem/GameSystem';
import type { Player } from '../Player';
import type { IChoicesInterface } from '../../TargetInterfaces';

/** How a choice per player is labelled: the choosing player's own, the only opponent's (as in 1v1), or a named player's */
export interface IPlayerChoiceLabels {
    self: string;
    onlyOpponent: string;
    named: (playerName: string) => string;
}

/** Labels for choosing whose deck: "Your deck", "Opponent's deck", or "Leia's deck" with several opponents */
export const DeckChoiceLabels: IPlayerChoiceLabels = {
    self: 'Your deck',
    onlyOpponent: 'Opponent\'s deck',
    named: (playerName) => `${playerName}'s deck`,
};

/**
 * Select-prompt choices with one option per player still in the game, for "a deck" or "any player's deck": the choosing
 * player's own first, then the others in turn order. Every player is offered in the one prompt, rather than an opponent
 * being chosen first (Twin Suns). With a single opponent the labels are those of a 1v1 game.
 */
export function choicesForEachPlayer<TContext extends AbilityContext>(
    context: TContext,
    labels: IPlayerChoiceLabels,
    effectFor: (player: Player) => GameSystem<TContext>
): IChoicesInterface<TContext> {
    const players = remainingPlayersFrom(context);
    const labelFor = (player: Player) => {
        if (player === context.player) {
            return labels.self;
        }
        return players.length === 2 ? labels.onlyOpponent : labels.named(player.name);
    };

    return Object.fromEntries(players.map((player) => [labelFor(player), effectFor(player)]));
}

/**
 * Select-prompt choices for "choose 2 players": one option per pair of players still in the game, the choosing player
 * included (e.g. "You and Leia", "Leia and Han"). With two players there is only the one pair, which the Select resolver
 * picks without asking, as a 1v1 game does.
 */
export function choicesForEachPairOfPlayers<TContext extends AbilityContext>(
    context: TContext,
    effectFor: (players: Player[]) => GameSystem<TContext>
): IChoicesInterface<TContext> {
    const players = remainingPlayersFrom(context);
    const nameOf = (player: Player) => (player === context.player ? 'You' : player.name);

    const pairs: Player[][] = [];
    players.forEach((first, index) => players.slice(index + 1).forEach((second) => pairs.push([first, second])));

    return Object.fromEntries(pairs.map((pair) => [`${nameOf(pair[0])} and ${nameOf(pair[1])}`, effectFor(pair)]));
}

/** The players still in the game, starting with the choosing player and going round in turn order */
function remainingPlayersFrom(context: AbilityContext): Player[] {
    return context.game.getPlayersInTurnOrder(context.player).filter((player) => !player.isEliminated);
}
