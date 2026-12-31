import { EventEmitter } from 'events';
import { formatUsesClaimCounters, formatUsesElimination, getFormatPlayerCount } from './GameFormats';
import { teamIdsBySeat } from './GameTeams';

import type { IScheduler } from '../../utils/IScheduler';
import { ByoyomiTimer } from './actionTimer/ByoyomiTimer';
import { GameChat } from './chat/GameChat';
import type { MsgArg } from './chat/GameChat';
import { MessageLogPositions } from './chat/MessageLogPositions';
import type { IParticipantMessageRange } from './chat/MessageLogPositions';
import { OngoingEffectEngine } from './ongoingEffect/OngoingEffectEngine';
import { Player } from './Player';
import { AnonymousSpectator } from '../../AnonymousSpectator';
import { GamePipeline } from './GamePipeline';
import { SetupPhase } from './gameSteps/phases/SetupPhase';
import { ActionPhase } from './gameSteps/phases/ActionPhase';
import { RegroupPhase } from './gameSteps/phases/RegroupPhase';
import { SimpleStep } from './gameSteps/SimpleStep';
import MenuPrompt from './gameSteps/prompts/MenuPrompt';
import HandlerMenuPrompt from './gameSteps/prompts/HandlerMenuPrompt';
import { OptionalTriggerPrompt } from './gameSteps/prompts/OptionalTriggerPrompt';
import type { IOptionalTriggerPromptProperties } from './gameSteps/prompts/OptionalTriggerPrompt';
import { ActionSelectionPrompt } from './gameSteps/prompts/ActionSelectionPrompt';
import type { IActionSelectionPromptProperties } from './gameSteps/prompts/ActionSelectionPrompt';
import { ModalEffectSelectionPrompt } from './gameSteps/prompts/ModalEffectSelectionPrompt';
import type { IModalEffectSelectionPromptProperties } from './gameSteps/prompts/ModalEffectSelectionPrompt';
import GameOverPrompt from './gameSteps/prompts/GameOverPrompt';
import * as GameSystems from '../gameSystems/GameSystemLibrary';
import { GameEvent } from './event/GameEvent';
import type { OngoingEffect } from './ongoingEffect/OngoingEffect';
import { EventWindow, SubwindowEventHandlingMode, TriggerHandlingMode } from './event/EventWindow';
import { TriggeredAbilityWindow } from './gameSteps/abilityWindow/TriggeredAbilityWindow';
import { AbilityResolver } from './gameSteps/AbilityResolver';
import type { PreResolvedOptionalChoice } from './gameSteps/AbilityResolver';
import { AbilityContext } from './ability/AbilityContext';
import { Contract } from './utils/Contract';
import { cards } from '../cards/Index';

import {
    AlertType,
    ClaimCounterType,
    DeckZoneDestination,
    EffectName,
    EventName,
    GameNotification,
    GameEndReason,
    GameErrorSeverity,
    PhaseName,
    RollbackRoundEntryPoint,
    RollbackSetupEntryPoint,
    SnapshotType,
    SwuGameFormat,
    TokenCardName,
    TokenUpgradeName,
    TokenUnitName,
    Trait,
    WildcardCardType,
    WildcardZoneName,
    ZoneName
} from './Constants';
import type { PlayerOptionSetting, PlotRevealStatus, TokenName } from './Constants';
import type { IHouseRules } from './HouseRules';
import { hasAnyHouseRule, NoHouseRules } from './HouseRules';
import { StateWatcherRegistrar } from './stateWatcher/StateWatcherRegistrar';
import { DistributeAmongTargetsPrompt } from './gameSteps/prompts/DistributeAmongTargetsPrompt';
import HandlerMenuMultipleSelectionPrompt from './gameSteps/prompts/HandlerMenuMultipleSelectionPrompt';
import { DropdownListPrompt } from './gameSteps/prompts/DropdownListPrompt';
import type { IDropdownListPromptProperties } from './gameSteps/prompts/DropdownListPrompt';
import { NumberPrompt } from './gameSteps/prompts/NumberPrompt';
import type { INumberPromptProperties } from './gameSteps/prompts/NumberPrompt';
import { UnitPropertiesCard } from './card/propertyMixins/UnitProperties';
import type { Card } from './card/Card';
import { GroundArenaZone } from './zone/GroundArenaZone';
import { SpaceArenaZone } from './zone/SpaceArenaZone';
import { AllArenasZone } from './zone/AllArenasZone';
import type { IAllArenasZoneCardFilterProperties, IAllArenasSpecificTypeCardFilterProperties } from './zone/AllArenasZone';
import { SelectCardPrompt } from './gameSteps/prompts/SelectCardPrompt';
import { DisplayCardsWithButtonsPrompt } from './gameSteps/prompts/DisplayCardsWithButtonsPrompt';
import { DisplayCardsForSelectionPrompt } from './gameSteps/prompts/DisplayCardsForSelectionPrompt';
import { DisplayCardsBasicPrompt } from './gameSteps/prompts/DisplayCardsBasicPrompt';
import { PassDelayPrompt } from './gameSteps/prompts/PassDelayPrompt';
import type { IPassDelayPromptProperties } from './gameSteps/prompts/PassDelayPrompt';
import { validateGameConfiguration, validateGameOptions } from './GameInterfaces';
import type { GameConfiguration, GameOptions, ICurrentlyResolving } from './GameInterfaces';
import type { GameObjectBase } from './GameObjectBase';
import { Helpers } from './utils/Helpers';
import type { CostAdjuster } from './cost/CostAdjuster';
import { defaultCostPaymentRecoveryPolicy } from './cost/CostPaymentRecovery';
import type { ICostPaymentRecoveryPolicy, ICostPaymentRecoveryRequest } from './cost/CostPaymentRecovery';
import { logger } from '../../logger';
import { SnapshotManager, UndoMode } from './snapshot/SnapshotManager';
import { LkiRegistry } from './lki/LkiRegistry';
import type { ICardStateInternal } from './lki/CardStateGetter';
import { CardStateGetter } from './lki/CardStateGetter';
import { getAbilityHelper } from '../AbilityHelper';
import type { IAbilityHelper } from '../AbilityHelper';
import { PhaseInitializeMode } from './gameSteps/phases/Phase';
import { Randomness } from './Randomness';
import type { IRandomness } from './Randomness';
import { RollbackEntryPointType, QuickUndoAvailableState, UndoOutcome } from './snapshot/SnapshotInterfaces';
import type { ISimulationOptions, ISimulationResult } from './snapshot/SnapshotInterfaces';
import type {
    IGameState,
    IGetSnapshotSettings,
    ICanRollBackResult,
    IRollbackSetupEntryPoint,
    IRollbackRoundEntryPoint
} from './snapshot/SnapshotInterfaces';
import type { Lobby } from '../../gamenode/Lobby';
import { GameStatisticsLogger } from '../../gameStatistics/GameStatisticsTracker';
import type { IGameStatisticsTracker } from '../../gameStatistics/GameStatisticsTracker';
import type { UiPrompt } from './gameSteps/prompts/UiPrompt';
import { PerGameUndoLimit, UnlimitedUndoLimit } from './snapshot/UndoLimit';
import type { UndoLimit } from './snapshot/UndoLimit';
import UndoConfirmationPrompt from './gameSteps/prompts/UndoConfirmationPrompt';
import type { AdditionalPhaseEffect } from './ongoingEffect/effectImpl/AdditionalPhaseEffect';
import type { IStep } from './gameSteps/IStep';
import type { ITokenCard } from './card/propertyMixins/Token';
import type { IClientUIProperties, IGameErrorHistory, IGameErrorRecord, ISerializedGameState } from '../Interfaces';
import type {
    IDisplayCardsWithButtonsPromptProperties,
    IDisplayCardsSelectProperties,
    IDisplayCardsBasicPromptProperties,
    ISelectCardPromptProperties,
    IDistributeAmongTargetsPromptProperties,
    IStatefulPromptResults
} from './gameSteps/PromptInterfaces';
import type { CardDataGetter } from '../../utils/cardData/CardDataGetter';
import type { ITokenCardsData } from '../../utils/cardData/CardDataGetter';
import type { Deck } from '../../utils/deck/Deck';
import { ClaimCounterSystem } from '../gameSystems/ClaimCounterSystem';
import type { IGameObjectRegistrar } from './snapshot/GameStateManager';
import type { GameObjectId } from './GameObjectUtils';
import { AnimationRecorder } from './animation/AnimationRecorder';
import { buildAnimationDescriptors } from './animation/AnimationLibrary';
import { CardArtCatalogue, CardArtChoice } from '../../utils/cardArt/CardArtCatalogue';

export class Game extends EventEmitter {
    private _debug: { pipeline: boolean };
    private _experimental: Record<string, never>;

    // #region ──── State-backed Properties ────────────────────────────────────

    public get actionPhaseActivePlayer(): Player | null {
        return this.gameObjectManager.get(this.state.actionPhaseActivePlayer);
    }

    public set actionPhaseActivePlayer(value: Player | null) {
        this.state.actionPhaseActivePlayer = value?.getObjectId();
    }

    public get allCards() {
        return this.state.allCards.map((x) => this.getFromId(x));
    }

    public get initialFirstPlayer(): Player | null {
        return this.gameObjectManager.get(this.state.initialFirstPlayer);
    }

    public set initialFirstPlayer(value: Player | null) {
        this.state.initialFirstPlayer = value?.getObjectId();
    }

    public get initiativePlayer(): Player | null {
        return this.gameObjectManager.get(this.state.initiativePlayer);
    }

    public set initiativePlayer(value: Player | null) {
        this.state.initiativePlayer = value?.getObjectId();
    }

    public get isInitiativeClaimed() {
        return this.state.isInitiativeClaimed;
    }

    public set isInitiativeClaimed(value: boolean) {
        this.state.isInitiativeClaimed = value;
    }

    /**
     * The counters a player may claim in this game's action phase, in the order they are offered: the Initiative in
     * every format, and in Twin Suns and Faux Suns also the Plan and Blast counters (CR 12.5), with the Credit and
     * Restore counters if the house rules add them (each on its own)
     */
    public get claimCounterTypes(): ClaimCounterType[] {
        if (!formatUsesClaimCounters(this.format)) {
            return [ClaimCounterType.Initiative];
        }

        const counters = [ClaimCounterType.Initiative, ClaimCounterType.Plan, ClaimCounterType.Blast];
        if (this.houseRules.creditCounter) {
            counters.push(ClaimCounterType.Credit);
        }
        if (this.houseRules.restoreCounter) {
            counters.push(ClaimCounterType.Restore);
        }
        return counters;
    }

    /** The player who claimed a counter this round, or null if nobody has */
    public getCounterClaimer(counterType: ClaimCounterType): Player | null {
        if (counterType === ClaimCounterType.Initiative) {
            return this.isInitiativeClaimed ? this.initiativePlayer : null;
        }

        this.assertCounterInGame(counterType);
        return this.gameObjectManager.get(this.state.counterClaimers[counterType]);
    }

    public isCounterClaimed(counterType: ClaimCounterType): boolean {
        return this.getCounterClaimer(counterType) != null;
    }

    /** Records that a player has claimed a counter. The initiative stays with them until another player claims it. */
    public setCounterClaimer(counterType: ClaimCounterType, player: Player): void {
        if (counterType === ClaimCounterType.Initiative) {
            this.initiativePlayer = player;
            this.isInitiativeClaimed = true;
            return;
        }

        this.assertCounterInGame(counterType);
        this.state.counterClaimers = { ...this.state.counterClaimers, [counterType]: player.getObjectId() };
    }

    /** At the end of the action phase, every counter can be claimed again (the initiative stays with its holder) */
    public resetClaimedCounters(): void {
        this.isInitiativeClaimed = false;
        this.state.counterClaimers = {};
    }

    private assertCounterInGame(counterType: ClaimCounterType): void {
        Contract.assertTrue(this.claimCounterTypes.includes(counterType), `The ${counterType} counter is not used in this game (format ${this.format})`);
    }

    /**
     * Whether at least one claim counter can still be claimed this round, per rule 12.6.1.A: a player may pass only
     * if no counter is available or they already took one. Claiming a counter immediately ends that player's turn for
     * the phase, so each player can claim at most one counter per round — meaning at most as many counters as there
     * are players can ever be claimed in a single round, however many there are. Always false outside Twin Suns and
     * Faux Suns.
     */
    public hasUnclaimedClaimableCounter(): boolean {
        if (!formatUsesClaimCounters(this.format)) {
            return false;
        }

        const counterTypes = this.claimCounterTypes;
        const claimedCount = counterTypes.filter((counterType) => this.isCounterClaimed(counterType)).length;
        const maxClaimableCounters = Math.min(counterTypes.length, this.getPlayers().length);
        return claimedCount < maxClaimableCounters;
    }

    public get roundNumber() {
        return this.state.roundNumber;
    }

    public set roundNumber(value: number) {
        Contract.assertNonNegative(value, 'Round number must be non-negative: ' + value);
        this.state.roundNumber = value;
    }

    public get actionNumber() {
        return this.state.actionNumber;
    }

    public set actionNumber(value: number) {
        Contract.assertNonNegative(value, 'Action number must be non-negative: ' + value);
        this.state.actionNumber = value;
    }

    public get winnerNames(): readonly string[] {
        return this.state.winnerNames;
    }

    /** Whether the lobby is done with this game (see {@link dispose}). */
    public get isDisposed(): boolean {
        return this._disposed;
    }

    public get isEnded(): boolean {
        return this.state.winnerNames.length > 0;
    }

