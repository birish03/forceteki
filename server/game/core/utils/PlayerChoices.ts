import type { AbilityContext } from '../ability/AbilityContext';
import type { GameSystem } from '../gameSystem/GameSystem';
import type { Player } from '../Player';
import type { IChoicesInterface } from '../../TargetInterfaces';
import type { IAbilityHelper } from '../../AbilityHelper';
import type { Card } from '../card/Card';
import type { CardTypeFilter } from '../Constants';
import { WildcardRelativePlayer, WildcardZoneName } from '../Constants';
import { Helpers } from './Helpers';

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

/** The players still in the game, starting with the choosing player and going round in turn order */
function remainingPlayersFrom(context: AbilityContext): Player[] {
    return context.game.getPlayersInTurnOrder(context.player).filter((player) => !player.isEliminated);
}

export interface IEachPlayerSelectsProperties<TContext extends AbilityContext> {
    AbilityHelper: IAbilityHelper;
    activePromptTitle: string;
    cardTypeFilter: CardTypeFilter | CardTypeFilter[];

    /** Whether the ability's player chooses before the others or after them */
    abilityPlayerChooses: 'first' | 'last';

    /** Any unit in play may be chosen, not only the choosing player's own. Default false. */
    anyPlayersUnits?: boolean;

    /** Each player may choose nothing. Default false. */
    optional?: boolean;

    /** Makes the effect on one player's chosen card. Default: none, for abilities that only read the choices afterwards. */
    effect?: () => GameSystem<TContext>;
}

/** Where a player's choice in {@link eachPlayerSelectsAUnit} is kept in the context's targets */
function eachPlayerTargetName(player: Player): string {
    return `eachPlayer_${player.id}`;
}

/**
 * For "each player chooses a unit": one selection for every player still in the game, teammates included, to be put in
 * `simultaneous`. They choose one after another round the table, and the chosen units are affected together.
 */
export function eachPlayerSelectsAUnit<TContext extends AbilityContext>(
    context: TContext,
    properties: IEachPlayerSelectsProperties<TContext>
): GameSystem<TContext>[] {
    const { AbilityHelper, activePromptTitle, cardTypeFilter, abilityPlayerChooses, anyPlayersUnits, optional, effect } = properties;
    const [abilityPlayer, ...others] = remainingPlayersFrom(context);
    const choosers = abilityPlayerChooses === 'first' ? [abilityPlayer, ...others] : [...others, abilityPlayer];

    return choosers.map((player) => {
        // made here, not in a props factory: the selection points this system at the chosen unit, and a copy made on each
        // call to a factory would not be the one that was pointed at it
        const immediateEffect = effect?.() ?? AbilityHelper.immediateEffects.noAction<TContext>({ hasLegalTarget: true });

        return AbilityHelper.immediateEffects.selectCard<TContext>({
            name: eachPlayerTargetName(player),
            activePromptTitle,
            choosingPlayer: player,
            cardTypeFilter,
            zoneFilter: WildcardZoneName.AnyArena,
            controller: WildcardRelativePlayer.Any,
            cardCondition: (card) => anyPlayersUnits || card.controller === player,
            optional,
            immediateEffect
        });
    });
}

/** The units chosen in {@link eachPlayerSelectsAUnit}, for a later part of the same ability */
export function unitsEachPlayerSelected(context: AbilityContext): Card[] {
    return remainingPlayersFrom(context).flatMap((player) => Helpers.asArray(context.targets[eachPlayerTargetName(player)] ?? []));
}
