import type { Player } from './core/Player';
import type { AbilityContext } from './core/ability/AbilityContext';
import type { TriggeredAbilityContext } from './core/ability/TriggeredAbilityContext';
import type { GameSystem } from './core/gameSystem/GameSystem';
import type { Card } from './core/card/Card';
import type { CardTypeFilter, GameStateChangeRequired, NamedAction, RelativePlayer, TargetMode, ZoneFilter } from './core/Constants';
import type { ControllerFilter } from './core/cardSelector/BaseCardSelector';
import type { PlayerTargetSystem } from './core/gameSystem/PlayerTargetSystem';
import type { AggregateSystem } from './core/gameSystem/AggregateSystem';

// allow block comments without spaces so we can have compact jsdoc descriptions in this file
/* eslint @stylistic/lines-around-comment: off */

// ********************************************** EXPORTED TYPES **********************************************
export type ICardTargetResolver<TContext extends AbilityContext> =
  | ICardExactlyUpToTargetResolver<TContext>
  | ICardExactlyUpToVariableTargetResolver<TContext>
  | ICardBetweenVariableTargetResolver<TContext>
  | ICardMaxStatTargetResolver<TContext>
  | ICardSingleUnlimitedTargetResolver<TContext>;

export type IActionTargetResolver<TContext extends AbilityContext = AbilityContext> =
  | ICardTargetResolver<TContext>
  | ISelectTargetResolver<TContext>
  | ISelectUnlessTargetResolver<TContext>
  | INumberTargetResolver<TContext>
  | IDropdownListTargetResolver<TContext>
  | IPlayerTargetResolver<TContext>;

export type ITriggeredAbilityTargetResolver<TContext extends TriggeredAbilityContext = TriggeredAbilityContext> =
  | ICardTargetResolver<TContext>
  | ISelectTargetResolver<TContext>
  | ISelectUnlessTargetResolver<TContext>
  | INumberTargetResolver<TContext>
  | IDropdownListTargetResolver<TContext>
  | IPlayerTargetResolver<TContext>;

export type ICardTargetsResolver<TContext extends AbilityContext> = ICardTargetResolver<TContext> & { optional?: boolean };

export type IActionTargetsResolverInner<TContext extends AbilityContext = AbilityContext> =
  | ICardTargetsResolver<TContext>
  | ISelectTargetResolver<TContext>
  | ISelectUnlessTargetResolver<TContext>
  | INumberTargetResolver<TContext>
  | IDropdownListTargetResolver<TContext>
  | IPlayerTargetResolver<TContext>;

export type ITriggeredAbilityTargetsResolverInner<TContext extends TriggeredAbilityContext = TriggeredAbilityContext> =
  | ICardTargetsResolver<TContext>
  | ISelectTargetResolver<TContext>
  | ISelectUnlessTargetResolver<TContext>
  | INumberTargetResolver<TContext>
  | IDropdownListTargetResolver<TContext>
  | IPlayerTargetResolver<TContext>;

export type IActionTargetsResolver<TContext extends AbilityContext = AbilityContext> = Record<string, IActionTargetsResolverInner<TContext>>;

export type ITriggeredAbilityTargetsResolver<TContext extends TriggeredAbilityContext = TriggeredAbilityContext> = Record<string, ITriggeredAbilityTargetsResolverInner<TContext>>;

export interface ISelectTargetResolver<TContext extends AbilityContext> extends ISelectTargetResolverBase<TContext> {
    mode: TargetMode.Select;
    choices: IChoicesInterface | ((context: TContext) => IChoicesInterface);
}

export interface ISelectUnlessTargetResolver<TContext extends AbilityContext> extends ISelectTargetResolverBase<TContext> {
    mode: TargetMode.SelectUnless;
    /** The effect the choosing player can pay to avoid the default effect (SelectUnless mode only) */
    unlessEffect: ISelectUnlessEffect<TContext>;
    /** The effect to resolve if the choosing player declines or cannot pay the unless effect (SelectUnless mode only) */
    defaultEffect: ISelectUnlessEffect<TContext>;
}

export interface INumberTargetResolver<TContext extends AbilityContext> extends ITargetResolverBase<TContext> {
    mode: TargetMode.ChooseNumber;
    min: number | ((context: TContext) => number);
    max: number | ((context: TContext) => number);
    condition?: (context: TContext) => boolean;
    logSelection?: boolean;
}

export interface IDropdownListTargetResolver<TContext extends AbilityContext> extends ITargetResolverBase<TContext> {
    mode: TargetMode.DropdownList;
    options: string[] | ((context: TContext) => string[]);
    condition?: (context: TContext) => boolean;
    logSelection?: boolean;
}

export interface ITargetResolverBase<TContext extends AbilityContext> {
    activePromptTitle?: ((context: TContext) => string) | string;
    waitingPromptTitle?: string;
    appendToDefaultTitle?: string;

    // TODO: allow this be a concrete player object as well as a RelativePlayer enum
    /** Selects which player is choosing the target (defaults to the player controlling the source card) */
    // a relative player, or a given player (with several opponents, a step that each opponent takes in turn)
    choosingPlayer?: ((context: TContext) => RelativePlayer | Player) | RelativePlayer | Player;
    hideIfNoLegalTargets?: boolean;
    immediateEffect?: GameSystem<TContext>;
    dependsOn?: string;
    mustChangeGameState?: GameStateChangeRequired;
}