    public get currentPhase() {
        return this.state.currentPhase;
    }

    public set currentPhase(value: PhaseName | null) {
        this.state.currentPhase = value;
    }

    public get lastEventId() {
        return this.state.lastGameEventId;
    }

    /**
     * The players who have passed (or claimed a counter) in the current run of consecutive passes this action phase,
     * or null outside the action phase. Any other action ends the run (CR 11.2.4).
     */
    public get actionPhasePassStreak(): Player[] | null {
        return this.state.actionPhasePassStreak?.map((id) => this.gameObjectManager.get(id)) ?? null;
    }

    public set actionPhasePassStreak(value: Player[] | null) {
        this.state.actionPhasePassStreak = value?.map((player) => player.getObjectId()) ?? null;
    }

    // #endregion

    // #region ──── Currently-resolving Properties ─────────────────────────────

    public get currentAbilityResolver() {
        return this.currentlyResolving.abilityResolver;
    }

    public set currentAbilityResolver(value: AbilityResolver | null) {
        this.currentlyResolving.abilityResolver = value;
    }

    public get currentActionWindow() {
        return this.currentlyResolving.actionWindow;
    }

    public set currentActionWindow(value: any) {
        this.currentlyResolving.actionWindow = value;
    }

    public get currentAttack() {
        return this.currentlyResolving.attack;
    }

    public set currentAttack(value: any) {
        this.currentlyResolving.attack = value;
    }

    public get currentEventWindow() {
        return this.currentlyResolving.eventWindow;
    }

    public set currentEventWindow(value: EventWindow | null) {
        this.currentlyResolving.eventWindow = value;
    }

    // #endregion

    // #region ──── Other Getters ──────────────────────────────────────────────

    public get isDebugPipeline() {
        return this._debug.pipeline;
    }

    public get snapshotManager(): SnapshotManager {
        return this._snapshotManager;
    }

    public get isUndoEnabled() {
        return this.snapshotManager.undoMode !== UndoMode.Disabled;
    }

    /**
     * True once the game has ended by a concession, a player leaving or a player running out of time, after which it can
     * no longer be rolled back. Only a game ended by the game rules (a base being defeated) can be undone past its end.
     */
    public get isUndoBlockedByGameEnd(): boolean {
        // gameEndReason is not part of the game state, so it is only trusted while the game is still over
        return this.isEnded && (
            this.gameEndReason === GameEndReason.Concede ||
            this.gameEndReason === GameEndReason.PlayerLeft ||
            this.gameEndReason === GameEndReason.Timeout
        );
    }

    public get gameObjectManager(): IGameObjectRegistrar {
        return this._snapshotManager.gameObjectManager;
    }

    /** Serves card properties, resolving reads against last known information where appropriate. */
    public get lkiRegistry(): LkiRegistry {
        return this._lkiRegistry;
    }

    /** Engine-facing card state accessor. Card implementations receive the narrower facade. */
    public get cardStates(): ICardStateInternal {
        return this._cardStateGetter;
    }

    public get randomGenerator(): IRandomness {
        return this._randomGenerator;
    }

    public get lobbyId() {
        return this._router.id;
    }

    public get gameStepsSinceLastUndo() {
        return this.snapshotManager.gameStepsSinceLastUndo;
    }

    public get serializationFailure() {
        return this._serializationFailure;
    }

    public get messages() {
        return this.gameChat.messages;
    }

    public get actions() {
        return GameSystems;
    }

    // #endregion

    // #region ──── Instance Fields ────────────────────────────────────────────

    private readonly _snapshotManager: SnapshotManager;
    private readonly _randomGenerator: IRandomness;
    private readonly _router: Lobby;
    private readonly _lkiRegistry: LkiRegistry;
    private readonly _cardStateGetter: CardStateGetter;

    public ongoingEffectEngine: OngoingEffectEngine;
    public abilityHelper: IAbilityHelper;
    public playersById: Record<string, Player>;

    /** Every player, in seat order. Fixed when the game is created; turns go clockwise in this order (CR 11.2.3). */
    private readonly seatOrder: readonly Player[];

    /** Whether this is a 2v2 Twin Suns game, with two teams of two (RULES.md "2v2 Twin Suns"); otherwise each player is a team of one */
    public readonly isTeamGame: boolean;
    public gameChat: GameChat;

    /** Where each player and spectator stands in the game log (see {@link startMessageLogAt}). */
    private readonly messageLogPositions: MessageLogPositions;

    /** 2v2 Twin Suns: each team's own chat, by team id (see {@link teamChat}) */
    private readonly teamChats = new Map<number, GameChat>();
    public readonly animations: AnimationRecorder;
    public pipeline: GamePipeline;
    public id: string;
    private freeUndoLimit: UndoLimit;
    public owner: string;
    public started: boolean;
    public statsUpdated: boolean;
    public playStarted: boolean;
    public createdAt: Date;
    public preUndoStateForError: { gameState: ISerializedGameState; settings: IGetSnapshotSettings } | null;
    public undoConfirmationOpen: boolean;

    /** Decides how a player can recover when they can no longer pay a cost (see `CostPaymentRecovery`) */
    public costPaymentRecoveryPolicy: ICostPaymentRecoveryPolicy = defaultCostPaymentRecoveryPolicy;

    /**
     * Number of cost payment recovery rollbacks used by each player, keyed by player id and the snapshot id of the action rolled back to.
     * Intentionally not part of the game state, since it must survive the rollbacks it counts.
     */
    private readonly costPaymentRecoveryRollbackCounts = new Map<string, number>();

    /**
     * Set while rolling back for cost payment recovery, so that the rebuilt action window resumes the active player's action timer
     * instead of restarting it. Not part of the game state, since it must survive the rollback.
     */
    private _resumeActionTimerAfterRollback = false;
    private _disposed = false;

    /** Whether the players have action timers, which a simulation would start and stop (see {@link simulate}) */
    private readonly usesActionTimers: boolean;

    /** The errors the game has reported during the running simulation, or null when none is running */
    private simulationErrors: Error[] | null = null;

    private static readonly MaxRecordedErrors = 5;

    /**
     * Errors reported during this game, oldest first, capped at `MaxRecordedErrors`.
     * Intentionally not part of the game state, so that rolling back can't erase them.
     */
    private readonly recordedErrors: IGameErrorRecord[] = [];
    private readonly recordedErrorObjects = new WeakSet<Error>();
    private recordedErrorCount = 0;
    private _serializationFailure: boolean;
    private _lastAttackId: number;
    public playerHasBeenPrompted: Map<string, boolean>;

    /** Supplies timers and the clock. Callbacks scheduled through it are error-guarded. */
    public readonly scheduler: IScheduler;
    public readonly preselectedFirstPlayerId: string | undefined;
    public readonly onBo3SetForfeit?: (losingPlayerId: string, game: Game) => void;
    public manualMode: boolean;
    public format: SwuGameFormat;

    /** The house rules the lobby's host added to this game (see {@link IHouseRules}) */
    public houseRules: Readonly<IHouseRules>;

    /**
     * The alternate card arts the server has images of, and the dice for a player who chose Random. Purely cosmetic: the
     * rules never read a card's art. The harness sets these directly to test the choice.
     */
    public cardArtCatalogue: CardArtCatalogue;
    public cardArtRandom: () => number = Math.random;
    public currentlyResolving: ICurrentlyResolving;
    public state: IGameState;
    public tokenFactories: Record<string, (player: Player, additionalProperties?: any) => ITokenCard> | null;
    public stateWatcherRegistrar: StateWatcherRegistrar;
    public cardDataGetter: CardDataGetter;
    public playableCardTitles: string[];
    public allNonLeaderCardTitles: string[];

    /** Title Case display name of every {@link Trait}, sorted alphabetically, for "name a trait" abilities */
    public readonly traitNames: string[] = Object.values(Trait).map((trait) => Helpers.titleCase(trait))
        .sort();

    public readonly statsTracker: IGameStatisticsTracker;
    public clientUIProperties: IClientUIProperties;
    public spaceArena: SpaceArenaZone;
    public groundArena: GroundArenaZone;
    public allArenas: AllArenasZone;
    public startedAt?: Date;
    public finishedAt?: Date;
    public gameEndReason?: GameEndReason;
    private _actionsSinceLastUndo?: number;

    // #endregion

    public constructor(details: GameConfiguration, options: GameOptions) {
        super();

        Contract.assertNotNullLike(details);
        validateGameConfiguration(details);
        Contract.assertNotNullLike(options);
        validateGameOptions(options);

        this._snapshotManager = new SnapshotManager(this, details.undoMode);
        this._randomGenerator = new Randomness();
        this._router = options.router;
        this._lkiRegistry = new LkiRegistry();
        this._cardStateGetter = new CardStateGetter(() => this._lkiRegistry);

        this.ongoingEffectEngine = new OngoingEffectEngine(this);
        this.abilityHelper = getAbilityHelper(this);

        this.playersById = {};
        this.gameChat = new GameChat(details.pushUpdate);
        this.usesActionTimers = details.useActionTimer ?? false;
        this.messageLogPositions = new MessageLogPositions(
            () => this.gameChat.messages,
            // a player sees the whole log; anyone else not started by the lobby sees nothing logged before they are first sent a state
            (participantId) => (this.playersById[participantId] ? 0 : this.gameChat.messages.length)
        );
        this.animations = new AnimationRecorder(this, buildAnimationDescriptors());
        this.pipeline = new GamePipeline();
        this.id = details.id;

        this.freeUndoLimit = details.undoMode === UndoMode.Request
            ? new PerGameUndoLimit(1)
            : new UnlimitedUndoLimit();

        this.owner = details.owner;
        this.started = false;
        this.statsUpdated = false;
        this.playStarted = false;
        this.createdAt = new Date();
        this.preUndoStateForError = null;
        this.undoConfirmationOpen = false;
        this._serializationFailure = false;
        this._lastAttackId = -1;
        this.playerHasBeenPrompted = new Map();

        this.scheduler = details.scheduler;
        this.preselectedFirstPlayerId = details.preselectedFirstPlayerId;
        this.onBo3SetForfeit = details.onBo3SetForfeit;

        // Debug flags, intended only for manual testing, and should always be false. Use the debug methods to temporarily flag these on.
        this._debug = { pipeline: false };
        // Experimental flags, intended only for manual testing. Use the enable methods to temporarily flag these on during tests.
        this._experimental = {};

        this.manualMode = false;
        this.format = details.format ?? SwuGameFormat.Premier;
        this.houseRules = details.houseRules ?? NoHouseRules;
        this.cardArtCatalogue = details.cardArtCatalogue ?? CardArtCatalogue.Empty;

        this.initializeCurrentlyResolving();

        this.state = {
            initialFirstPlayer: null,
            initiativePlayer: null,
            actionPhaseActivePlayer: null,
            roundNumber: 0,
            isInitiativeClaimed: false,
            counterClaimers: {},
            allCards: [],
            actionNumber: 0,
            winnerNames: [],
            lastGameEventId: 0,
            currentPhase: null,
            actionPhasePassStreak: null,
            gameEndsAtEndOfPhase: false,
            movedCards: []
        };

        this.tokenFactories = null;
        this.stateWatcherRegistrar = new StateWatcherRegistrar(this);
        this.cardDataGetter = details.cardDataGetter;
        this.playableCardTitles = Game.filterToLegalTitles(this.cardDataGetter.playableCardTitles, details.legalCardTitles);
        this.allNonLeaderCardTitles = Game.filterToLegalTitles(this.cardDataGetter.allNonLeaderCardTitles, details.legalCardTitles);

        this.statsTracker = new GameStatisticsLogger(this);

        this.initialiseTokens(this.cardDataGetter.tokenData);

        this.clientUIProperties = {};

        this.registerGlobalRulesListeners();

        const playerCount = getFormatPlayerCount(this.format);
        Contract.assertTrue(
            details.players.length >= playerCount.min && details.players.length <= playerCount.max,
            `A ${this.format} game must have ${playerCount.min === playerCount.max ? playerCount.min : `${playerCount.min}-${playerCount.max}`} players, received ${details.players.length}: ${details.players.map((player) => player.id).join(', ')}`
        );

        // The seat order is the order the players were given in, fixed for the whole game. Turns go clockwise, which is
        // this order (CR 11.2.3). Each player is a team of one, except in 2v2 Twin Suns, where teammates sit across.
        const teamIds = teamIdsBySeat(details.players.map((player) => player.id), this.format, details.teams);
        this.isTeamGame = !!details.teams;
        const seatOrder: Player[] = [];
        details.players.forEach((player, seatIndex) => {
            const newPlayer = new Player(
                player.id,
                player,
                this,
                details.useActionTimer ?? false,
                teamIds[seatIndex]
            );
            this.playersById[player.id] = newPlayer;
            seatOrder.push(newPlayer);
        });
        this.seatOrder = seatOrder;

        this.spaceArena = new SpaceArenaZone(this);
        this.groundArena = new GroundArenaZone(this);
        this.allArenas = new AllArenasZone(this, this.groundArena, this.spaceArena);

        this.setMaxListeners(0);
    }

    /** Keeps only the titles legal in this game's format, preserving order. With no legal set given, all titles are kept. */
    private static filterToLegalTitles(titles: string[], legalCardTitles?: ReadonlySet<string>): string[] {
        return legalCardTitles ? titles.filter((title) => legalCardTitles.has(title)) : titles;
    }

