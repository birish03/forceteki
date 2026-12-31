import type { AbilityContext } from '../ability/AbilityContext';
import type { GameSystem } from '../gameSystem/GameSystem';
import type { Player } from '../Player';
import type { IChoicesInterface } from '../../TargetInterfaces';
import type { IAbilityHelper } from '../../AbilityHelper';
import type { Card } from '../card/Card';
import type { CardTypeFilter } from '../Constants';
import { WildcardCardType, WildcardRelativePlayer, WildcardZoneName } from '../Constants';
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

/** How many cards are taken from one player */
export interface IPlayerShare {
    player: Player;
    amount: number;
}

/** What an effect takes from several players, such as "2 enemy resources" */
interface ISharedCards<TContext extends AbilityContext> {
    players: Player[];

    /** How many cards are taken in all, or every one there is if that is fewer */
    amount: number;

    /** How many such cards a player has */
    available: (player: Player) => number;

    /** The verb and the noun of the choices: "Exhaust 2 of Leia's resources" */
    verb: string;
    noun: string;
    effectFor: (shares: IPlayerShare[]) => GameSystem<TContext>;
}

/** Every way to take `amount` cards from `players`, none giving more than they have */
function waysToShare(amount: number, players: Player[], available: (player: Player) => number): IPlayerShare[][] {
    if (players.length === 0) {
        return amount === 0 ? [[]] : [];
    }

    const [player, ...others] = players;
    const ways: IPlayerShare[][] = [];
    for (let taken = Math.min(amount, available(player)); taken >= 0; taken--) {
        const share = taken > 0 ? [{ player, amount: taken }] : [];
        ways.push(...waysToShare(amount - taken, others, available).map((rest) => [...share, ...rest]));
    }
    return ways;
}