// TODO: add functionality to PlayerTargetResolver to autodetect any invalid target players.
export interface IPlayerTargetResolver<TContext extends AbilityContext> extends ITargetResolverBase<TContext> {
    mode: TargetMode.Player | TargetMode.MultiplePlayers;

    /** The button for the choosing player (`Self`) and for any other (`Opponent`). With several others their name is added, and for a teammate "opponent" is reworded. */
    effectChoices?: (relativePlayer: RelativePlayer, context: TContext) => string;

    /**
     * MultiplePlayers mode only: exactly this many players are chosen ("choose 2 players"). Every player still in the game
     * is listed, teammates included, as "You" and then by name; "Done" is enabled once this many are selected. When no
     * more players than this remain (a 1v1 game), all of them are chosen without a prompt. `effectChoices` is not used.
     */
    numPlayers?: number;
    immediateEffect?: PlayerTargetSystem<TContext> | AggregateSystem<TContext>;
}

export type IChoicesInterface<TContext extends AbilityContext = AbilityContext> = Record<string, GameSystem<TContext>>;

/** Represents an effect paired with its prompt button for SelectUnless mode */
export interface ISelectUnlessEffect<TContext extends AbilityContext> {
    effect: GameSystem<TContext> | ((context: TContext) => GameSystem<TContext>);
    promptButtonText: NamedAction;
}

// ********************************************** INTERNAL TYPES **********************************************
interface ICardTargetResolverBase<TContext extends AbilityContext> extends ITargetResolverBase<TContext> {
    activePromptTitle?: ((context: TContext, selectedCards?: Card[]) => string) | string;
    cardTypeFilter?: CardTypeFilter | CardTypeFilter[];
    zoneFilter?: ZoneFilter | ZoneFilter[];
    cardCondition?: (card: Card, context?: TContext) => boolean;

    /** If zoneFilter includes ZoneName.Capture, use this to filter down to only the capture zones of specific units. Otherwise, all captured units in the arena will be targeted. */
    capturedByFilter?: Card | Card[] | ((context: TContext) => (Card | Card[]));

    /** Filter cards by their controller. `RelativePlayer.Self` is "friendly": for "you control", give `context.player` */
    controller?: ((context: TContext) => ControllerFilter) | ControllerFilter;

    onSelectionSetChanged?: (selectedCards: Card[], context: TContext) => void;
}

interface ICardExactlyUpToTargetResolver<TContext extends AbilityContext> extends ICardTargetResolverBase<TContext> {
    mode: TargetMode.Exactly | TargetMode.UpTo;
    canChooseNoCards?: boolean;
    numCards: number;
    multiSelectCardCondition?: (card: Card, selectedCards: Card[], context?: TContext) => boolean;
}

interface ICardExactlyUpToVariableTargetResolver<TContext extends AbilityContext> extends ICardTargetResolverBase<TContext> {
    mode: TargetMode.ExactlyVariable | TargetMode.UpToVariable;
    numCardsFunc: (context: TContext, selectedCards?: Card[]) => number;
    canChooseNoCards?: boolean;
    multiSelectCardCondition?: (card: Card, selectedCards: Card[], context?: TContext) => boolean;
}

interface ICardBetweenVariableTargetResolver<TContext extends AbilityContext> extends ICardTargetResolverBase<TContext> {
    mode: TargetMode.BetweenVariable;
    minNumCardsFunc?: (context: TContext, selectedCards?: Card[]) => number;
    maxNumCardsFunc?: (context: TContext, selectedCards?: Card[]) => number;
    useSingleSelectModeFunc?: (card: Card, selectedCards: Card[], context?: TContext) => boolean;
    multiSelectCardCondition?: (card: Card, selectedCards: Card[], context?: TContext) => boolean;
}

interface ICardMaxStatTargetResolver<TContext extends AbilityContext> extends ICardTargetResolverBase<TContext> {
    mode: TargetMode.MaxStat;
    numCards: number;
    cardStat: (card: Card) => number;
    maxStat: () => number;
    canChooseNoCards?: boolean;
}

interface ICardSingleUnlimitedTargetResolver<TContext extends AbilityContext> extends ICardTargetResolverBase<TContext> {
    mode?: TargetMode.Single | TargetMode.Unlimited;
    canChooseNoCards?: boolean;
    multiSelectCardCondition?: (card: Card, selectedCards: Card[], context?: TContext) => boolean;
}

interface ISelectTargetResolverBase<TContext extends AbilityContext> extends ITargetResolverBase<TContext> {
    mode: TargetMode.Select | TargetMode.SelectUnless;
    condition?: (context: TContext) => boolean;
    checkTarget?: boolean;
    showUnresolvable?: boolean;

    /** Adds the Cancel button that card and player choices show as long as the ability can still be cancelled */
    showCancel?: boolean;
    highlightCards?: Card | Card[] | ((context: TContext) => (Card | Card[]));
}