    /**
     * Reports errors from the game engine back to the router, optionally halting the game if the error is severe.
     */
    public reportError(error: Error, severity: GameErrorSeverity = GameErrorSeverity.Normal): void {
        // an error in a simulation is the simulation's (see simulate): it didn't happen in the game
        if (this.simulationErrors) {
            this.simulationErrors.push(error);
            return;
        }

        try {
            this._router.handleError(this, error, severity);
        } finally {
            // recorded after the router has handled it, so that a server error report built from the
            // history holds only the errors before this one (the report carries this one itself)
            this.recordError(error, severity);
        }
    }

    /**
     * Records an error so that bug and server error reports can show whether something already went wrong in this game.
     * Recording the same error object again (e.g. when it is rethrown after being reported) is a no-op.
     */
    public recordError(error: Error, severity: GameErrorSeverity = GameErrorSeverity.Normal): void {
        if (error != null && typeof error === 'object') {
            if (this.recordedErrorObjects.has(error)) {
                return;
            }
            this.recordedErrorObjects.add(error);
        }

        this.recordedErrorCount++;
        this.recordedErrors.push({
            timestamp: this.scheduler.currentDate().toISOString(),
            severity,
            message: error?.message ?? String(error),
            stack: error?.stack,
        });

        if (this.recordedErrors.length > Game.MaxRecordedErrors) {
            this.recordedErrors.shift();
        }
    }

    /** The most recent errors recorded in this game, oldest first */
    public getErrorHistory(): IGameErrorHistory {
        return {
            totalCount: this.recordedErrorCount,
            errors: [...this.recordedErrors],
        };
    }

    /**
     * Reports that game state serialization failed.
     * Sends an error report and cleans up the game, as the game is now in an invalid state.
     */
    public reportSerializationFailure(error: Error): never {
        if (this.simulationErrors) {
            this.simulationErrors.push(error);
            throw error;
        }

        // if we've already seen a serialization failure, we may be in an infinite loop while try to report it, so just throw
        if (this._serializationFailure) {
            this.recordError(error, GameErrorSeverity.SevereHaltGame);
            throw error;
        }

        this._serializationFailure = true;

        try {
            this._router.handleSerializationFailure(this, error);
        } finally {
            // recorded after the router has handled it, as in reportError, and before the lobby catches the rethrown
            // error and records it with the default severity (which is then a no-op for the same error object)
            this.recordError(error, GameErrorSeverity.SevereHaltGame);
        }

        // we won't reach here, this is just to make TS happy about the return type
        throw error;
    }

    /**
     * Adds a message to the in-game chat e.g 'Jadiel draws 1 card'
     */
    public addMessage(message: string, ...args: MsgArg[]): void {
        this.gameChat.addMessage(message, ...args);
    }

    /**
     * Adds a message to in-game chat with a graphical icon
     */
    public addAlert(type: AlertType, message: string, ...args: MsgArg[]): void {
        this.gameChat.addAlert(type, message, ...args);
    }

    public initializeCurrentlyResolving(): void {
        this.currentlyResolving = {
            abilityResolver: null,
            actionWindow: null,
            attack: null,
            eventWindow: null,
            openPrompt: null
        };
    }

    /**
     * Starts the participant's copy of the game log at entry `index`, with nothing sent yet: they are sent nothing logged
     * before it, and number the log from it, so that entry is their entry 0. A player's copy starts at 0. Anyone else's
     * starts here, or failing that at the end of the log the first time they are sent a state.
     */
    public startMessageLogAt(participantId: string, index: number): void {
        this.messageLogPositions.startAt(participantId, index);
    }

    /** The game log entries from `startIndex` up to `endIndex`, sent again on request, in the participant's numbering. */
    public getMessageRange(participantId: string, startIndex: number, endIndex: number): IParticipantMessageRange {
        return this.messageLogPositions.range(participantId, startIndex, endIndex);
    }

    /**
     * Returns gameChat log messages excluding player chat messages.
     */
    public getLogMessages(maxEntries: number = 100) {
        let filteredMessages = this.gameChat.messages.filter((messageEntry) => {
            const message = messageEntry.message;

            // Check if it's an alert message (these should be included)
            if (typeof message === 'object' && message !== null && 'alert' in message) {
                return true;
            }

            // We need this long check since the first element of message[0] can be String | String[] | object with type | []
            if (Array.isArray(message) && message.length > 0) {
                const firstElement = message[0];
                if (typeof firstElement === 'object' && firstElement && 'type' in firstElement && firstElement['type'] === 'playerChat') {
                    return false;
                }
            }
            return true;
        });

        if (maxEntries != null) {
            Contract.assertPositiveNonZero(maxEntries);
            filteredMessages = filteredMessages.slice(-maxEntries);
        }

        return filteredMessages;
    }

    /**
     * Checks whether a state viewer is a seated player rather than a spectator
     */
    public isPlayer(player: Player | AnonymousSpectator): player is Player {
        return player.constructor === Player;
    }

    /**
     * Checks whether a player is still in the game
     */
    public hasPlayerNotInactive(playerName: string): boolean {
        const player = this.playersById[playerName];
        if (!player) {
            return false;
        }

        return !player.left;
    }

    /**
     * Get all cards captured by a player's units and base
     */
    public getAllCapturedCards(player: Player) {
        const cardsCapturedByUnits = this
            .getArenaUnits({ condition: (card) => card.owner === player })
            .flatMap((card) => card.capturedUnits);

        return cardsCapturedByUnits.concat(player.base.capturedUnits);
    }

    /**
     * Get all players in the game
     */
    public getPlayers(): Player[] {
        return [...this.seatOrder];
    }

    /** Each team's players, in seat order, by team id. Outside 2v2 Twin Suns, each player is a team of one. */
    public getTeams(): Player[][] {
        const teams: Player[][] = [];
        for (const player of this.seatOrder) {
            (teams[player.teamId] ??= []).push(player);
        }
        return teams;
    }

    /** The players still in the game: every player but the eliminated ones, who can't be affected by abilities (CR 11.3.2) */
    public getRemainingPlayers(): Player[] {
        return this.getPlayers().filter((player) => !player.isEliminated);
    }

    /**
     * Returns the Player object for a name
     */
    public getPlayerByName(playerName: string): Player {
        const player = this.getPlayers().find((player) => player.name === playerName);
        if (player) {
            return player;
        }

        throw new Error(`Player with name ${playerName} not found`);
    }

    /**
     * Returns the Player object for an id
     */
    public getPlayerById(playerId: string): Player {
        Contract.assertHasProperty(this.playersById, playerId);

        const player = this.playersById[playerId];
        Contract.assertNotNullLike(player, `Player with id ${playerId} not found`);

        return player;
    }

    /**
     * Attach the lobby user object to a player. This preserves authentication
     * information needed for end-of-game stats updates after the user may have
     * been removed from the lobby.
     */
    public attachLobbyUser(playerId: string, lobbyUser: any): void {
        const player = this.getPlayerById(playerId);
        player.setLobbyUser(lobbyUser);
    }

    /**
     * Get all players with the first player at index 0
     */
    public getPlayersInInitiativeOrder(): Player[] {
        return this.initiativePlayer ? this.getPlayersInTurnOrder(this.initiativePlayer) : this.getPlayers();
    }

    /**
     * The players still in the game in player order: starting with the player who has the initiative, then clockwise
     * (CR 11.2.3). Cards that say "in player order" (Reveal Intentions, Lom Pyke) use it, and so do choices several
     * players make one after another (CR 7.1.4a), such as "each opponent chooses".
     */
    public getRemainingPlayersInPlayerOrder(): Player[] {
        return this.getPlayersInInitiativeOrder().filter((player) => !player.isEliminated);
    }

    /** Every player in clockwise turn order, starting with `firstPlayer` (CR 11.2.3). */
    public getPlayersInTurnOrder(firstPlayer: Player): Player[] {
        const firstIndex = this.seatOrder.indexOf(firstPlayer);
        Contract.assertTrue(firstIndex >= 0, `Player ${firstPlayer?.name} is not seated in this game`);
        return [...this.seatOrder.slice(firstIndex), ...this.seatOrder.slice(0, firstIndex)];
    }

    /** The next player clockwise after `player` (CR 11.2.3). With two players, this is their opponent. */
    public getNextPlayerInTurnOrder(player: Player): Player {
        return this.getPlayersInTurnOrder(player)[1];
    }

    public getActivePlayer(): Player | null {
        return this.currentPhase === PhaseName.Action ? this.actionPhaseActivePlayer : this.initiativePlayer;
    }

    /**
     * Gets a player other than the one passed (usually their opponent)
     */
    public getOtherPlayer(player: Player): Player | undefined {
        // TSTODO: callers (concede) need multiplayer handling once elimination exists
        const otherPlayers = this.getPlayers().filter((p) => p !== player);
        Contract.assertTrue(otherPlayers.length <= 1, `getOtherPlayer is ambiguous with ${this.getPlayers().length} players`);
        return otherPlayers[0];
    }

    public registerGlobalRulesListeners(): void {
        UnitPropertiesCard.registerRulesListeners(this);
    }

    /**
     * Checks who the next legal active player for the action phase should be and updates activePlayer. If none available, sets it to null.
     */
    public rotateActivePlayer(): void {
        Contract.assertTrue(this.currentPhase === PhaseName.Action, `rotateActivePlayer can only be called during the action phase, instead called during ${this.currentPhase}`);

        // the next player clockwise who is still taking actions this phase (CR 11.2.3)
        const nextPlayer = this.getPlayersInTurnOrder(this.actionPhaseActivePlayer)
            .slice(1)
            .find((player) => !player.passedActionPhase && !player.isEliminated);

        if (nextPlayer) {
            this.createEventAndOpenWindow(
                EventName.OnPassActionPhasePriority,
                null,
                { player: this.actionPhaseActivePlayer, actionWindow: this },
                TriggerHandlingMode.ResolvesTriggers,
                () => {
                    this.actionPhaseActivePlayer = nextPlayer;
                }
            );
        } else if (this.actionPhaseActivePlayer.passedActionPhase) {
            this.actionPhaseActivePlayer = null;
        }

        // by default, if every other player has passed for the phase and the active player has not, they remain the active player and play continues
    }

    public setRandomSeed(seed: string): void {
        this._randomGenerator.reseed(seed);
    }

    public getNextAttackId(): number {
        this._lastAttackId++;
        return this._lastAttackId;
    }

    /**
     * Returns the card with matching uuid from either players 'in play' area.
     */
    public findAnyCardInPlayByUuid(cardId: string) {
        return this.getPlayers().reduce<Card | null>(
            (card, player) => {
                if (card) {
                    return card;
                }
                return player.findCardInPlayByUuid(cardId);
            },
            null
        );
    }

    /**
     * Returns the card with matching uuid from anywhere in the game
     */
    public findAnyCardInAnyList(cardId: string) {
        return this.allCards.find((card) => card.uuid === cardId);
    }

    /**
     * Returns all cards from anywhere in the game matching the passed predicate
     */
    public findAnyCardsInAnyList(predicate: (card: Card) => boolean) {
        return this.allCards.filter(predicate);
    }

    /**
     * Where the card stands in the game's list of its cards ({@link allCards}), or -1 if it is not in it. The list holds each
     * player's cards, the first player's first (their deck in the order of their decklist, then their base and leader), then
     * the tokens in the order they were made, and a card keeps its place for the rest of the game.
     */
    public getCardListPosition(card: Card): number {
        return this.state.allCards.indexOf(card.getObjectId());
    }

    /**
     * Returns all cards which match the passed predicate from either players arenas
     */
    public findAnyCardsInPlay(predicate: (card: Card) => boolean = () => true) {
        return this.allArenas.getCards({ condition: predicate });
    }

    /**
     * Returns if a card is in play (units, upgrades, base, leader) that has the passed trait
     */
    public isTraitInPlay(trait: Trait | Trait[]): boolean {
        return this.getPlayers().some((player) => player.isTraitInPlay(trait));
    }

    public getArenaCards(filter: IAllArenasZoneCardFilterProperties = {}) {
        return this.allArenas.getCards(filter);
    }

    public getArenaUnits(filter: IAllArenasSpecificTypeCardFilterProperties = {}) {
        return this.allArenas.getUnitCards(filter);
    }

    public getArenaUpgrades(filter: IAllArenasSpecificTypeCardFilterProperties = {}) {
        return this.allArenas.getUpgradeCards(filter);
    }

    public hasSomeArenaCard(filter: IAllArenasZoneCardFilterProperties = {}): boolean {
        return this.allArenas.hasSomeCard(filter);
    }

    public hasSomeArenaUnit(filter: IAllArenasSpecificTypeCardFilterProperties = {}): boolean {
        return this.allArenas.hasSomeCard({ ...filter, type: WildcardCardType.Unit });
    }

    /**
     * Return the `Zone` object corresponding to the arena type
     */
    public getArena(arenaName: ZoneName.SpaceArena | ZoneName.GroundArena | WildcardZoneName.AnyArena) {
        switch (arenaName) {
            case ZoneName.GroundArena:
                return this.groundArena;
            case ZoneName.SpaceArena:
                return this.spaceArena;
            case WildcardZoneName.AnyArena:
                return this.allArenas;
            default:
                Contract.fail(`Unknown arena enum value: ${arenaName}`);
        }
    }

    public resetForNewTimepoint(): void {
        for (const player of this.getPlayers()) {
            player.hasResolvedAbilityThisTimepoint = false;
        }
    }

    public get resumeActionTimerAfterRollback(): boolean {
        return this._resumeActionTimerAfterRollback;
    }