/** Select-prompt choices with one option for each way to share the cards out, such as "Ready 1 of your and 1 of Leia's resources" */
function choicesOfShares<TContext extends AbilityContext>(context: TContext, sharedCards: ISharedCards<TContext>): IChoicesInterface<TContext> {
    const { players, amount, available, verb, noun, effectFor } = sharedCards;
    const total = Math.min(amount, players.reduce((sum, player) => sum + available(player), 0));
    if (total === 0) {
        return {};
    }

    const labelFor = (shares: IPlayerShare[]) => {
        const parts = shares.map((share) => `${share.amount} of ${share.player === context.player ? 'your' : `${share.player.name}'s`}`);
        const last = parts.pop();
        return `${verb} ${parts.length > 0 ? `${parts.join(', ')} and ` : ''}${last} ${noun}`;
    };

    // all from one player first, then those that mix two, and so on
    const ways = waysToShare(total, players, available).sort((a, b) => a.length - b.length);
    return Object.fromEntries(ways.map((shares) => [labelFor(shares), effectFor(shares)]));
}

/**
 * Select-prompt choices for "N enemy resources". With several opponents they may come from any of them (ruling R29), so
 * there is one option for each way to share them out, such as "Exhaust 1 of Leia's and 1 of Han's resources". With one
 * opponent, or no more than N enemy resources in all, there is a single option, which is chosen without a prompt.
 */
export function choicesOfEnemyResources<TContext extends AbilityContext>(
    context: TContext,
    amount: number,
    verb: string,
    effectFor: (shares: IPlayerShare[]) => GameSystem<TContext>
): IChoicesInterface<TContext> {
    return choicesOfShares(context, {
        players: context.player.opponents,
        amount,
        available: (opponent) => opponent.resources.length,
        verb,
        noun: 'resources',
        effectFor
    });
}

/** An amount that is fixed, or read from the game when the effect resolves */
type AmountOrFactory<TContext extends AbilityContext> = number | ((context: TContext) => number);

interface IFriendlyCardsProperties<TContext extends AbilityContext> extends Omit<ISharedCards<TContext>, 'players' | 'amount' | 'effectFor'> {
    amount: AmountOrFactory<TContext>;
    activePromptTitle: string;

    /** The effect on `amount` of one player's cards */
    effectOn: (player: Player, amount: number) => GameSystem<TContext>;
}

/**
 * An effect on a number of friendly cards that aren't chosen one by one. In 2v2 Twin Suns the teammate's are friendly too
 * (RULES.md T4), so the ability's player chooses how many of them come from each. In a game without teams it is simply the
 * effect on the player's own cards.
 */
function effectOnFriendlyCards<TContext extends AbilityContext>(
    AbilityHelper: IAbilityHelper,
    properties: IFriendlyCardsProperties<TContext>
): GameSystem<TContext> {
    const { activePromptTitle, effectOn, ...sharedCards } = properties;

    return AbilityHelper.immediateEffects.conditional<TContext>((context) => {
        const amount = typeof properties.amount === 'function' ? properties.amount(context) : properties.amount;
        const choices = context.player.teammates.length === 0 ? {} : choicesOfShares(context, {
            ...sharedCards,
            players: [context.player, ...context.player.teammates],
            amount,
            effectFor: (shares) => AbilityHelper.immediateEffects.simultaneous<TContext>(shares.map((share) => effectOn(share.player, share.amount)))
        });
        const [onlyWay, ...otherWays] = Object.values(choices);

        return {
            condition: otherWays.length > 0,
            onTrue: AbilityHelper.immediateEffects.selectChoice<TContext>({ activePromptTitle, choices }),
            onFalse: onlyWay ?? effectOn(context.player, amount)
        };
    });
}

/**
 * "Ready N friendly resources", and "ready N resources": the text would allow an opponent's too, which no one would choose.
 * See {@link effectOnFriendlyCards}.
 */
export function readyFriendlyResources<TContext extends AbilityContext>(AbilityHelper: IAbilityHelper, amount: AmountOrFactory<TContext>): GameSystem<TContext> {
    return effectOnFriendlyCards(AbilityHelper, {
        amount,
        available: (player) => player.exhaustedResourceCount,
        activePromptTitle: 'Choose whose resources to ready',
        verb: 'Ready',
        noun: 'resources',
        effectOn: (player, playerAmount) => AbilityHelper.immediateEffects.readyResources({ target: player, amount: playerAmount })
    });
}

/** "Exhaust a ready friendly resource": see {@link effectOnFriendlyCards} */
export function exhaustFriendlyResources<TContext extends AbilityContext>(AbilityHelper: IAbilityHelper, amount: AmountOrFactory<TContext>): GameSystem<TContext> {
    return effectOnFriendlyCards(AbilityHelper, {
        amount,
        available: (player) => player.readyResourceCount,
        activePromptTitle: 'Choose whose resources to exhaust',
        verb: 'Exhaust',
        noun: 'resources',
        effectOn: (player, playerAmount) => AbilityHelper.immediateEffects.exhaustResources({ target: player, amount: playerAmount })
    });
}

/** "Defeat a friendly Credit token" as an effect (ruling R23): see {@link effectOnFriendlyCards} */
export function defeatFriendlyCreditTokens<TContext extends AbilityContext>(AbilityHelper: IAbilityHelper, amount: AmountOrFactory<TContext>): GameSystem<TContext> {
    return effectOnFriendlyCards(AbilityHelper, {
        amount,
        available: (player) => player.creditTokenCount,
        activePromptTitle: 'Choose whose Credit tokens to defeat',
        verb: 'Defeat',
        noun: 'Credit tokens',
        effectOn: (player, playerAmount) => AbilityHelper.immediateEffects.defeat({ target: player.baseZone.credits.slice(0, playerAmount) })
    });
}

/**
 * Has the ability's player choose which of `opponents` it affects (CR 11.4.2), kept as the context's `chosenOpponent`. A
 * single one is taken without asking. `title` says what they are chosen for.
 */
export function promptForOpponent(context: AbilityContext, title: string, opponents: Player[]): void {
    if (opponents.length <= 1) {
        context.chosenOpponent = opponents[0] ?? null;
        return;
    }

    context.game.promptWithHandlerMenu(context.player, {
        activePromptTitle: `Choose an opponent for '${title}'`,
        waitingPromptTitle: 'Waiting for opponent to choose an opponent',
        source: context.source,
        choices: opponents.map((opponent) => opponent.name),
        handlers: opponents.map((opponent) => () => {
            context.chosenOpponent = opponent;
        })
    });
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
            controller: anyPlayersUnits ? WildcardRelativePlayer.Any : player,
            optional,
            immediateEffect
        });
    });
}

export interface ISelectUnitOfEachPlayerProperties<TContext extends AbilityContext> {
    AbilityHelper: IAbilityHelper;

    /** The prompt for choosing one of `player`'s units */
    activePromptTitle: (player: Player) => string;

    /** The ability's player may choose none of a player's units ("for each opponent, you may ..."). Default false. */
    optional?: boolean;

    /** Makes the effect on one chosen unit */
    effect: () => GameSystem<TContext>;
}

/**
 * For "for each opponent, ... a unit that player controls": the ability's player makes one selection for each of
 * `players`, to be put in `simultaneous`. They choose one after another, and the chosen units are affected together
 * (CR 7.1.4a).
 */
export function selectAUnitOfEachPlayer<TContext extends AbilityContext>(
    players: Player[],
    properties: ISelectUnitOfEachPlayerProperties<TContext>
): GameSystem<TContext>[] {
    const { AbilityHelper, activePromptTitle, optional, effect } = properties;

    return players.map((player) => AbilityHelper.immediateEffects.selectCard<TContext>({
        name: eachPlayerTargetName(player),
        activePromptTitle: activePromptTitle(player),
        cardTypeFilter: WildcardCardType.Unit,
        controller: player,
        optional,
        immediateEffect: effect()
    }));
}

/** The units chosen in {@link eachPlayerSelectsAUnit}, for a later part of the same ability */
export function unitsEachPlayerSelected(context: AbilityContext): Card[] {
    return remainingPlayersFrom(context).flatMap((player) => Helpers.asArray(context.targets[eachPlayerTargetName(player)] ?? []));
}