    /**
     * Stops what this game has scheduled (its players' action timers), for a lobby that is done with it. Nothing a disposed
     * game scheduled acts afterwards.
     */
    public dispose(): void {
        this._disposed = true;
        for (const player of this.getPlayers()) {
            player.actionTimer.stop();
        }
    }

    public onGameTimerExpired(player: Player): null {
        if (this.isEnded || this._disposed) {
            // Stale timer fired after game already ended (e.g. for a previous game in a Bo3 set).
            // Skip to avoid spurious endGame / onBo3SetForfeit side effects on the wrong game.
            return null;
        }

        // Twin Suns: the player who ran out of time is eliminated, and the others play on
        if (formatUsesElimination(this.format)) {
            player.actionTimer.stop();
            this.addAlert(AlertType.Notification, '{0} is eliminated for running out of time.', player);
            this.eliminatePlayerLeavingGame(player);
            return null;
        }

        // a draw if the opponent was about to time out too; read before their timer is stopped, which would drop their turn time
        const opponentTimer = player.opponent.actionTimer;
        const isDraw = ByoyomiTimer.isTimeoutDraw(opponentTimer);

        opponentTimer.stop();
        this.addAlert(AlertType.Notification, 'Game ended due to {0} timing out.', player);

        if (isDraw) {
            // Both players nearly timed out - treat as draw, don't forfeit Bo3 set
            this.endGame([player, player.opponent], GameEndReason.Timeout);
        } else {
            // Single player timeout - forfeit Bo3 set if applicable
            if (this.onBo3SetForfeit) {
                this.onBo3SetForfeit(player.id, this);
            }
            this.endGame(player.opponent, GameEndReason.Timeout);
        }

        return null;
    }

    // TODO: parameter contract checks for this flow
    /**
     * This function is called from the client whenever a card is clicked
     */
    public cardClicked(sourcePlayerId: string, cardId: string): void {
        const player = this.getPlayerById(sourcePlayerId);

        if (!player) {
            return;
        }

        const card = this.findAnyCardInAnyList(cardId);

        if (!card) {
            return;
        }

        // Check to see if the current step in the pipeline is waiting for input
        this.pipeline.handleCardClicked(player, card);
    }

    /**
     * Check to see if a base (or both bases) has been destroyed
     */
    public checkWinCondition(): void {
        if (formatUsesElimination(this.format)) {
            this.checkEliminations();
            return;
        }

        const losingPlayers = this.getPlayers().filter((player) => player.base.damage >= player.base.getHp() || player.base.defeated);
        if (losingPlayers.length === 1) {
            this.endGame(losingPlayers[0].opponent, GameEndReason.GameRules);
        } else if (losingPlayers.length === 2) { // draw game
            this.endGame(losingPlayers, GameEndReason.GameRules);
        }
    }

    /**
     * Twin Suns: a player whose base has no remaining HP is eliminated (CR 11.3.1). After the first elimination the game
     * ends once the current phase ends (CR 12.7.1), or at once if fewer than two players remain.
     */
    private checkEliminations(): void {
        if (this.isTeamGame) {
            this.checkTeamBaseDefeats();
            return;
        }

        const eliminatedPlayers = this.getPlayers()
            .filter((player) => !player.isEliminated && (player.base.damage >= player.base.getHp() || player.base.defeated));
        if (eliminatedPlayers.length === 0) {
            return;
        }

        // the last player to damage a base eliminated its player (CR 12.6.2)
        const eliminators = new Map(eliminatedPlayers.map((player) => [player, player.base.lastDamagedBy]));

        for (const player of eliminatedPlayers) {
            this.eliminatePlayer(player);
        }

        // each eliminating player heals 5 damage from their own base, after the elimination resolves. Nobody heals for
        // eliminating themself, and an eliminated player can't be healed (CR 11.3.2, 12.6.2)
        for (const [eliminatedPlayer, eliminator] of eliminators) {
            if (eliminator && eliminator !== eliminatedPlayer && !eliminator.isEliminated) {
                this.queueSimpleStep(() => {
                    if (eliminator.isEliminated || this.isEnded) {
                        return;
                    }
                    this.addMessage('{0} heals 5 damage from their base for eliminating {1}', eliminator, eliminatedPlayer);
                    this.actions.heal({ amount: 5, target: eliminator.base })
                        .resolve(eliminator.base, this.getFrameworkContext(eliminator), TriggerHandlingMode.ResolvesTriggers);
                }, 'twinSunsEliminationHeal');
            }
        }

        this.state.gameEndsAtEndOfPhase = true;

        if (this.hasOneTeamLeft()) {
            this.endTwinSunsGame();
        } else {
            this.addMessage('The game will end at the end of this phase');
        }
    }

    /**
     * 2v2 Twin Suns: a defeated base doesn't eliminate its player, who plays on with their units, leaders, resources and
     * hand. The base stays defeated and can't be affected by abilities. The enemy who defeated it heals 5 damage from
     * their own base. A team whose bases are both defeated loses at once, and the game has no end-of-phase countdown
     * (RULES.md T9, T10).
     */
    private checkTeamBaseDefeats(): void {
        const defeatedNow = this.getRemainingPlayers()
            .filter((player) => !player.baseDefeated && (player.base.damage >= player.base.getHp() || player.base.defeated));
        if (defeatedNow.length === 0) {
            return;
        }

        // the last player to damage a base defeated it (CR 12.6.2)
        const defeaters = new Map(defeatedNow.map((player) => [player, player.base.lastDamagedBy]));
        for (const player of defeatedNow) {
            player.baseDefeated = true;
            this.addMessage('{0}\'s base has been defeated, and they play on', player);
        }

        if (this.endGameIfATeamIsOut()) {
            return;
        }

        // each enemy who defeated a base heals 5 damage from their own base, if it is still standing
        for (const [defeatedPlayer, defeater] of defeaters) {
            if (defeater && defeater.isOpponentOf(defeatedPlayer)) {
                this.queueSimpleStep(() => {
                    if (defeater.isOutOfTeamGame || this.isEnded) {
                        return;
                    }
                    this.addMessage('{0} heals 5 damage from their base for defeating {1}\'s base', defeater, defeatedPlayer);
                    this.actions.heal({ amount: 5, target: defeater.base })
                        .resolve(defeater.base, this.getFrameworkContext(defeater), TriggerHandlingMode.ResolvesTriggers);
                }, 'twinSunsBaseDefeatHeal');
            }
        }
    }

    /**
     * 2v2 Twin Suns: ends the game at once if a team is out, every player on it eliminated or with their base defeated.
     * The other team wins, or both share the victory if both are out at the same time (RULES.md T10).
     * @returns whether the game has ended
     */
    private endGameIfATeamIsOut(): boolean {
        const teams = this.getTeams();
        const teamsLeft = teams.filter((team) => !team.every((player) => player.isOutOfTeamGame));
        if (teamsLeft.length === teams.length) {
            return false;
        }

        this.endGame(teamsLeft.length > 0 ? teamsLeft.flat() : this.getPlayers(), GameEndReason.GameRules);
        return true;
    }

    /**
     * Removes an eliminated player from the game (CR 11.3). Cards they own leave play, and cards other players own in
     * their play area go to their owners' discard piles. Neither counts as being defeated or leaving play, so no
     * abilities trigger (11.3.1a). Units captured by a removed unit return to their owners' control, exhausted.
     */
    private eliminatePlayer(player: Player): void {
        player.isEliminated = true;
        player.passedActionPhase = true;
        this.addMessage('{0} has been eliminated', player);

        const removeFromPlay = (card: Card) => card.moveTo(ZoneName.OutsideTheGame);
        const sendToOwnersDiscard = (card: Card) => (card.isToken() ? removeFromPlay(card) : card.moveTo(ZoneName.Discard));

        for (const unit of this.getArenaUnits()) {
            const unitLeaves = unit.owner === player || unit.controller === player;

            for (const upgrade of [...unit.upgrades]) {
                if (!unitLeaves && upgrade.owner !== player) {
                    continue;
                }
                upgrade.unattach();
                if (upgrade.owner === player) {
                    removeFromPlay(upgrade);
                } else {
                    // TSTODO: another player's leader upgrade on a unit that leaves (leaders can't go to the discard pile)
                    sendToOwnersDiscard(upgrade);
                }
            }

            if (!unitLeaves) {
                continue;
            }

            for (const captured of [...unit.capturedUnits]) {
                if (captured.owner === player) {
                    removeFromPlay(captured);
                } else {
                    captured.moveTo(captured.defaultArena);
                    if (captured.controller !== captured.owner) {
                        captured.takeControl(captured.owner);
                    }
                    captured.exhaust();
                }
            }

            if (unit.owner === player) {
                removeFromPlay(unit);
            } else {
                sendToOwnersDiscard(unit);
            }
        }

        // resources: the player's own resources leave play, and any they owned in another player's resource zone too
        for (const resourceOwner of this.getPlayers()) {
            for (const resource of [...resourceOwner.resourceZone.cards]) {
                if (resource.owner === player) {
                    removeFromPlay(resource);
                } else if (resourceOwner === player) {
                    sendToOwnersDiscard(resource);
                }
            }
        }

        // leaders still on their leader side leave play, so their abilities stop. The base stays where it is, at 0 HP, as a
        // record of the elimination; the player and their base can no longer be affected by abilities (11.3.2).
        for (const leader of player.baseZone.leaders) {
            removeFromPlay(leader);
        }

        // the initiative counter goes back to the center, available (11.3.4)
        if (this.initiativePlayer === player && this.currentPhase === PhaseName.Action) {
            this.initiativePlayer = null;
            this.isInitiativeClaimed = false;
        }

        this.resolveGameState(true);
    }

    /** Called once each phase has ended: after an elimination, the game ends now (CR 12.7.1, 12.7.2). */
    public checkTwinSunsGameEndAtEndOfPhase(): void {
        if (this.state.gameEndsAtEndOfPhase && !this.isEnded) {
            this.endTwinSunsGame();
        }
    }

    /**
     * The remaining player(s) with the most HP left on their bases win, and tied players share the victory (CR 12.7.1,
     * 12.7.3). Each player is a team of one here: a 2v2 game ends instead when a team is out ({@link endGameIfATeamIsOut}).
     */
    private endTwinSunsGame(): void {
        if (this.getRemainingPlayers().length === 0) {
            // every remaining player was eliminated at the same time
            this.endGame(this.getPlayers(), GameEndReason.GameRules);
            return;
        }

        const teamsInGame = this.getTeams().filter((team) => team.some((player) => !player.isEliminated));
        const hpLeft = (team: Player[]) => team.reduce((sum, player) => sum + (player.isEliminated ? 0 : player.base.remainingHp), 0);
        const mostHp = Math.max(...teamsInGame.map(hpLeft));
        this.endGame(teamsInGame.filter((team) => hpLeft(team) === mostHp).flat(), GameEndReason.GameRules);
    }

    /**
     * Display message declaring victory for one player, and record stats for the game
     */
    public endGame(winnerPlayers: Player[] | Player, reasonCode: GameEndReason): void {
        this.gameEndReason = reasonCode;

        if (this.isEnded) {
            // A winner has already been determined. This means the players have chosen to continue playing after game end. Do not trigger the game end again.
            return;
        }

        for (const player of this.getPlayers()) {
            player.actionTimer.stop();

            this.snapshotManager.setRequiresConfirmationToRollbackCurrentSnapshot(player.id);
        }

        /**
         * TODO we currently set the winner here as to send the winner via gameState.
         * TODO this will likely change when we decide on how the popup will look like separately
         * TODO from the preference popup
         */
        const winners = Helpers.asArray(winnerPlayers);
        if (this.isTeamGame && winners.length > 1 && winners.every((winner) => winner.isTeammateOf(winners[0]) || winner === winners[0])) {
            // one team won (2v2 Twin Suns, RULES.md T10)
            winners.forEach((w) => this.state.winnerNames.push(w.name));
            this.addMessage('{0} win the game as a team', winners);
        } else if (winners.length > 1) {
            winners.forEach((w) => this.state.winnerNames.push(w.name));
            if (formatUsesElimination(this.format)) {
                this.addMessage('{0} share the victory', winners);
            } else {
                this.addMessage('The game ends in a draw');
            }
        } else {
            this.state.winnerNames.push(winners[0].name);
            this.addMessage('{0} has won the game', winners[0]);
        }
        this.finishedAt = new Date();
        if (this.simulationErrors) {
            // a game that ends in a simulation (see simulate) hasn't ended: nobody is told. Play stops there, as at the
            // end of a game in a test, rather than run on with nothing left to prompt anyone
            this.queueStep(new GameOverPrompt(this));
            return;
        }
        this._router.handleGameEnd(this);
        // TODO Tests failed since this._router doesn't exist for them we use an if statement to unblock.
        // TODO maybe later on we could have a check here if the environment test?
        if (typeof this._router.sendGameState === 'function') {
            this._router.sendGameState(this);
        } else {
            this.queueStep(new GameOverPrompt(this));
        }
    }

    /**
     * Push game state to players in response to a timer-driven state change
     * (e.g. byoyomi turn timer expired and we transitioned to the main timer).
     * No-op if the game has ended — timers should not drive updates after end-of-game,
     * which can otherwise cause stale state pushes from a prior game in a Bo3 set.
     */
    public sendTimerUpdatedGameStateToPlayers() {
        if (this.isEnded || this._disposed) {
            return;
        }
        if (typeof this._router?.sendGameState === 'function') {
            this._router.sendGameState(this);
        }
    }

    /**
     * Changes a Player variable and displays a message in chat
     */
    public changeStat(playerId: string, stat: string, value: number): void {
        const player = this.getPlayerById(playerId);
        if (!player) {
            return;
        }

        const target: any = player;

        target[stat] += value;

        if (target[stat] < 0) {
            target[stat] = 0;
        } else {
            this.addMessage('{0} sets {1} to {2} ({3})', player, stat, target[stat], (value > 0 ? '+' : '') + value);
        }
    }

    /**
     * This function is called by the client every time a player enters a chat message
     */
    public chat(playerId: string, message: string): void {
        const player = this.getPlayerById(playerId);

        if (!player) {
            return;
        }

        this.gameChat.addChatMessage(player, message);
    }

    /**
     * 2v2 Twin Suns: a message to the player's team chat, which only they and their teammate see (RULES.md T12). Like the
     * table chat, it is not game state, so undo leaves it as it is.
     */
    public teamChat(playerId: string, message: string): void {
        const player = this.getPlayerById(playerId);

        if (!player || !this.isTeamGame) {
            return;
        }

        this.teamChatOf(player).addChatMessage(player, message);
    }

    /** 2v2 Twin Suns: the chat of the player's team, created with its first message */
    private teamChatOf(player: Player): GameChat {
        let chat = this.teamChats.get(player.teamId);
        if (!chat) {
            chat = new GameChat(() => undefined);
            this.teamChats.set(player.teamId, chat);
        }
        return chat;
    }

    /**
     * This is called by the client when a player clicks 'Concede'
     */
    public concede(playerId: string): void {
        const player = this.getPlayerById(playerId);

        if (!player) {
            return;
        }

        this.addMessage('{0} concedes the game', player);

        // Twin Suns: a player who concedes is eliminated (nobody heals for it), and the game ends at the end of the phase
        if (formatUsesElimination(this.format)) {
            this.eliminatePlayerLeavingGame(player);
            return;
        }

        const otherPlayer = this.getOtherPlayer(player);

        if (otherPlayer) {
            this.endGame(otherPlayer, GameEndReason.Concede);
        }
    }

    /**
     * Twin Suns: eliminates a player who leaves the game without their base being destroyed (conceding or running out of
     * time). Nobody heals for it, and the game ends at the end of the phase, or now if fewer than two players remain.
     */
    public eliminatePlayerLeavingGame(player: Player): void {
        if (player.isEliminated || this.isEnded) {
            return;
        }

        this.eliminatePlayer(player);

        // 2v2 Twin Suns: the teammate plays on alone, and the team is out once their base is defeated too (RULES.md T10)
        if (this.isTeamGame) {
            this.endGameIfATeamIsOut();
            return;
        }

        this.state.gameEndsAtEndOfPhase = true;
        if (this.hasOneTeamLeft()) {
            this.endTwinSunsGame();
        }
    }

    /**
     * Whether fewer than two players are still in the game: the game then ends at once (CR 12.7.1). A 2v2 game ends
     * instead when a team is out ({@link endGameIfATeamIsOut}).
     */
    private hasOneTeamLeft(): boolean {
        return new Set(this.getRemainingPlayers().map((player) => player.teamId)).size < 2;
    }

    public selectDeck(playerId: string, deck: Deck): void {
        const player = this.getPlayerById(playerId);
        if (player) {
            player.selectDeck(deck);
        }
    }

    /**
     * Called when a player clicks Shuffle Deck on the deck menu in the client
     */
    public shuffleDeck(playerId: string): void {
        const player = this.getPlayerById(playerId);
        if (player) {
            player.shuffleDeck();
        }
    }

    public getCurrentOpenPrompt(): UiPrompt | null | undefined {
        return this.currentlyResolving.openPrompt;
    }

    public setCurrentOpenPrompt(currentPrompt: UiPrompt | null): void {
        if (currentPrompt) {
            for (const player of this.getPlayers()) {
                if (currentPrompt.activeCondition(player)) {
                    this.playerHasBeenPrompted.set(player.id, true);
                }
            }
        }

        this.currentlyResolving.openPrompt = currentPrompt;
    }

    public resetPromptedPlayersTracking(): void {
        this.playerHasBeenPrompted.clear();
    }

    public hasBeenPrompted(player: Player): boolean {
        return !!this.playerHasBeenPrompted.get(player.id);
    }

    /**
     * Prompts a player with a multiple choice menu
     */
    public promptWithMenu(player: Player, contextObj: any, properties: any): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new MenuPrompt(this, player, contextObj, properties));
    }

    /**
     * Prompts a player with a handler-based menu
     */
    public promptWithHandlerMenu(player: Player, properties: any): void {
        Contract.assertNotNullLike(player);

        if (properties.multiSelect) {
            this.queueStep(new HandlerMenuMultipleSelectionPrompt(this, player, properties));
        } else {
            this.queueStep(new HandlerMenuPrompt(this, player, properties));
        }
    }

    /**
     * Prompts a player to resolve or decline a single optional triggered ability, rendering its source
     * card as the Trigger button.
     */
    public promptWithOptionalTrigger(player: Player, properties: IOptionalTriggerPromptProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new OptionalTriggerPrompt(this, player, properties));
    }

    /**
     * Prompts a player to choose one of a clicked card's available actions, rendering each action as a card button.
     */
    public promptWithActionSelection(player: Player, properties: IActionSelectionPromptProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new ActionSelectionPrompt(this, player, properties));
    }

    /**
     * Prompts a player to choose one of a modal ability's options, rendering each option as a card button.
     */
    public promptWithModalEffectSelection(player: Player, properties: IModalEffectSelectionPromptProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new ModalEffectSelectionPrompt(this, player, properties));
    }

    public promptDisplayCardsWithButtons(player: Player, properties: IDisplayCardsWithButtonsPromptProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new DisplayCardsWithButtonsPrompt(this, player, properties));
    }

    public promptDisplayCardsForSelection(player: Player, properties: IDisplayCardsSelectProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new DisplayCardsForSelectionPrompt(this, player, properties));
    }

    public promptDisplayCardsBasic(player: Player, properties: IDisplayCardsBasicPromptProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new DisplayCardsBasicPrompt(this, player, properties));
    }

    /**
     * Prompts a player with a brief, skippable pause used to mask hidden information (e.g. when
     * an optional effect that depends on secret cards can't be performed). The wait duration and
     * skip control are driven entirely by the client so the engine remains deterministic.
     */
    public promptForPassDelay(player: Player, properties: IPassDelayPromptProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new PassDelayPrompt(this, player, properties));
    }

    /**
     * Prompts a player with a menu for selecting a string from a list of options
     */
    public promptWithDropdownListMenu(player: Player, properties: IDropdownListPromptProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new DropdownListPrompt(this, player, properties));
    }

    /**
     * Prompts a player with a bounded number input
     */
    public promptWithNumberMenu(player: Player, properties: INumberPromptProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new NumberPrompt(this, player, properties));
    }

    /**
     * Prompts a player to click a card
     */
    public promptForSelect(player: Player, properties: ISelectCardPromptProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new SelectCardPrompt(this, player, properties));
    }

    /**
     * Prompt for distributing healing or damage among target cards.
     * Response data must be returned via {@link Game.statefulPromptResults}.
     */
    public promptDistributeAmongTargets(player: Player, properties: IDistributeAmongTargetsPromptProperties): void {
        Contract.assertNotNullLike(player);

        this.queueStep(new DistributeAmongTargetsPrompt(this, player, properties));
    }

    /**
     * This function is called by the client whenever a player clicks a button in a prompt
     */
    public menuButton(playerId: string, arg: string, uuid: string, method: string): boolean {
        const player = this.getPlayerById(playerId);

        // check to see if the current step in the pipeline is waiting for input
        return this.pipeline.handleMenuCommand(player, arg, uuid, method);
    }

    /**
     * This function is called by the client whenever a player clicks a "per card" button
     * in a prompt (e.g. Inferno Four prompt). See {@link DisplayCardsWithButtonsPrompt}.
     */
    public perCardMenuButton(playerId: string, arg: string, cardUuid: string, uuid: string, method: string): boolean {
        const player = this.getPlayerById(playerId);

        // check to see if the current step in the pipeline is waiting for input
        return this.pipeline.handlePerCardMenuCommand(player, arg, cardUuid, uuid, method);
    }

    /**
     * Gets the results of a "stateful" prompt from the frontend. This is for more
     * involved prompts such as distributing damage / healing that require the frontend
     * to gather some state and send back, instead of just individual clicks.
     */
    public statefulPromptResults(playerId: string, result: IStatefulPromptResults, uuid: string): boolean {
        const player = this.getPlayerById(playerId);

        // check to see if the current step in the pipeline is waiting for input
        return this.pipeline.handleStatefulPromptResults(player, result, uuid);
    }

    /**
     * This function is called by the client when a player clicks an action window
     * toggle in the settings menu
     */
    public togglePromptedActionWindow(playerId: string, windowName: string, toggle: boolean): void {
        const player = this.getPlayerById(playerId);
        if (!player) {
            return;
        }

        player.promptedActionWindows[windowName] = toggle;
    }

    /**
     * This function is called by the client when a player clicks an option setting
     * toggle in the settings menu
     */
    public toggleOptionSetting(playerId: string, settingName: PlayerOptionSetting, toggle: boolean): void {
        const player = this.getPlayerById(playerId);
        if (!player) {
            return;
        }

        player.optionSettings[settingName] = toggle;
    }

    public toggleManualMode(_playerName: string): void {
        // this.chatCommands.manual(playerName);
    }

    /**
     * Sets up Player objects, creates allCards, starts the game pipeline
     */
    public async initialiseAsync(): Promise<void> {
        await Promise.all(this.getPlayers().map((player) => player.initialiseAsync()));

        this.state.allCards = this.getPlayers().reduce<GameObjectId<Card>[]>(
            (cards, player) => {
                return cards.concat(player.decklist.allCards);
            },
            []
        );

        this.started = true;
        this.resolveGameState(true);
        this.initializePipelineForSetup();

        this.playStarted = true;
        this.startedAt = new Date();

        this.continue();
    }

    /**
     * Initializes the pipeline for the game setup.
     * Accepts a parameter indicating whether this operation is due to a rollback, and if so, to what point in the setup.
     */
    public initializePipelineForSetup(rollbackEntryPoint: RollbackSetupEntryPoint | null = null): void {
        let setupPhaseInitializeMode: PhaseInitializeMode;

        switch (rollbackEntryPoint) {
            case RollbackSetupEntryPoint.StartOfSetupPhase:
                setupPhaseInitializeMode = PhaseInitializeMode.RollbackToStartOfPhase;
                break;
            case RollbackSetupEntryPoint.WithinSetupPhase:
                setupPhaseInitializeMode = PhaseInitializeMode.RollbackToWithinPhase;
                break;
            case null:
                setupPhaseInitializeMode = PhaseInitializeMode.Normal;
                break;
            default:
                Contract.fail(`Unknown rollback entry point: ${rollbackEntryPoint}`);
        }

        const setupPhaseStep = [
            new SetupPhase(this, this.snapshotManager, setupPhaseInitializeMode)
        ];

        this.pipeline.initialise([
            ...setupPhaseStep,
            new SimpleStep(this, () => this.beginRound(), 'beginRound')
        ]);
    }

    /**
     * Adds each of the game's main phases to the pipeline
     */
    public beginRound(): void {
        this.roundNumber++;
        this.actionPhaseActivePlayer = this.initiativePlayer;
        this.initializePipelineForRound();
    }

    /**
     * Initializes the pipeline for a new game round.
     * Accepts a parameter indicating whether this operation is due to a rollback, and if so, to what point in the round.
     */
    public initializePipelineForRound(rollbackEntryPoint: RollbackRoundEntryPoint | null = null): void {
        const isRollback = rollbackEntryPoint != null;

        const roundStartStep: IStep[] = [];
        if (!isRollback || rollbackEntryPoint === RollbackRoundEntryPoint.StartOfActionPhase) {
            roundStartStep.push(new SimpleStep(
                this, () => this.createEventAndOpenWindow(EventName.OnBeginRound, null, {}, TriggerHandlingMode.ResolvesTriggers), 'beginRound'
            ));
        }

        const actionPhaseSteps = this.buildActionPhaseSteps(rollbackEntryPoint);
        const regroupPhaseSteps = this.buildRegroupPhaseSteps(rollbackEntryPoint);

        this.pipeline.initialise([
            ...roundStartStep,
            ...actionPhaseSteps,
            ...regroupPhaseSteps,
            new SimpleStep(this, () => this.roundEnded(), 'roundEnded'),
            new SimpleStep(this, () => this.beginRound(), 'beginRound')
        ]);
    }

    /**
     * Initializes the action phase step in the pipeline.
     */
    private buildActionPhaseSteps(rollbackEntryPoint: RollbackRoundEntryPoint | null = null): IStep[] {
        if (
            rollbackEntryPoint === RollbackRoundEntryPoint.StartOfRegroupPhase ||
            rollbackEntryPoint === RollbackRoundEntryPoint.WithinRegroupPhase ||
            rollbackEntryPoint === RollbackRoundEntryPoint.EndOfRegroupPhase
        ) {
            return [];
        }

        let actionInitializeMode: PhaseInitializeMode;
        switch (rollbackEntryPoint) {
            case RollbackRoundEntryPoint.StartOfActionPhase:
                actionInitializeMode = PhaseInitializeMode.RollbackToStartOfPhase;
                break;
            case RollbackRoundEntryPoint.WithinActionPhase:
                actionInitializeMode = PhaseInitializeMode.RollbackToWithinPhase;
                break;
            case RollbackRoundEntryPoint.EndOfActionPhase:
                actionInitializeMode = PhaseInitializeMode.RollbackToEndOfPhase;
                break;
            case null:
                actionInitializeMode = PhaseInitializeMode.Normal;
                break;
            default:
                Contract.fail(`Unknown or invalid rollback entry point for action phase: ${rollbackEntryPoint}`);
        }

        return [
            new ActionPhase(this, () => this.getNextActionNumber(), this._snapshotManager, actionInitializeMode)
        ];
    }

    /**
     * Initializes the regroup phase step in the pipeline.
     */
    private buildRegroupPhaseSteps(rollbackEntryPoint: RollbackRoundEntryPoint | null = null): IStep[] {
        let regroupInitializeMode: PhaseInitializeMode;
        switch (rollbackEntryPoint) {
            case RollbackRoundEntryPoint.StartOfRegroupPhase:
                regroupInitializeMode = PhaseInitializeMode.RollbackToStartOfPhase;
                break;
            case RollbackRoundEntryPoint.WithinRegroupPhase:
                regroupInitializeMode = PhaseInitializeMode.RollbackToWithinPhase;
                break;
            case RollbackRoundEntryPoint.EndOfRegroupPhase:
                regroupInitializeMode = PhaseInitializeMode.RollbackToEndOfPhase;
                break;
            case RollbackRoundEntryPoint.StartOfActionPhase:
            case RollbackRoundEntryPoint.WithinActionPhase:
            case RollbackRoundEntryPoint.EndOfActionPhase:
            case null:
                regroupInitializeMode = PhaseInitializeMode.Normal;
                break;
            default:
                Contract.fail(`Unknown rollback entry point for regroup phase: ${rollbackEntryPoint}`);
        }

        const additionalRegroupPhaseEffects: AdditionalPhaseEffect[] = this.getPlayers()
            .flatMap((p) => p.getOngoingEffectValues(EffectName.AdditionalPhase))
            .filter((value) => value.phase === PhaseName.Regroup);

        // If any additional regroup phases have started, we shouldn't create the main regroup phase again
        if (additionalRegroupPhaseEffects.some((effect) => effect.hasStartedPhaseThisRound(this.roundNumber))) {
            return [
                new SimpleStep(this, () => this.checkCreateAdditionalRegroupPhases(regroupInitializeMode), 'checkCreateAdditionalRegroupPhases')
            ];
        }

        return [
            new RegroupPhase(this, this._snapshotManager, regroupInitializeMode),
            // All phases except for the first should use Normal initialize mode
            new SimpleStep(this, () => this.checkCreateAdditionalRegroupPhases(PhaseInitializeMode.Normal), 'checkCreateAdditionalRegroupPhases')
        ];
    }

    /**
     * Creates additional regroup phases as needed based on ongoing effects.
     */
    private checkCreateAdditionalRegroupPhases(regroupInitializeMode: PhaseInitializeMode): void {
        const additionalRegroupPhaseEffects: AdditionalPhaseEffect[] = this.getPlayers()
            .flatMap((p) => p.getOngoingEffectValues(EffectName.AdditionalPhase))
            .filter((value) =>
                value.phase === PhaseName.Regroup &&
                // Skip if this effect has completed an additional phase this round
                // This can happen if we're rebuilding the pipeline after a rollback
                !value.hasEndedPhaseThisRound(this.roundNumber)
            );

        let usedInitializeMode = false;

        // Create additional regroup phase steps per ongoing effect
        for (const effect of additionalRegroupPhaseEffects) {
            const regroupPhase = new RegroupPhase(
                this,
                this._snapshotManager,
                usedInitializeMode  // All initialize modes after the first should be Normal
                    ? PhaseInitializeMode.Normal
                    : regroupInitializeMode,
                effect
            );

            this.pipeline.queueStep(regroupPhase);
            usedInitializeMode = true;
        }
    }

    private roundEnded(): void {
        // a game that has ended is not timed, so it gives no time back; an undo back before its end lets the grant happen
        if (!this.isEnded) {
            for (const player of this.getPlayers()) {
                player.actionTimer.grantRoundEndMainTime(this.roundNumber);
            }
        }

        this.createEventAndOpenWindow(EventName.OnRoundEnded, null, {}, TriggerHandlingMode.ResolvesTriggers);

        // at end of round, any tokens (except the Force tokens) in outsideTheGameZone are removed completely
        for (const player of this.getPlayers()) {
            for (const token of player.outsideTheGameZone.cards.filter((card) => card.isToken() && !card.isForceToken())) {
                this.removeTokenFromPlay(token as ITokenCard);
            }
        }
    }

    private getNextActionNumber(): number {
        this.actionNumber++;
        return this.actionNumber;
    }

    public claimCounter(player: Player, counterType: ClaimCounterType): void {
        new ClaimCounterSystem({ counterType }).resolve(
            player,
            this.getFrameworkContext(player),
            TriggerHandlingMode.ResolvesTriggers
        );
    }

    /**
     * Adds a step to the pipeline queue
     */
    public queueStep<TStep extends IStep>(step: TStep): TStep {
        this.pipeline.queueStep(step);
        return step;
    }

    /**
     * Creates a step which calls a handler function
     */
    public queueSimpleStep(handler: () => void, stepName: string): void {
        this.pipeline.queueStep(new SimpleStep(this, handler, stepName));
    }

    /**
     * Resolves a card ability
     */
    public resolveAbility(context: AbilityContext, ignoredRequirements: string[] = [], canCancel?: boolean, preResolvedOptional?: PreResolvedOptionalChoice): AbilityResolver {
        const resolver = new AbilityResolver(this, context, false, canCancel, null, ignoredRequirements, preResolvedOptional);
        this.queueStep(resolver);
        return resolver;
    }

    /**
     * Creates a game GameEvent, and opens a window for it.
     */
    public createEventAndOpenWindow(
        eventName: EventName,
        context: AbilityContext | null = null,
        params: Record<string, any> = {},
        triggerHandlingMode: TriggerHandlingMode = TriggerHandlingMode.PassesTriggersToParentWindow,
        handler: (event: GameEvent) => void = () => undefined
    ): GameEvent {
        const event = new GameEvent(eventName, context ?? this.getFrameworkContext(), params, handler);
        this.openEventWindow([event], triggerHandlingMode);
        return event;
    }

    /**
     * Directly emits an event to all listeners (does NOT open an event window)
     */
    public emitEvent(eventName: EventName, context: AbilityContext | null = null, params: Record<string, any> = {}): void {
        const event = new GameEvent(eventName, context ?? this.getFrameworkContext(), params);
        this.emit(event.name, event);
    }

    /**
     * Creates an EventWindow which will open windows for each kind of triggered
     * ability which can respond any passed events, and execute their handlers.
     */
    public openEventWindow(
        events: GameEvent | GameEvent[],
        triggerHandlingMode: TriggerHandlingMode = TriggerHandlingMode.PassesTriggersToParentWindow,
        subwindowEventHandlingMode: SubwindowEventHandlingMode = SubwindowEventHandlingMode.ResolvesSubwindowEvents
    ): EventWindow {
        if (!Array.isArray(events)) {
            events = [events];
        }
        return this.queueStep(new EventWindow(this, events, triggerHandlingMode, subwindowEventHandlingMode));
    }

    /**
     * Creates a "sub-window" for events which will have priority resolution and
     * be resolved immediately after the currently resolving set of events, preceding
     * the next steps of any ability being resolved.
     *
     * Typically used for defeat events.
     */
    public addSubwindowEvents(events: GameEvent | GameEvent[]): void {
        this.currentEventWindow.addSubwindowEvents(events);
    }

    public getFrameworkContext(player: Player | null = null): AbilityContext {
        return new AbilityContext({ game: this, player: player });
    }

    public reconnect(socket: any, playerName: string): void {
        const player = this.getPlayerByName(playerName);
        if (!player) {
            return;
        }

        player.id = socket.id;
        player.socket = socket;
        player.disconnected = false;

        this.addMessage('{0} has reconnected', player);
    }

    public removeCostAdjusterFromAll(costAdjuster: CostAdjuster): void {
        for (const player of this.getPlayers()) {
            player.removeCostAdjuster(costAdjuster);
        }
    }

    /** Goes through the list of cards moved during event resolution and does a uniqueness rule check for each */
    public checkUniqueRule(): void {
        const checkedCards: Card[] = [];

        for (const movedCard of this.state.movedCards.map((id) => this.getFromId(id))) {
            if (movedCard.unique && movedCard.canBeInPlay() && movedCard.isInPlay()) {
                const existingCard = checkedCards.find((otherCard) =>
                    otherCard.title === movedCard.title &&
                    otherCard.subtitle === movedCard.subtitle &&
                    otherCard.controller === movedCard.controller
                );

                if (!existingCard) {
                    checkedCards.push(movedCard);
                    movedCard.checkUnique();
                }
            }
        }
    }

    public resolveGameState(hasChanged = false, events: GameEvent[] = [], triggeredDelayedEffects: OngoingEffect<any>[] = []): void {
        // first go through and enable / disabled abilities for cards that have been moved in or out of the arena
        for (const movedCard of this.state.movedCards.map((id) => this.getFromId(id))) {
            movedCard.resolveAbilitiesForNewZone();
        }
        this.state.movedCards = [];

        if (events.length > 0) {
            // check for any delayed effects which need to fire
            this.ongoingEffectEngine.checkDelayedEffects(events, triggeredDelayedEffects);
        }

        // check for a game state change (recalculating attack stats if necessary)
        if (
            this.ongoingEffectEngine.resolveEffects(hasChanged) || hasChanged
        ) {
            this.checkWinCondition();
            // if the state has changed, check for:

            // - any defeated units
            for (const card of this.getArenaUnits()) {
                card.checkDefeatedByOngoingEffect();
            }
        }
    }

    public continue(): void {
        this.pipeline.continue(this);
    }

    /**
     * Receives data for the token cards and builds a factory method for each type
     */
    private initialiseTokens(tokenCardsData: ITokenCardsData): void {
        this.checkTokenDataProvided(TokenUpgradeName, tokenCardsData);
        this.checkTokenDataProvided(TokenUnitName, tokenCardsData);
        this.checkTokenDataProvided(TokenCardName, tokenCardsData);

        this.tokenFactories = {};

        for (const [tokenName, cardData] of Object.entries(tokenCardsData)) {
            const tokenConstructor = cards.get(cardData.id);

            Contract.assertNotNullLike(tokenConstructor, `Token card data for ${tokenName} contained unknown id '${cardData.id}'`);

            this.tokenFactories[tokenName] = (player, additionalProperties) => new tokenConstructor(player, cardData, additionalProperties);
        }
    }

    private checkTokenDataProvided(tokenTypeNames: Record<string, string>, tokenCardsData: ITokenCardsData): void {
        for (const tokenName of Object.values(tokenTypeNames)) {
            if (!(tokenName in tokenCardsData)) {
                throw new Error(`Token type '${tokenName}' was not included in token data for game initialization`);
            }
        }
    }

    /**
     * Creates a new token in an out of play zone owned by the player and
     * adds it to all relevant card lists
     */
    public generateToken(player: Player, tokenName: TokenName, additionalProperties: any = null): Card {
        const token: ITokenCard = this.tokenFactories[tokenName](player, additionalProperties);

        this.state.allCards.push(token.getObjectId());
        player.decklist.tokens.push(token.getObjectId());
        player.decklist.allCards.push(token.getObjectId());
        player.outsideTheGameZone.addCard(token);
        token.initializeZone(player.outsideTheGameZone);
        this.chooseCardArt(token, player);

        return token;
    }

    /**
     * Picks the art a new card shows, for the player whose deck it is or who made the token: once, so the card keeps it all
     * game. Undo leaves it be, as it does the rest of a card's printed data.
     */
    public chooseCardArt(card: Card, player: Player): void {
        card.art = this.cardArtCatalogue.pickArt(card.id, player.user.cardArt ?? CardArtChoice.Standard, this.cardArtRandom);
    }

    /**
     * Removes a token from all relevant card lists, including its zone
     */
    public removeTokenFromPlay(token: ITokenCard): void {
        Contract.assertEqual(token.zoneName, ZoneName.OutsideTheGame,
            `Tokens must be moved to zone ${ZoneName.OutsideTheGame} before removing from play, instead found token at ${token.zoneName}`
        );

        token.removeFromGame();
    }

    /**
     * Registers that a card has been moved to a different zone and therefore requires updating in the
     * next call to resolveGameState
     */
    public registerMovedCard(card: Card): void {
        this.state.movedCards.push(card.getObjectId());
    }

    public filterCardFromList(removeCard: Card, list: GameObjectId<Card>[]): void {
        const indexes: number[] = [];

        for (let i = list.length - 1; i >= 0; i--) {
            const cardId = list[i];
            if (cardId === removeCard.uuid) {
                indexes.push(i);
            }
        }

        for (const index of indexes) {
            list.splice(index, 1);
        }
    }

    public getFromId<T extends GameObjectBase>(gameObjectId: GameObjectId<T>): T | null {
        return this.gameObjectManager.get(gameObjectId);
    }

    /**
     * @deprecated Avoid using this outside of advanced scenarios. This cannot enforce type safety unlike `getFromId` and may result in runtime errors if used incorrectly.
     */
    public getFromUuidUnsafe<T extends GameObjectBase>(uuid: GameObjectId): T | null {
        return this.gameObjectManager.getUnsafe(uuid);
    }

    public getNextGameEventId(): number {
        this.state.lastGameEventId += 1;
        return this.state.lastGameEventId;
    }

    /**
     * The cards now revealed in their controller's resources to be played using Plot off a leader deploy, each with
     * where it stands. Read from the trigger windows now open, so there is nothing to clear when one finishes or is undone.
     */
    public getPlotRevealStatuses(): Map<Card, PlotRevealStatus> {
        const statuses = new Map<Card, PlotRevealStatus>();

        for (const step of this.pipeline.allSteps()) {
            if (step instanceof TriggeredAbilityWindow) {
                step.plotRevealStatuses.forEach((status, card) => statuses.set(card, status));
            }
        }

        return statuses;
    }

    /**
     * Returns the serialized game state for a specific player/spectator.
     * Sends each player/spectator the game log entries they have not been sent yet, in their own numbering of the log
     * (see {@link startMessageLogAt}).
     */
    /**
     * The game as `notInactivePlayerId` sees it: a player, or anyone else as a spectator. `revealHiddenCards` shows a
     * spectator the cards only their owners see (hands, resources): for the person watching a development game of bots.
     */
    public getState(notInactivePlayerId: string, revealHiddenCards = false) {
        const messages = this.messageLogPositions.unsentFor(notInactivePlayerId);
        try {
            const activePlayer = this.playersById[notInactivePlayerId] || new AnonymousSpectator(revealHiddenCards);

            if (this._serializationFailure) {
                return {
                    newMessages: [`A severe server error has occurred and made this game unplayable. This incident has been reported to the dev team. Please feel free to reach out in the Karabast discord to provide additional details so we can resolve this faster (game id ${this.id}).`],
                    messageOffset: messages.messageOffset,
                    totalMessages: messages.messageOffset + 1,
                    playerUpdate: activePlayer.name,
                    id: this.id,
                    owner: this.owner,
                    players: {},
                    phase: this.currentPhase,
                    initiativeClaimed: this.isInitiativeClaimed,
                    clientUIProperties: {},
                    spectators: {},
                    winners: [],
                    ongoingEffects: [],
                };
            }

            const playerState: Record<string, any> = {};
            if (this.started) {
                for (const player of this.getPlayers()) {
                    playerState[player.id] = player.getStateSummary(activePlayer);
                }

                const ongoingEffects = this.ongoingEffectEngine.summarizeOngoingEffectsForState(this.isPlayer(activePlayer) ? activePlayer : null);

                const gameState = {
                    playerUpdate: activePlayer.name,
                    id: this.id,
                    manualMode: this.manualMode,
                    owner: this.owner,
                    players: playerState,
                    // with more than two players the client lays out opponents by seat (clockwise turn order); a 1v1 state is unchanged
                    seatOrder: this.getPlayers().length > 2 ? this.getPlayers().map((player) => player.id) : undefined,
                    // in 2v2 Twin Suns, each team's player ids; omitted in a game without teams, so its state is unchanged
                    teams: this.isTeamGame ? this.getTeams().map((team) => team.map((player) => player.id)) : undefined,
                    // in 2v2 Twin Suns, the messages of the player's team chat, which only the team sees
                    teamChat: this.isTeamGame && this.isPlayer(activePlayer) ? this.teamChatOf(activePlayer).messages : undefined,
                    phase: this.currentPhase,
                    newMessages: messages.newMessages,
                    messageOffset: messages.messageOffset,
                    totalMessages: messages.totalMessages,
                    initiativeClaimed: this.isInitiativeClaimed,
                    clientUIProperties: this.clientUIProperties,
                    // the engine does not track spectators (the Lobby does), but the client still tests membership in this field
                    spectators: [],
                    started: this.started,
                    format: this.format,
                    houseRules: this.getHouseRulesSummary(),
                    winners: this.winnerNames,
                    undoEnabled: this.isUndoEnabled,
                    ongoingEffects,
                    ...this.animations.readFor(notInactivePlayerId, this.isPlayer(activePlayer) ? activePlayer : null),
                };

                this.messageLogPositions.markSent(notInactivePlayerId, messages);

                // Convert nulls to undefined so JSON.stringify strips them (reduces payload size)
                Helpers.convertNullToUndefinedRecursiveInPlace(gameState);
                return gameState;
            }
            return {};
        } catch (e) {
            this.reportSerializationFailure(e);
        }
    }

    /** The house rules in effect, for the client to show; undefined in a game without any, so its state is unchanged */
    private getHouseRulesSummary(): IHouseRules | undefined {
        const houseRules: IHouseRules = {
            extraBaseHp: this.houseRules.extraBaseHp,
            creditCounter: this.claimCounterTypes.includes(ClaimCounterType.Credit),
            restoreCounter: this.claimCounterTypes.includes(ClaimCounterType.Restore),
        };
        return hasAnyHouseRule(houseRules) ? houseRules : undefined;
    }

    /**
     * Turns request mode on or off for a game that has not started: the engine's test harness builds its game before a
     * spec's setup says which mode it wants (`enableConfirmationToUndo`). A game on the server takes its mode from its
     * lobby when it is built (a scripted game's setup does not pass the option on), and the lobby refuses a change while
     * it has a game.
     */
    public setUndoConfirmationRequired(enabled: boolean): void {
        if (
            enabled && this.snapshotManager.undoMode === UndoMode.Request ||
            !enabled && this.snapshotManager.undoMode !== UndoMode.Request
        ) {
            return;
        }

        this.snapshotManager.setUndoConfirmationRequired(enabled);
        this.freeUndoLimit = enabled
            ? new PerGameUndoLimit(1)
            : new UnlimitedUndoLimit();
    }

    public countAvailableActionSnapshots(playerId: string): number {
        Contract.assertNotNullLike(playerId);
        return this.snapshotManager.countAvailableActionSnapshots(playerId);
    }

    public countAvailableManualSnapshots(playerId: string): number {
        Contract.assertNotNullLike(playerId);
        return this.snapshotManager.countAvailableManualSnapshots(playerId);
    }

    public countAvailablePhaseSnapshots(phaseName: PhaseName.Action | PhaseName.Regroup): number {
        Contract.assertNotNullLike(phaseName);
        return this.snapshotManager.countAvailablePhaseSnapshots(phaseName);
    }

    public hasAvailableQuickSnapshot(playerId: string): QuickUndoAvailableState {
        Contract.assertNotNullLike(playerId);

        if (this.undoConfirmationOpen) {
            return QuickUndoAvailableState.WaitingForConfirmation;
        }

        const player = this.getPlayerById(playerId);

        if (!this.snapshotManager.hasAvailableQuickSnapshot(playerId)) {
            return QuickUndoAvailableState.NoSnapshotAvailable;
        }

        const settings: IGetSnapshotSettings = { type: SnapshotType.Quick, playerId };
        return this.availableUndoAsAllowed(player, settings, this.snapshotManager.getRollbackInformation(settings));
    }

    /**
     * What an undo to the start of the latest `phaseName` phase ("Advanced Undo") would do now for player `playerId`, in
     * the quick undo's terms: the same rules `rollbackToSnapshot` applies to it.
     */
    public availablePhaseUndo(playerId: string, phaseName: PhaseName.Action | PhaseName.Regroup): QuickUndoAvailableState {
        Contract.assertNotNullLike(playerId);

        if (this.undoConfirmationOpen) {
            return QuickUndoAvailableState.WaitingForConfirmation;
        }

        const settings: IGetSnapshotSettings = { type: SnapshotType.Phase, phaseName };
        const rollbackInformation = this.snapshotManager.getRollbackInformation(settings);
        if (rollbackInformation.snapshot == null) {
            return QuickUndoAvailableState.NoSnapshotAvailable;
        }

        return this.availableUndoAsAllowed(this.getPlayerById(playerId), settings, rollbackInformation);
    }

    /** For an undo with something to undo and no request open: free, a request, or refused because the player's requests are blocked. */
    private availableUndoAsAllowed(player: Player, settings: IGetSnapshotSettings, rollbackInformation: ICanRollBackResult): QuickUndoAvailableState {
        if (this.rollbackRequiresApproval(player.id, settings, rollbackInformation)) {
            return player.undoRequestsBlocked ? QuickUndoAvailableState.UndoRequestsBlocked : QuickUndoAvailableState.RequestUndoAvailable;
        }

        return QuickUndoAvailableState.FreeUndoAvailable;
    }

    /**
     * Whether an undo needs the opponent's approval: when the engine says so (`confirmationRequiredForRollback`), and in
     * request mode for an undo to the start of a phase, which also takes back the opponent's actions in it.
     */
    private rollbackRequiresApproval(playerId: string, settings: IGetSnapshotSettings, rollbackInformation: ICanRollBackResult): boolean {
        return this.snapshotManager.undoMode === UndoMode.Request && settings.type === SnapshotType.Phase ||
          this.confirmationRequiredForRollback(playerId, rollbackInformation);
    }

    /**
     * Takes a manual snapshot of the current game state for the given player
     */
    public takeManualSnapshot(player: Player): number {
        if (this.isUndoEnabled) {
            Contract.assertHasProperty(player, 'id', 'Player must have an id to take a manual snapshot');
            return this._snapshotManager.takeSnapshot({ type: SnapshotType.Manual, playerId: player.id });
        }

        return -1;
    }

    /**
     * Attempts to restore the designated snapshot for the player `playerId`, or asks their opponent to allow it
     */
    public rollbackToSnapshot(playerId: string, settings: IGetSnapshotSettings): UndoOutcome {
        if (!this.isUndoEnabled || this.isUndoBlockedByGameEnd || this.isSimulating) {
            return UndoOutcome.Refused;
        }

        // one undo request at a time: while one is open, neither player's undo is accepted until it is answered
        if (this.undoConfirmationOpen) {
            return UndoOutcome.Refused;
        }

        const player = this.getPlayerById(playerId);

        const rollbackInformation = this.snapshotManager.getRollbackInformation(settings);

        // with nothing to undo, the opponent is not asked to allow it
        if (rollbackInformation.snapshot == null) {
            return UndoOutcome.Refused;
        }

        let message: string;
        switch (settings.type) {
            case SnapshotType.Manual:
                message = 'a previous bookmark';
                break;
            case SnapshotType.Phase:
                // the round of the phase the undo goes back to, which may be an earlier one than the game is in
                message = `the start of the ${settings.phaseName} phase (round ${rollbackInformation.snapshot.roundNumber})`;
                break;
            case SnapshotType.Quick:
                message = `their ${rollbackInformation.isSameTimepoint ? 'current' : 'previous'} action`;
                break;
            case SnapshotType.Action:
                message = 'their previous action';
                break;
            default:
                // @ts-expect-error this is here in case we add a new value for SnapshotType
                Contract.fail(`Unknown snapshot type: ${settings.type}`);
        }

        const rollbackHandler = this._snapshotManager.buildRollbackHandler(settings);

        const performRollback = () => {
            // an undo request can still be open when the game ends, and be allowed afterwards
            if (this.isUndoBlockedByGameEnd) {
                this.addAlert(AlertType.Notification, 'The game has ended, so the undo request can no longer be allowed');
                return false;
            }

            const result = this.rollbackToSnapshotInternal(settings, rollbackHandler);

            if (!result) {
                return false;
            }

            this.addAlert(AlertType.Notification, '{0} has rolled back to {1}', player, message);
            return true;
        };

        if (this.rollbackRequiresApproval(playerId, settings, rollbackInformation)) {
            if (player.undoRequestsBlocked) {
                return UndoOutcome.Refused;
            }

            let undoTypePromptMessage = message;
            if (settings.type !== SnapshotType.Quick && settings.type !== SnapshotType.Action) {
                undoTypePromptMessage = `to ${message}`;
            }
            this.addAlert(AlertType.Notification, '{0} has requested to undo', player);
            this.queueStep(new UndoConfirmationPrompt(this, player.opponent, undoTypePromptMessage, performRollback));

            return UndoOutcome.Requested;
        }

        // the game has not ended (checked above), so a rollback that does not happen here has failed
        if (!performRollback()) {
            return UndoOutcome.Failed;
        }

        this.freeUndoLimit.incrementUses(playerId);
        return UndoOutcome.RolledBack;
    }

    private confirmationRequiredForRollback(playerId: string, rollbackInformation: ICanRollBackResult): boolean {
        if (this.snapshotManager.undoMode !== UndoMode.Request) {
            return false;
        }

        // Twin Suns: with several opponents an undo needs nobody's approval (a decision for our games among friends),
        // rather than asking every opponent
        if (this.getPlayerById(playerId).opponents.length > 1) {
            return false;
        }

        if (rollbackInformation.requiresConfirmation || this.freeUndoLimit.hasReachedLimit(playerId)) {
            return true;
        }

        const player = this.getPlayerById(playerId);

        // the opponent has been shown a choice the player made in the open prompt, which rolling back would undo
        if (this.getCurrentOpenPrompt()?.hasShownChoiceToOpponent(player)) {
            return true;
        }

        // if it's the undoing player's action, no risk of revealed information
        if (this.currentPhase === PhaseName.Action && this.actionPhaseActivePlayer === player) {
            return false;
        }

        // check if an opponent has revealed information on their turn
        return player.opponents.some((opponent) => opponent.hasResolvedAbilityThisTimepoint);
    }

    /**
     * Prompts `player`, who can no longer pay a cost for `context`, to either undo to the start of the current action or abandon
     * the payment, as allowed by {@link costPaymentRecoveryPolicy}. See `CostPaymentRecovery`.
     */
    public queueCostPaymentRecovery(player: Player, context: AbilityContext, reason: string): void {
        const request = this.buildCostPaymentRecoveryRequest(player, context);
        const rollbackSettings = this.getCostPaymentRecoveryRollbackSettings();

        const rollbackNeedsApproval = rollbackSettings != null &&
          this.costPaymentRecoveryPolicy.rollbackRequiresApproval(request) &&
          this.confirmationRequiredForRollback(player.id, this.snapshotManager.getRollbackInformation(rollbackSettings));

        const rollbackAvailable = rollbackSettings != null &&
          this.costPaymentRecoveryPolicy.allowRollback(request) &&
          !(rollbackNeedsApproval && player.undoRequestsBlocked);

        // there must always be a way forward, so abandoning is allowed whenever undoing is not
        const abandonAvailable = !rollbackAvailable || this.costPaymentRecoveryPolicy.allowAbandon(request, rollbackAvailable);

        this.addMessage('{0} is no longer able to pay the cost for {1} ({2})', player, context.source, reason);

        const choices: string[] = [];
        const handlers: (() => void)[] = [];

        if (rollbackAvailable) {
            choices.push(rollbackNeedsApproval ? 'Request undo' : 'Undo');
            handlers.push(() => this.rollbackForCostPaymentRecovery(player, context));
        }

        // if the player doesn't undo, the payment is abandoned by the ability resolver once this prompt completes
        if (abandonAvailable) {
            choices.push('Abandon');
            handlers.push(() => undefined);
        }

        this.promptWithHandlerMenu(player, {
            activePromptTitle: `You can no longer pay the cost for ${context.source.title}`,
            waitingPromptTitle: 'Waiting for opponent to recover from being unable to pay a cost',
            choices,
            handlers
        });
    }

    private rollbackForCostPaymentRecovery(player: Player, context: AbilityContext): void {
        // the game can end while the prompt is open, e.g. by the player running out of time on it
        if (this.isUndoBlockedByGameEnd) {
            return;
        }

        const settings = this.getCostPaymentRecoveryRollbackSettings();
        Contract.assertNotNullLike(settings, 'Expected a snapshot for the start of the current action to be available for cost payment recovery');

        const request = this.buildCostPaymentRecoveryRequest(player, context);
        if (this.costPaymentRecoveryPolicy.rollbackRequiresApproval(request)) {
            this.rollbackToSnapshot(player.id, settings);
            return;
        }

        const countKey = this.getCostPaymentRecoveryCountKey(player);

        // the player's action timer continues from where it was, so that the free undo doesn't also give them more time
        player.actionTimer.pause();
        this._resumeActionTimerAfterRollback = true;

        let rolledBack: boolean;
        try {
            rolledBack = this.rollbackToSnapshotInternal(settings, this._snapshotManager.buildRollbackHandler(settings));
        } finally {
            this._resumeActionTimerAfterRollback = false;
        }

        if (rolledBack) {
            this.costPaymentRecoveryRollbackCounts.set(countKey, request.previousRecoveryRollbacks + 1);
            this.addAlert(AlertType.Notification, '{0} could not pay the cost for {1} and rolled back to the start of the action', player, context.source);
        }
    }

    private buildCostPaymentRecoveryRequest(player: Player, context: AbilityContext): ICostPaymentRecoveryRequest {
        const settings = this.getCostPaymentRecoveryRollbackSettings();

        return {
            player,
            context,
            previousRecoveryRollbacks: this.costPaymentRecoveryRollbackCounts.get(this.getCostPaymentRecoveryCountKey(player)) ?? 0,
            informationRevealedSinceRollbackPoint: settings == null || this.snapshotManager.getRollbackInformation(settings).requiresConfirmation
        };
    }

    /** Returns the settings for rolling back to the start of the current action, or null if there is no snapshot for it */
    private getCostPaymentRecoveryRollbackSettings(): IGetSnapshotSettings | null {
        if (!this.isUndoEnabled || this.isUndoBlockedByGameEnd || this.currentPhase !== PhaseName.Action || this.actionPhaseActivePlayer == null) {
            return null;
        }

        const settings: IGetSnapshotSettings = { type: SnapshotType.Action, playerId: this.actionPhaseActivePlayer.id };

        // only roll back as far as the start of the current action
        if (!this.snapshotManager.getRollbackInformation(settings).isSameTimepoint) {
            return null;
        }

        return settings;
    }

    private getCostPaymentRecoveryCountKey(player: Player): string {
        return `${player.id}:${this.snapshotManager.currentSnapshotId}`;
    }

    private rollbackToSnapshotInternal(settings: IGetSnapshotSettings, rollbackHandler: (() => any) | null = null): boolean {
        if (!this.isUndoEnabled) {
            return false;
        }

        const start = process.hrtime.bigint();

        let rollbackResult: any;
        try {
            this.preUndoStateForError = { gameState: this.captureGameState('any'), settings };

            rollbackResult = rollbackHandler ? rollbackHandler() : this._snapshotManager.rollbackTo(settings);

            if (!rollbackResult.success) {
                return false;
            }

            this._actionsSinceLastUndo = 0;

            this.postRollbackOperations(rollbackResult.entryPoint);

            if (rollbackResult.rolledPastGameEnd) {
                this._router.handleUndoGameEnd();
            }

            const end = process.hrtime.bigint();
            const durationMs = Number(end - start) / 1_000_000;
            if (process.env.NODE_ENV !== 'test') {
                logger.info('Rollback operation completed', {
                    lobbyId: this.lobbyId,
                    gameId: this.id,
                    rollbackType: settings.type,
                    durationMs
                });
            }

            return rollbackResult.success;
        } catch (error) {
            if (process.env.NODE_ENV !== 'test') {
                this.reportSevereRollbackFailure(error as Error);
            }

            throw error;
        } finally {
            this.preUndoStateForError = null;
        }
    }

    public reportSevereRollbackFailure(error: Error): void {
        if (process.env.NODE_ENV === 'test') {
            throw error;
        }

        logger.error('Rollback failed', {
            lobbyId: this.lobbyId,
            gameId: this.id,
            rollbackSettings: this.preUndoStateForError?.settings,
            preUndoState: this.preUndoStateForError?.gameState,
            error: { message: error.message, stack: error.stack }
        });
        this.reportError(error, GameErrorSeverity.SevereHaltGame);
    }

    public postRollbackOperations(entryPoint: IRollbackSetupEntryPoint | IRollbackRoundEntryPoint): void {
        this.emit(GameNotification.RolledBack);
        this.pipeline.clearSteps();
        this.initializeCurrentlyResolving();
        if (entryPoint.type === RollbackEntryPointType.Setup) {
            this.initializePipelineForSetup(entryPoint.entryPoint);
        } else if (entryPoint.type === RollbackEntryPointType.Round) {
            this.initializePipelineForRound(entryPoint.entryPoint);
        }
        this.pipeline.continue(this);
    }

    /** Whether a simulation is running (see {@link simulate}) */
    public get isSimulating(): boolean {
        return this.simulationErrors != null;
    }

    /**
     * Whether {@link simulate} can run now: at the start of an action in the action phase, with the active player's
     * action window open and nothing else waiting (an undo request, say), in a game without action timers.
     */
    public canSimulate(): boolean {
        return !this.isSimulating &&
          !this.isEnded &&
          !this._disposed &&
          !this.usesActionTimers &&
          !this.undoConfirmationOpen &&
          this.currentPhase === PhaseName.Action &&
          this.currentActionWindow != null &&
          this.getCurrentOpenPrompt() === this.currentActionWindow;
    }

    /**
     * Bots (Track B, B4): plays `run` on this game as a "what if", then puts the game back exactly as it was, whatever
     * the lobby's undo setting. A bot uses it to try an action and see where it leads. Only at the start of an action
     * ({@link canSimulate}).
     *
     * While it runs nobody is sent anything: no chat alert pushes a state, an error is kept for the result rather than
     * reported, and a game that ends hasn't ended. It never counts as anyone's undo and leaves the undo history as it is.
     * Its random generator has its own seed and every deck is shuffled with it, so the simulation can't foresee a
     * shuffle, a random effect or a draw. Afterwards the game objects, the random generator and the chat are as they
     * were, and the active player's action window is open again, as after an undo: everyone's state is as it was, but
     * for the uuid of the active player's prompt. All of this holds even when `run` throws.
     */
    public simulate<T>(run: () => T, options: ISimulationOptions): ISimulationResult<T> {
        Contract.assertTrue(this.canSimulate(), 'A simulation can only start at the start of an action, in its action window');

        const activePlayer = this.actionPhaseActivePlayer;
        const actionNumber = this.actionNumber;
        const chatLength = this.gameChat.mute();
        const newlyActive = new Map(this.getPlayers().map((player) => [player, player.promptState.playerIsNewlyActive]));
        const finishedAt = this.finishedAt;
        const gameEndReason = this.gameEndReason;
        const costPaymentRecoveryRollbackCounts = new Map(this.costPaymentRecoveryRollbackCounts);
        const clientUIProperties = { ...this.clientUIProperties };
        const playerHasBeenPrompted = new Map(this.playerHasBeenPrompted);
        const resolvedAbilityThisTimepoint = new Map(this.getPlayers().map((player) => [player, player.hasResolvedAbilityThisTimepoint]));

        this._snapshotManager.beginSimulation();
        const errors: Error[] = [];
        this.simulationErrors = errors;

        const result: ISimulationResult<T> = { restored: false };
        try {
            this._randomGenerator.reseed(options.seed);
            const hiddenHands = options.seenBy ? this.handsHiddenFrom(options.seenBy) : [];
            for (const { cards } of hiddenHands) {
                for (const card of cards) {
                    card.moveTo(DeckZoneDestination.DeckBottom);
                }
            }
            for (const player of this.getPlayers()) {
                player.shuffleDeck();
            }
            for (const { player, cards } of hiddenHands) {
                player.drawCardsToHand(cards.length);
            }
            result.value = run();
        } catch (error) {
            result.error = error;
        } finally {
            this.simulationErrors = null;
            try {
                this._snapshotManager.endSimulation();
                this.finishedAt = finishedAt;
                this.gameEndReason = gameEndReason;
                this.clientUIProperties = clientUIProperties;
                this.playerHasBeenPrompted = playerHasBeenPrompted;
                for (const [player, resolved] of resolvedAbilityThisTimepoint) {
                    player.hasResolvedAbilityThisTimepoint = resolved;
                }
                this.costPaymentRecoveryRollbackCounts.clear();
                for (const [key, count] of costPaymentRecoveryRollbackCounts) {
                    this.costPaymentRecoveryRollbackCounts.set(key, count);
                }

                // the action window opens again as after an undo; each player is told it's their turn as they were before
                for (const [player, wasNewlyActive] of newlyActive) {
                    player.activeForPreviousPrompt = !wasNewlyActive;
                }
                this._resumeActionTimerAfterRollback = true;
                try {
                    this.postRollbackOperations({ type: RollbackEntryPointType.Round, entryPoint: RollbackRoundEntryPoint.WithinActionPhase });
                } finally {
                    this._resumeActionTimerAfterRollback = false;
                }
            } finally {
                this.gameChat.unmute(chatLength);
            }
        }

        result.error ??= errors[0];
        result.restored = this.currentPhase === PhaseName.Action &&
          this.actionPhaseActivePlayer === activePlayer &&
          this.actionNumber === actionNumber &&
          this.currentActionWindow != null &&
          this.getCurrentOpenPrompt() === this.currentActionWindow;
        return result;
    }

    /** The hands `viewer` can't see, each with its owner: every other player's but a teammate's (see {@link simulate}) */
    private handsHiddenFrom(viewer: Player): { player: Player; cards: Card[] }[] {
        return this.getPlayers()
            .filter((player) => player !== viewer && !player.isTeammateOf(viewer))
            .map((player) => ({ player, cards: [...player.hand] }));
    }

    // TODO: Make a debug object type.
    /**
     * Should only be used for manual testing inside of unit tests, *never* committing any usage into main.
     */
    public debug(settings: { pipeline: boolean }, fcn: () => void): void {
        const currDebug = this._debug;
        if (Helpers.isDevelopment()) {
            this._debug = settings;
        }
        try {
            fcn();
        } finally {
            this._debug = currDebug;
        }
    }

    /**
     * Should only be used for manual testing inside of unit tests, *never* committing any usage into main.
     */
    public debugPipeline(fcn: () => void): void {
        this._debug.pipeline = Helpers.isDevelopment();
        try {
            fcn();
        } finally {
            this._debug.pipeline = false;
        }
    }

    /**
     * Captures the current game state for a bug report, in the test setup's format: the reporting player is player1 and
     * the others follow clockwise (Twin Suns: player2 to player4), so that a 2v2 team still sits across (1 and 3).
     * `'any'` starts from the first seat.
     */
    public captureGameState(reportingPlayer: string): ISerializedGameState {
        if (!this) {
            return {
                error: 'game not found'
            };
        }
        const players = this.getPlayers();
        if (players.length < 2 || players.length > 4) {
            return {
                error: `invalid number of players: ${players.length}`
            };
        }

        let firstPlayer: Player;
        if (reportingPlayer === 'any') {
            firstPlayer = players[0];
        } else {
            firstPlayer = players.find((player) => player.id === reportingPlayer);
            Contract.assertNotNullLike(firstPlayer, `Reporting player ${reportingPlayer} is not a player in this game`);
        }

        const state: ISerializedGameState = { phase: this.currentPhase };
        this.getPlayersInTurnOrder(firstPlayer).forEach((player, index) => {
            const key = `player${index + 1}` as const;
            state[key] = Helpers.safeSerialize(this, () => player.capturePlayerState(key), null);
        });
        if (this.isTeamGame) {
            state.teams = true;
        }
        return state;
    }
}
