import { Game } from '../game/core/Game';
import { v4 as uuid, v4 as uuidv4 } from 'uuid';
import type Socket from '../socket';
import { Contract } from '../game/core/utils/Contract';
import { EnumHelpers } from '../game/core/utils/EnumHelpers';
import type { ICommandRejection } from './SocketCommands';
import {
    CommandRejectedError,
    CommandRejectionReason,
    commandRejectedEvent,
    GameCommand,
    isChatMessage,
    LobbyCommand,
    LobbySettingKeys,
    maxChatMessageLength,
    rejectCommandUnless,
    spectatorCommands
} from './SocketCommands';
import { logger } from '../logger';
import { GameChat } from '../game/core/chat/GameChat';
import { SpectatorView } from './SpectatorView';
import type { ISpectatorGameState, ISpectatorLobbyState, ISpectatorMessage } from './SpectatorView';
import type { IChatPlayer } from '../game/core/chat/GameChat';
import { AnonymousUser } from '../utils/user/User';
import type { User } from '../utils/user/User';
import type { IUser } from '../Settings';
import { getUserWithDefaultsSet } from '../Settings';
import type { CardDataGetter } from '../utils/cardData/CardDataGetter';
import type { CopyArts } from '../utils/deck/Deck';
import { Deck } from '../utils/deck/Deck';
import { DeckValidator } from '../utils/deck/DeckValidator';
import type { IDeckValidationFailures, IDeckValidationProperties, ISwuDbFormatDecklist } from '../utils/deck/DeckInterfaces';
import { DecklistSection, DeckSource, DeckValidationFailureReason, ScoreType } from '../utils/deck/DeckInterfaces';
import type { GameConfiguration } from '../game/core/GameInterfaces';
import type { GameServer } from './GameServer';
import { CosmeticsService } from '../utils/cosmetics/CosmeticsService';
import type { ICosmeticsSelection } from '../utils/cosmetics/CosmeticsService';
import type { IActiveCosmetics } from '../utils/cosmetics/CosmeticsInterfaces';
import { DefaultCardArtChoice } from '../utils/cardArt/CardArtCatalogue';
import type { CardPool } from '../game/core/Constants';
import { formatUsesClaimCounters, formatUsesElimination, getFormatPlayerCount } from '../game/core/GameFormats';
import type { IHouseRules } from '../game/core/HouseRules';
import { hasAnyHouseRule, isValidExtraBaseHp, MaxExtraBaseHp, NoHouseRules } from '../game/core/HouseRules';
// Track B (bots)
import { LobbyBotDriver, nextBotName, personaBotName } from '../game/bots/LobbyBots';
import type { ILobbyBotSeat } from '../game/bots/LobbyBots';
import type { ILimitedGameState } from '../limited/LimitedTable';
import { isBotStrategyName } from '../game/bots/strategies/BotStrategies';
import type { LobbyTeam } from './LobbyTeams';
import { LobbyTeams, seatTeams, teamsAreFull, teamsByUser } from './LobbyTeams';
import { BotStrategyName } from '../game/bots/strategies/BotStrategyName';
import type { BotPersonaName } from '../game/bots/llm/Personas';
import { allBotPersonas, isBotPersonaName } from '../game/bots/llm/Personas';
import type { IBotWatchState } from './BotWatch';
import { BotWatchLimits, diplomatWatch, parseBotWatchChange } from './BotWatch';
import type { IClarityState, ISlowModeSettings } from './SlowMode';
import { buildClarityState, defaultSlowModeSettings, parseSlowModeChange, slowModeExtraWaitMs } from './SlowMode';
import { BotMoveWatch } from '../game/bots/BotMoveWatch';
import { Randomness } from '../game/core/Randomness';
import { chooseBotDecklist } from '../game/bots/BotDecks';
import { MAX_MOVE_NOTE_LENGTH, MoveNoteKind } from '../game/bots/MoveNotes';
import {
    AlertType,
    ChatObjectType,
    GameEndReason,
    GameErrorSeverity,
    GamesToWinMode,
    RematchMode,
    SwuGameFormat
} from '../game/core/Constants';
import { UndoMode } from '../game/core/snapshot/SnapshotManager';
import { UndoOutcome } from '../game/core/snapshot/SnapshotInterfaces';
import { rejectUnusableGameCommandArguments } from './GameCommandArguments';
import type { DiscordDispatcher } from './DiscordDispatcher';
import type { Player } from '../game/core/Player';
import type { IQueueFormatKey } from './QueueHandler';
import type { IMatchmakingSearchContext } from './MatchmakingRules';
import { SimpleActionTimer } from '../game/core/actionTimer/SimpleActionTimer';
import { PlayerTimeRemainingStatus } from '../game/core/actionTimer/IActionTimer';
import { ModerationType } from '../services/DynamoDBInterfaces';
import type { ISerializedMessage } from '../game/Interfaces';
import type { IScheduledTask, IScheduler } from '../utils/IScheduler';
import type { IGameNodeConfig } from './GameNodeConfig';
import { PlayerReportType, ReportType } from '../game/Interfaces';
import type { IStatsMessageFormat } from '../utils/stats/statsMessages';
import { ReportDimensionsSchema } from '../services/DynamoDBInterfaceSchemas';
import { SlidingWindowRateLimiter } from '../utils/SlidingWindowRateLimiter';
import {
    createStatsMessage,
    StatsMessageKey,
    StatsSaveStatus,
    StatsSource,
    updateStatsMessage
} from '../utils/stats/statsMessages';

interface LobbySpectatorWrapper {
    id: string;
    username: string;
    state: 'connected' | 'disconnected';
    socket?: Socket;
    user?: User;
}

/** How a scripted game (`GameServer.startScriptedGameAsync`, a test game) is played. */
export interface IScriptedGameOptions {

    /** The game's undo policy. Default `UndoMode.Free`. */
    undoMode?: UndoMode;

    /**
     * Whether the players have action timers, running on the lobby's scheduler, with the game pushing each change to the
     * players as a live game does. Default false: a test game is never timed and pushes nothing on its own.
     */
    actionTimers?: boolean;
}

/**
 * Who is watching a lobby's game, as sent to its players and spectators. It counts spectators rather than naming
 * them, so that nobody learns who is watching.
 */
export interface ISpectatorSummary {

    /** Spectators connected now. One inside the reconnect grace window is not counted. */
    count: number;
}

enum Bo3SetEndedReason {
    Concede = 'concede',
    OnePlayerLobbyTimeout = 'onePlayerLobbyTimeout',
    BothPlayersLobbyTimeout = 'bothPlayersLobbyTimeout',
    WonTwoGames = 'wonTwoGames',
}

interface IBo3ConcedeResult {
    endedReason: Bo3SetEndedReason.Concede;
    concedingPlayerId: string;
}

interface IBo3OnePlayerTimeoutResult {
    endedReason: Bo3SetEndedReason.OnePlayerLobbyTimeout;
    timeoutPlayerId: string;
}

interface IBo3BothPlayersTimeoutResult {
    endedReason: Bo3SetEndedReason.BothPlayersLobbyTimeout;
}

interface IBo3WonGamesResult {
    endedReason: Bo3SetEndedReason.WonTwoGames;
}

type IBo3SetEndResult = IBo3ConcedeResult | IBo3OnePlayerTimeoutResult | IBo3BothPlayersTimeoutResult | IBo3WonGamesResult;

interface IBestOfOneHistory {
    gamesToWinMode: GamesToWinMode.BestOfOne;
    lastWinnerId?: string;

    /** Tracks if either player changed their deck since the last game (for first player selection) */
    deckChangedSinceLastGame?: boolean;
}

interface IBestOfThreeHistory {
    gamesToWinMode: GamesToWinMode.BestOfThree;

    /** The current game number (1, 2, or 3) */
    currentGameNumber: number;

    /** Array of player IDs who won each game, or 'draw' for drawn games */
    winnerIdsInOrder: (string | 'draw')[];

    /** How the set ended (concede, timeout, or won games). Undefined if set is ongoing. */
    setEndResult?: IBo3SetEndResult;

    /** Map of player IDs to usernames, initialized when game 1 starts */
    playerNames?: Record<string, string>;
}

type IGameWinHistory = IBestOfOneHistory | IBestOfThreeHistory;

/** A best-of-one's win history, as the client is sent it in the lobby state. */
export interface IBestOfOneClientWinHistory {
    gamesToWinMode: GamesToWinMode.BestOfOne;
    lastWinnerId?: string;
}

/** A best-of-three's win history, as the client is sent it in the lobby state. */
export interface IBestOfThreeClientWinHistory {
    gamesToWinMode: GamesToWinMode.BestOfThree;

    /** The current game number (1, 2, or 3) */
    currentGameNumber: number;

    /** Games won so far by each player id, including players who have won none */
    winsPerPlayer: Record<string, number>;

    /** How the set ended. Undefined if the set is ongoing. */
    setEndResult?: IBo3SetEndResult;

    /** Map of player IDs to usernames, initialized when game 1 starts */
    playerNames?: Record<string, string>;
}

/** The `winHistory` the client is sent in the lobby state. */
export type IClientWinHistory = IBestOfOneClientWinHistory | IBestOfThreeClientWinHistory;

export interface LobbyUserWrapper extends LobbySpectatorWrapper {
    ready: boolean;
    deck?: Deck;
    deckValidationErrors?: IDeckValidationFailures;
    importDeckValidationErrors?: IDeckValidationFailures;
    reportedBugs: number;
    matchmakingSearchContext?: IMatchmakingSearchContext;

    /** Track B: set for a seat a bot plays (it has no socket, and is always ready); see {@link Lobby.addBot} */
    bot?: { strategy: BotStrategyName; persona?: BotPersonaName };
}

/** A game between two at the table of a Sealed event or a draft (`LimitedTable`): see {@link Lobby.setLimitedMatch} */
export interface ILimitedMatch {

    /** Told of each game as it starts */
    startGame: (gameId: string) => void;

    /** Told who won each game, by their ids in the lobby (both for a draw), or null when a game's end is undone */
    recordResult: (gameId: string, winnerIds: string[] | null) => void;
}

export enum MatchmakingType {
    PublicLobby = 'publicLobby',
    PrivateLobby = 'privateLobby',
    Quick = 'quick',
}

export interface RematchRequest {
    initiator?: string;
    mode: RematchMode;
}

/** Why a lobby did not change a bot's deck (see {@link Lobby.changeBotDeck}) */
export enum BotDeckChangeRefusal {
    NotLobbyOwner = 'NotLobbyOwner',
    NoSuchBot = 'NoSuchBot',
    GameInProgress = 'GameInProgress',

    /** The deck is not legal in the lobby's format and card pool; the result's `importDeckErrors` say why */
    IllegalDeck = 'IllegalDeck',
}

export interface IBotDeckChangeResult {

    /** Absent when the bot has the new deck */
    refusal?: BotDeckChangeRefusal;
    importDeckErrors?: IDeckValidationFailures;
}

export class Lobby {
    private static readonly MaxGameMessageErrors = 100;

    /** Seconds a quick lobby's countdown counts down from. */
    private static readonly QuickLobbyCountdownStartSeconds = 5;

    private static readonly QuickLobbyCountdownTickMs = 1000;

    /**
     * How long after a quick lobby is set up its game can first start: the countdown ticks down from
     * {@link QuickLobbyCountdownStartSeconds} to 0, and the game starts on the tick after that once both
     * players are connected.
     */
    public static readonly QuickLobbyCountdownMs = (Lobby.QuickLobbyCountdownStartSeconds + 1) * Lobby.QuickLobbyCountdownTickMs;

    /**
     * The shortest time between two pushes of a change in who is watching. The first change is pushed at once, and
     * any more within this time are combined into one push when it ends.
     */
    public static readonly SpectatorSummaryPushIntervalMs = 2000;

    /**
     * How often each player or spectator may ask for game log entries again (`retransmitGameMessages`): at most
     * `perWindow` times within any `windowMs`. The client asks once whenever it finds entries missing from its copy of
     * the log, as it does after a reload, so this leaves room for many reloads a minute.
     */
    public static readonly GameMessageResendLimit = { perWindow: 10, windowMs: 60 * 1000 };

    /**
     * How many commands each player or spectator may send the lobby, on the `lobby` and `game` events together: at most
     * `perWindow` within any `windowMs`. Someone playing sends a command per click and a few more besides, far fewer than
     * this. Past it, the sender's commands are refused until enough of theirs leave the window.
     */
    public static readonly CommandLimit = { perWindow: 100, windowMs: 10 * 1000 };

    /**
     * How long the user who creates a lobby has to connect to it. The lobby is made over HTTP and its owner's client then
     * opens a socket to it, which takes moments.
     */
    public static readonly OwnerConnectWindowMs = 60 * 1000;

    private readonly _id: string;
    private readonly _lobbyName: string;
    public readonly isPrivate: boolean;
    private readonly connectionLink?: string;
    private readonly gameChat: GameChat;
    private readonly cardDataGetter: CardDataGetter;
    private readonly deckValidator: DeckValidator;
    private readonly testGameBuilder?: any;
    private readonly server: GameServer;
    private readonly lobbyCreateTime: Date;
    private readonly swuStatsEnabled: boolean = true;
    private readonly swuBaseEnabled: boolean = true;
    private readonly discordDispatcher: DiscordDispatcher;
    private readonly scheduler: IScheduler;
    private readonly config: IGameNodeConfig;
    private readonly previousAuthenticatedStatusByUser = new Map<string, boolean>();
    public readonly cardPool: CardPool;

    // configurable lobby properties
    private undoMode: UndoMode = UndoMode.Disabled;
    private allowSpectators = false;

    /** 2v2 Twin Suns: whether the owner turned teams on (see {@link teamsAllowed}) */
    private teamsEnabled = false;

    /** 2v2 Twin Suns: each user's team, once known; see {@link currentTeams} */
    private teamsByUserId = new Map<string, LobbyTeam>();
    private houseRules: Readonly<IHouseRules> = NoHouseRules;

    private game?: Game;
    public users: LobbyUserWrapper[] = [];
    public spectators: LobbySpectatorWrapper[] = [];
    private lobbyOwnerId: string;
    public userWhoMutedChat: string;
    public matchmakingType: MatchmakingType;
    public gameFormat: SwuGameFormat;
    private rematchRequest?: RematchRequest = null;
    private userLastActivity = new Map<string, Date>();
    private matchingCountdownText?: string;
    private matchingCountdownTask?: IScheduledTask;
    private usersLeftCount = 0;
    private gameMessageErrorCount = 0;
    private statsUpdateStatus = new Map<string, Map<StatsSource, IStatsMessageFormat>>();

    private winHistory: IGameWinHistory;
    private bo3NextGameConfirmedBy?: Set<string>;
    private bo3TransitionTask?: IScheduledTask;
    private bo3LobbyReadyTimer?: SimpleActionTimer;
    private bo3LobbyLoadedAt?: Date;
    private spectatorSummaryCooldownTask?: IScheduledTask;
    private spectatorSummaryPushPending = false;

    /** Track B: plays the bot seats of the current game, if it has any */
    private botDriver?: LobbyBotDriver;

    /** Clarity: what the current game's bots click, for the slow mode to show, if it has bots */
    private botMoveWatch?: BotMoveWatch;

    /** Clarity: the slow mode the owner of a private Twin Suns lobby may turn on ({@link slowModeAllowed}) */
    private slowMode: Readonly<ISlowModeSettings> = defaultSlowModeSettings();

    /** Development: the person watching this lobby's game of bots, a spectator who sees every hand ({@link watchBotGame}) */
    private botWatcherId: string | null = null;

    /** Development: whether the watcher has arrived: the bots wait for them before their first move */
    private botWatcherArrived = false;

    /** When the lobby stops waiting for each user who was seated before connecting ({@link startConnectWindow}). */
    private readonly connectWindows = new Map<string, IScheduledTask>();
    private limitedMatch: ILimitedMatch | null = null;

    /** Each participant's requests for game log entries again, by user id ({@link GameMessageResendLimit}). */
    private readonly gameMessageResends: SlidingWindowRateLimiter;

    /** Each participant's commands, by user id ({@link CommandLimit}). */
    private readonly commandsSent: SlidingWindowRateLimiter;

    /** The participants whose commands are being refused under {@link CommandLimit}, until one of theirs is accepted again. */
    private readonly usersOverCommandLimit = new Set<string>();

    /**
     * How spectators see the players of the lobby's latest game, by seat. Kept after the game is gone, so a spectator
     * sent the lobby state between games is told the score by the same seats it watched.
     */
    private spectatorView: SpectatorView | null = null;

    public constructor(
        lobbyName: string,
        matchmakingType: MatchmakingType,
        gameFormat: SwuGameFormat,
        gamesToWinMode: GamesToWinMode,
        cardPool: CardPool,
        cardDataGetter: CardDataGetter,
        deckValidator: DeckValidator,
        gameServer: GameServer,
        discordDispatcher: DiscordDispatcher,
        scheduler: IScheduler,
        config: IGameNodeConfig,
        testGameBuilder?: any
    ) {
        Contract.assertTrue(
            [MatchmakingType.PublicLobby, MatchmakingType.PrivateLobby, MatchmakingType.Quick].includes(matchmakingType),
            `Lobby game type ${matchmakingType} doesn't match any MatchmakingType values`
        );
        this.scheduler = scheduler;
        this.config = config;
        this.gameMessageResends = new SlidingWindowRateLimiter(Lobby.GameMessageResendLimit.windowMs, scheduler);
        this.commandsSent = new SlidingWindowRateLimiter(Lobby.CommandLimit.windowMs, scheduler);
        this.lobbyCreateTime = scheduler.currentDate();
        this._id = uuid();
        this._lobbyName = lobbyName || `Game #${this._id.substring(0, 6)}`;
        this.gameChat = new GameChat(() => this.sendLobbyState());
        this.connectionLink = matchmakingType !== MatchmakingType.Quick ? this.createLobbyLink() : null;
        this.isPrivate = matchmakingType === MatchmakingType.PrivateLobby;
        this.allowSpectators = matchmakingType !== MatchmakingType.PrivateLobby;
        this.matchmakingType = matchmakingType;
        this.cardDataGetter = cardDataGetter;
        this.testGameBuilder = testGameBuilder;
        this.deckValidator = deckValidator;
        this.gameFormat = gameFormat;
        this.server = gameServer;
        this.discordDispatcher = discordDispatcher;
        this.undoMode = matchmakingType === MatchmakingType.PrivateLobby ? UndoMode.Free : UndoMode.Request;
        this.cardPool = cardPool;

        switch (gamesToWinMode) {
            case GamesToWinMode.BestOfOne:
                this.setBo1History();
                break;
            case GamesToWinMode.BestOfThree:
                this.initializeBo3History();
                break;
            default:
                Contract.fail(`Invalid games to win mode: ${gamesToWinMode}`);
        }
    }

    public get id(): string {
        return this._id;
    }

    public get name(): string {
        return this._lobbyName;
    }

    public get format(): SwuGameFormat {
        return this.gameFormat;
    }

    public get spectationAllowed(): boolean {
        return this.allowSpectators;
    }

    /**
     * Whether someone not already watching may start to: the lobby allows spectators and its game is being played. A game
     * that has ended takes no new spectators, nor does a lobby between games; those already watching stay. An undo that
     * takes the game back into play opens it again, since whether it has ended follows the game's state.
     */
    public get isOpenToNewSpectators(): boolean {
        return this.allowSpectators && this.hasGameInProgress;
    }

    /** Whether the lobby has a game that has not ended. An undo past a game's end puts it back in progress. */
    private get hasGameInProgress(): boolean {
        return this.game != null && !this.game.isEnded;
    }

    /**
     * Whether a person is still playing the lobby's game. Once every person is out of a game with bots, the bots may play
     * on, but nobody has to wait for them before a rematch.
     */
    private get isGameBeingPlayed(): boolean {
        return this.hasGameInProgress && this.humanUsers.some((user) => !this.game.getPlayerById(user.id)?.isEliminated);
    }

    /**
     * Whether the lobby takes a new player through `join-lobby`, the way the lobby browser offers it: a public lobby that
     * has not had a game. A private lobby is joined by its link, and a matched lobby only by the players matched into it.
     */
    public get isOpenToJoinRequests(): boolean {
        return !this.isPrivate && this.matchmakingType !== MatchmakingType.Quick && !this.hasOngoingGame();
    }

    /** Whether `userId` is one of the lobby's spectators, including one inside the reconnect grace window. */
    public hasSpectator(userId: string): boolean {
        return this.spectators.some((spectator) => spectator.id === userId);
    }

    public get gamesToWinMode(): GamesToWinMode {
        return this.winHistory.gamesToWinMode;
    }

    /** A finished game releases a Bo1 player; a Bo3 player must finish the whole set. */
    public get isMatchComplete(): boolean {
        if (this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree) {
            return !!this.winHistory.setEndResult || this.isBo3SetComplete();
        }

        // Use the current game state so undoing a win makes the match active again.
        return this.game?.isEnded ?? false;
    }

    public get queueFormatKey(): IQueueFormatKey {
        return { format: this.format, cardPool: this.cardPool, gamesToWinMode: this.gamesToWinMode };
    }

    private get useActionTimers(): boolean {
        return (
            (this.matchmakingType === MatchmakingType.Quick || this.matchmakingType === MatchmakingType.PublicLobby) &&
            this.config.actionTimersEnabled
        );
    }

    private setBo1History(winnerId?: string): void {
        this.winHistory = {
            gamesToWinMode: GamesToWinMode.BestOfOne,
            lastWinnerId: winnerId
        };
    }

    private initializeBo3History(bo1WinnerId?: string): void {
        this.winHistory = {
            gamesToWinMode: GamesToWinMode.BestOfThree,
            currentGameNumber: bo1WinnerId ? 2 : 1,
            winnerIdsInOrder: bo1WinnerId ? [bo1WinnerId] : []
        };

        this.bo3NextGameConfirmedBy = new Set<string>();
        this.initializeBo3LobbyReadyTimer();
    }

    /**
     * Counts wins per player from an array of winner IDs.
     * @param winnerIds Array of player IDs who won each game, or 'draw' for drawn games
     * @returns Record mapping player IDs to their win counts
     */
    private countWinsPerPlayer(winnerIds: (string | 'draw')[]): Record<string, number> {
        const winsPerPlayer: Record<string, number> = {};
        for (const winnerId of winnerIds) {
            if (winnerId !== 'draw') {
                winsPerPlayer[winnerId] = (winsPerPlayer[winnerId] || 0) + 1;
            }
        }
        return winsPerPlayer;
    }

    /**
     * Get win history data formatted for the frontend client
     */
    private getWinHistoryForClient(): IClientWinHistory {
        if (this.winHistory.gamesToWinMode === GamesToWinMode.BestOfOne) {
            return {
                gamesToWinMode: this.winHistory.gamesToWinMode,
                lastWinnerId: this.winHistory.lastWinnerId
            };
        }

        // Bo3 mode
        const winsPerPlayer = this.countWinsPerPlayer(this.winHistory.winnerIdsInOrder);

        // Ensure all players are included in winsPerPlayer, even if they have 0 wins
        if (this.winHistory.playerNames) {
            for (const playerId of Object.keys(this.winHistory.playerNames)) {
                if (!(playerId in winsPerPlayer)) {
                    winsPerPlayer[playerId] = 0;
                }
            }
        }

        // Dynamically determine setEndResult based on current win counts (supports undo scenarios)
        // If someone has 2 wins, the set is won - return WonTwoGames result
        // Otherwise, use the stored setEndResult (which may indicate concede/timeout)
        const hasWinner = Object.values(winsPerPlayer).some((wins) => wins >= 2);
        const setEndResult: IBo3SetEndResult = hasWinner
            ? { endedReason: Bo3SetEndedReason.WonTwoGames }
            : this.winHistory.setEndResult;

        return {
            gamesToWinMode: this.winHistory.gamesToWinMode,
            currentGameNumber: this.winHistory.currentGameNumber,
            winsPerPlayer,
            setEndResult,
            playerNames: this.winHistory.playerNames
        };
    }

    public getLobbyState(user?: LobbyUserWrapper): any {
        const teams = this.currentTeams();
        return {
            id: this._id,
            lobbyName: this._lobbyName,
            users: this.users.map((u) => ({ ...this.buildLobbyUserData(u, user?.id === u.id), ...(teams ? { team: teams.get(u.id) } : {}) })),
            spectatorCount: this.getSpectatorSummary().count,
            gameOngoing: !!this.game,
            gameChat: this.gameChat,
            lobbyOwnerId: this.lobbyOwnerId,
            isPrivate: this.isPrivate,
            connectionLink: this.connectionLink,
            spectateLink: this.spectationAllowed ? this.createSpectateLink() : undefined,
            gameType: this.matchmakingType,
            userWhoMutedChat: this.userWhoMutedChat,
            gameFormat: this.gameFormat,
            rematchRequest: this.rematchRequest,
            matchingCountdownText: this.matchingCountdownText,
            cardPool: this.cardPool,
            winHistory: this.getWinHistoryForClient(),
            hasConfirmedNextGame: this.gamesToWinMode === GamesToWinMode.BestOfThree && user
                ? this.bo3NextGameConfirmedBy?.has(user.id) ?? false
                : undefined,
            sideboardTimeoutStatus: this.bo3LobbyReadyTimer?.timeRemainingStatus,
            isLimitedMatch: this.limitedMatch != null,
            botsAllowed: this.botsAllowed,
            diplomatAllowed: this.diplomatAllowed,
            moveNotesAllowed: this.server.moveNotes != null,
            thinkingBotId: this.botDriver?.thinkingPlayerId ?? null,
            teamsAllowed: this.teamsAllowed,
            slowModeAllowed: this.slowModeAllowed,
            settings: {
                teams: this.teamsEnabled,
                requestUndo: this.undoMode === UndoMode.Request,
                allowSpectators: this.allowSpectators,
                extraBaseHp: this.houseRules.extraBaseHp,
                creditCounter: this.houseRules.creditCounter,
                restoreCounter: this.houseRules.restoreCounter,
                slowMode: this.slowMode,
            },
        };
    }

    private isUserChatDisabled(user: LobbyUserWrapper): boolean {
        const lobbyChatMuted = user.id === this.userWhoMutedChat;

        return this.isUserModerationMuted(user) || lobbyChatMuted || this.hasUserDisabledChatInPreferences(user);
    }

    private isUserModerationMuted(user: LobbyUserWrapper): boolean {
        const isLegacyModerationMuted = this.getLobbyUserAccount(user)?.getModeration()?.moderationType === ModerationType.Mute;
        const isModActionMuted = this.server.modActionService?.isPlayerMuted(user.id) ?? false;

        return isLegacyModerationMuted || isModActionMuted;
    }

    private hasUserDisabledChatInPreferences(user: LobbyUserWrapper): boolean {
        return !this.isPrivate && this.getLobbyUserAccount(user)?.getPreferences()?.gameOptions?.muteChat === true;
    }

    /** The user's account, or `undefined` for a user created ahead of their first socket connection. */
    private getLobbyUserAccount(user: LobbyUserWrapper): User | undefined {
        return user.socket?.user ?? user.user;
    }

    /** Matches the `authenticated` flag the client receives. */
    private isLobbyUserAnonymous(user: LobbyUserWrapper): boolean {
        const account = this.getLobbyUserAccount(user);
        return !!account && !account.isAuthenticatedUser();
    }

    /**
     * Server-side copy of the client's chat rules (`getChatDisabledInfo` in both `Chat` and `ChatDrawer`),
     * so a modified client cannot send messages the official client would not let it send.
     */
    private getChatBlockedReason(sender: LobbyUserWrapper): string | null {
        if (this.isPrivate) {
            return null;
        }

        const otherUsers = this.users.filter((u) => u.id !== sender.id);

        if (!this.config.allowAnonymousChat && this.isLobbyUserAnonymous(sender)) {
            return 'sender is anonymous';
        }
        if (this.isUserModerationMuted(sender)) {
            return 'sender is muted';
        }
        if (!this.config.allowAnonymousChat && otherUsers.some((user) => this.isLobbyUserAnonymous(user))) {
            return 'opponent is anonymous';
        }
        if (sender.id === this.userWhoMutedChat) {
            return 'sender muted the lobby chat';
        }
        if (this.hasUserDisabledChatInPreferences(sender)) {
            return 'sender disabled chat in preferences';
        }
        if (otherUsers.some((user) => this.isUserChatDisabled(user))) {
            return 'opponent has chat disabled';
        }

        return null;
    }

    /** Returns whether the user may chat, logging a warning if not. */
    private checkUserCanChat(userId: string, context: string): boolean {
        const sender = this.users.find((u) => u.id === userId);
        if (!sender) {
            return false;
        }

        const blockedReason = this.getChatBlockedReason(sender);
        if (blockedReason) {
            logger.warn(`Lobby: dropped ${context} from user ${userId}: ${blockedReason}`, { lobbyId: this.id, userId });
            return false;
        }

        return true;
    }

    private buildLobbyUserData(user: LobbyUserWrapper, fullData = false) {
        const authenticatedStatus = user.socket?.user.isAuthenticatedUser();

        const previousAuthenticatedStatus = this.previousAuthenticatedStatusByUser.get(user.id);
        if (previousAuthenticatedStatus != null && previousAuthenticatedStatus !== authenticatedStatus) {
            const prevAuthProps = { authenticated: previousAuthenticatedStatus, username: user.username };
            const newAuthProps = { authenticated: authenticatedStatus, username: user.socket.user.getUsername() };

            logger.warn(`Lobby: user ${user.id} authentication status changed. Previous value: ${JSON.stringify(prevAuthProps)}, new value: ${JSON.stringify(newAuthProps)}`, { lobbyId: this.id, userId: user.id });
        }

        this.previousAuthenticatedStatusByUser.set(user.id, authenticatedStatus);

        const basicData = {
            id: user.id,
            username: user.username,
            state: user.state,
            ready: user.ready,
            authenticated: authenticatedStatus,
            chatDisabled: this.isUserChatDisabled(user),
            ...(user.bot ? { isBot: true, botStrategy: user.bot.strategy } : {}),
        };

        const extendedData = fullData ? {
            deck: user.deck?.getDecklist(),
            reportedBugs: user.reportedBugs,
            deckErrors: user.deckValidationErrors,
            importDeckErrors: user.importDeckValidationErrors,
            unimplementedCards: this.deckValidator.getUnimplementedCardsInDeck(user.deck?.getDecklist()),
            minDeckSize: user.deck?.base.id ? this.deckValidator.getMinimumSideboardedDeckSize(user.deck?.base.id, this.format) : 50,
            maxSideBoard: DeckValidator.getMaxSideboardSize(this.format, this.cardPool),
        } : {
            deck: user.deck?.getLeaderBase(),
        };

        return { ...basicData, ...extendedData };
    }


    public getLastActivityForUser(userId: string): Date | null {
        return this.userLastActivity.get(userId);
    }

    /** When anyone last did something in this lobby, or when it was created if nobody has yet */
    public getLastActivity(): Date {
        let lastActivity = this.lobbyCreateTime;
        for (const activity of this.userLastActivity.values()) {
            if (activity > lastActivity) {
                lastActivity = activity;
            }
        }
        return lastActivity;
    }

    private createLobbyLink(): string {
        return `${this.config.clientBaseUrl}/lobby?lobbyId=${this._id}`;
    }

    private createSpectateLink(): string {
        return `${this.config.clientBaseUrl}/spectate?lobbyId=${this._id}`;
    }

    private updateUserLastActivity(id: string): void {
        // if we received a message we know the user is connected
        this.getUser(id).state = 'connected';

        this.recordUserActivity(id);
    }

    /** Records that the user did something now, which says nothing about whether they are connected. */
    private recordUserActivity(id: string): void {
        this.userLastActivity.set(id, this.scheduler.currentDate());
    }

    public hasPlayer(id: string) {
        return this.users.some((u) => u.id === id);
    }

    public createLobbyUser(user: User, decklist = null, matchmakingSearchContext?: IMatchmakingSearchContext): void {
        const existingUser = this.users.find((u) => u.id === user.getId());
        const deck = decklist ? new Deck(decklist, this.cardDataGetter) : null;
        if (existingUser) {
            existingUser.deck = deck;
            if (matchmakingSearchContext) {
                existingUser.matchmakingSearchContext = matchmakingSearchContext;
            }
            return;
        }
        this.users.push(({
            id: user.getId(),
            username: user.getUsername(),
            state: null,
            ready: false,
            socket: null,
            deckValidationErrors: deck
                ? this.deckValidator.validateInternalDeck(deck.getDecklist(), { format: this.gameFormat, cardPool: this.cardPool })
                : {},
            deck,
            matchmakingSearchContext,
            reportedBugs: 0
        }));
        logger.info(`Lobby: creating username: ${user.getUsername()}, id: ${user.getId()} and adding to users list (${this.users.length} user(s))`, { lobbyId: this.id, userName: user.getUsername(), userId: user.getId() });
        this.gameChat.addMessage('{0} has created and joined the lobby', this.lobbyChatPlayer({ id: user.getId(), username: user.getUsername() }));

        // the user has a seat but no socket yet, so they count as connected only once their socket arrives
        this.recordUserActivity(user.getId());
    }

    /** {@link startConnectWindow} for the lobby's owner, seated by `create-lobby` before their client connects */
    public startOwnerConnectWindow(): void {
        this.startConnectWindow(this.lobbyOwnerId);
    }

    /**
     * Gives a user who was seated before their client connects {@link OwnerConnectWindowMs} to connect.
     * One who has not connected by then is let go as one whose connection dropped would be, and the lobby with them if
     * nobody else is in it.
     */
    public startConnectWindow(userId: string): void {
        Contract.assertTrue(this.hasPlayer(userId), `Lobby ${this.id} has no user ${userId} to wait for`);

        this.cancelConnectWindow(userId);
        this.connectWindows.set(userId, this.buildSafeTimeout(() => {
            this.connectWindows.delete(userId);
            if (this.users.some((u) => u.id === userId && !u.socket)) {
                logger.info(`Lobby: user ${userId} did not connect within ${Lobby.OwnerConnectWindowMs / 1000}s, removing them`, { lobbyId: this.id, userId });
                this.server.removeUserWhoNeverConnected(this, userId);
            }
        }, Lobby.OwnerConnectWindowMs, 'Lobby: error removing a user who never connected'));
    }

    private cancelConnectWindow(userId: string): void {
        this.connectWindows.get(userId)?.cancel();
        this.connectWindows.delete(userId);
    }

    public addSpectator(user: User, socket: Socket): void {
        const existingSpectator = this.spectators.find((s) => s.id === user.getId());
        const existingPlayer = this.users.find((s) => s.id === user.getId());
        if (existingPlayer) {
            // we remove the player and disconnect since the user should not come here
            this.removeUser(user.getId());
            socket.disconnect();
            return;
        }

        // Remove any existing lobby listeners if spectator already existed and reconnected
        if (socket.eventContainsListener('lobby')) {
            socket.removeEventsListeners(['lobby']);
        }

        // Limited lobby message handling for spectators
        socket.registerEvent('lobby', (socket, command, ...args) => this.onSpectatorLobbyMessage(socket, command, ...args));

        // development: a game of bots starts once its watcher is here (before they are sent the state saying so)
        if (user.getId() === this.botWatcherId && !this.botWatcherArrived) {
            this.botWatcherArrived = true;
            this.botDriver?.resume();
        }

        const countBefore = this.getSpectatorSummary().count;
        if (!existingSpectator) {
            this.spectators.push({
                id: user.getId(),
                username: user.getUsername(),
                socket,
                user: socket.user,
                state: 'connected'
            });

            // a spectator joining a game under way sees only the end of its log; one returning inside the grace window
            // keeps where theirs started
            if (this.game) {
                this.game.startMessageLogAt(user.getId(), SpectatorView.logStartForJoiningSpectator(this.game.messages));
            }
        } else {
            existingSpectator.state = 'connected';
            this.checkUpdateSocket(existingSpectator, socket);
        }

        const pushedToEveryone = this.onSpectatorCountMaybeChanged(countBefore);


        // between games a push reaches only the players, and during a game one made now has already sent this
        // spectator the game state
        if (!this.game) {
            this.sendLobbyStateToSpectator(socket);
        } else if (!pushedToEveryone) {
            this.sendGameStateToSpectator(socket, user.getId());
        }
        logger.info(`Lobby: adding spectator: ${user.getUsername()}, id: ${user.getId()} (${this.spectators.length} spectator(s))`, { lobbyId: this.id, userName: user.getUsername(), userId: user.getId() });
    }

    private checkUpdateSocket(user: LobbyUserWrapper | LobbySpectatorWrapper, socket: Socket): void {
        // clean up disconnect handlers on the old socket before removing it
        if (user.socket && user.socket.id !== socket.id) {
            user.socket.removeEventsListeners(['disconnect']);
            user.socket.disconnect();
        }
        user.socket = socket;
    }

    public removeSpectator(id: string): void {
        const spectator = this.spectators.find((s) => s.id === id);
        if (!spectator) {
            // TODO: re-add this if we want to start doing verbose logging
            // logger.info(`Attempted to remove spectator from Lobby ${this.id}, but they were not found`);
            return;
        }
        const countBefore = this.getSpectatorSummary().count;
        this.spectators = this.spectators.filter((s) => s.id !== id);
        logger.info(`Lobby: removing spectator: ${spectator.username}, id: ${spectator.id}. Spectator count = ${this.spectators.length}`, { lobbyId: this.id, userName: spectator.username, userId: spectator.id });
        this.onSpectatorCountMaybeChanged(countBefore);
    }

    public async addLobbyUserAsync(user: User, socket: Socket): Promise<void> {
        const existingUser = this.users.find((u) => u.id === user.getId());
        const existingSpectator = this.spectators.find((s) => s.id === user.getId());
        if (existingSpectator) {
            // we remove the spectator and disconnect since the user should not come here
            this.removeSpectator(user.getId());
            socket.disconnect();
            return Promise.resolve();
        }

        Contract.assertFalse(!existingUser && this.isFilled(), `Attempting to add user ${user.getId()} to lobby ${this.id}, but the lobby already has ${this.users.length} users`);

        // we check if listeners for the events already exist
        if (socket.eventContainsListener('game') || socket.eventContainsListener('lobby')) {
            socket.removeEventsListeners(['game', 'lobby']);
        }

        socket.registerEvent('game', (socket, command, ...args) => this.onGameMessage(socket, command, ...args));
        socket.registerEvent('lobby', (socket, command, ...args) => this.onLobbyMessage(socket, command, ...args));

        this.cancelConnectWindow(user.getId());

        if (existingUser) {
            existingUser.state = 'connected';
            this.checkUpdateSocket(existingUser, socket);
            logger.info(`Lobby: setting state to connected for existing user ${user.getId()} with socket id ${socket.id}`, { lobbyId: this.id, userName: user.getUsername(), userId: user.getId() });
        } else {
            this.users.push({
                id: user.getId(),
                username: user.getUsername(),
                state: 'connected',
                ready: false,
                socket,
                user: socket.user,
                reportedBugs: 0
            });
            logger.info(`Lobby: adding username: ${user.getUsername()}, id: ${user.getId()}, socket id: ${socket.id} to users list (${this.users.length} user(s))`, { lobbyId: this.id, userName: user.getUsername(), userId: user.getId() });
            this.gameChat.addMessage('{0} has joined the lobby', this.lobbyChatPlayer({ id: user.getId(), username: user.getUsername() }));
        }

        this.updateUserLastActivity(user.getId());

        // if the game is already going, send lobby and game state and stop here
        if (this.game) {
            this.sendLobbyState();
            this.sendGameState(this.game);
            return Promise.resolve();
        }

        if (this.matchmakingType === MatchmakingType.Quick) {
            if (!socket.eventContainsListener('requeue')) {
                socket.registerEvent(
                    'requeue',
                    () => {
                        if (!existingUser?.deck || !existingUser.deck.originalDeckList) {
                            logger.error(`Lobby: Cannot requeue user ${user.getId()} - no deck found`, { lobbyId: this.id, userId: user.getId() });
                            socket.send('connection_error', 'Unable to requeue: deck not found');
                            return;
                        }
                        this.server.requeueUser(
                            socket,
                            this.queueFormatKey,
                            user,
                            existingUser.deck.originalDeckList,
                            existingUser.matchmakingSearchContext?.preference
                        );
                    }
                );
            }

            if (this.matchingCountdownTask == null) {
                await this.quickLobbyCountdownAsync();
            }

            this.sendLobbyState();

            return Promise.resolve();
        }

        // do a check to make sure that the lobby owner is still registered in the lobby. if not, set the incoming user as the new lobby owner.
        if (this.server.getUserLobbyId(this.lobbyOwnerId) !== this.id) {
            logger.warn(`Lobby: owner ${this.lobbyOwnerId} is not in the lobby, setting new lobby owner to ${user.getId()}`, { lobbyId: this.id, userName: user.getUsername(), userId: user.getId() });
            this.removeUser(this.lobbyOwnerId);
            this.lobbyOwnerId = user.getId();
        }

        if (this.limitedMatch && this.isFilled() && this.users.every((u) => u.state === 'connected')) {
            return this.startNewGameAsync();
        }

        this.sendLobbyState();

        return Promise.resolve();
    }

    private quickLobbyCountdownAsync(remainingSeconds = Lobby.QuickLobbyCountdownStartSeconds) {
        if (remainingSeconds > -1) {
            this.matchingCountdownText = `Starts in ${remainingSeconds}`;
        } else if (remainingSeconds > -4) {
            this.matchingCountdownText = 'Waiting for opponent to connect...';

            if (this.users.length >= this.minPlayers && this.users.every((u) => u.state === 'connected')) {
                return this.startNewGameAsync();
            }

            this.sendLobbyState(true);
        } else {
            logger.warn('Lobby: a matched player failed to connect within 3s, removing lobby and requeuing the players who did', { lobbyId: this.id });

            // whoever is not connected now has left the match, as one whose connection stayed down would have
            for (const user of this.users.filter((u) => u.state !== 'connected')) {
                this.server.removePlayerWhoLeftMatch(this, user.id);
            }
            this.handleMatchmakingDisconnect();
            return Promise.resolve();
        }

        this.matchingCountdownTask =
            this.buildSafeTimeout(() => this.quickLobbyCountdownAsync(remainingSeconds - 1), Lobby.QuickLobbyCountdownTickMs, 'Lobby: error during quick lobby countdown');

        this.sendLobbyState(true);
        return Promise.resolve();
    }

    private async setReadyStatus(socket: Socket, ...args) {
        rejectCommandUnless(args.length === 1 && typeof args[0] === 'boolean', CommandRejectionReason.InvalidArguments, 'the ready status is not a boolean');
        const currentUser = this.users.find((u) => u.id === socket.user.getId());
        if (!currentUser) {
            return;
        }
        currentUser.ready = args[0];
        logger.info(`Lobby: user ${currentUser.username} set ready status: ${args[0]}`, { lobbyId: this.id, userName: currentUser.username, userId: currentUser.id });
        this.gameChat.addAlert(AlertType.ReadyStatus, `{0} is ${args[0] ? 'ready to start' : 'not ready to start'}`, this.lobbyChatPlayer(currentUser));
        this.updateUserLastActivity(currentUser.id);

        // For Bo3 games after game 1, manage the lobby ready timer based on ready state
        this.manageBo3LobbyReadyTimer();

        // For Bo3 games after game 1, automatically start when both players are ready
        if (
            this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree &&
            this.winHistory.currentGameNumber > 1 &&
            this.users.length >= this.minPlayers &&
            this.users.every((u) => u.ready)
        ) {
            await this.startNewGameAsync();
        }
    }

    /**
     * Manages the Bo3 lobby ready timer based on player ready state.
     * - Starts the timer when the first player readies up
     * - Stops the timer if both players become unready
     * - Timer duration is dynamic: default 30s, but guarantees minimum 60s from lobby load
     */
    private manageBo3LobbyReadyTimer(): void {
        if (
            this.winHistory.gamesToWinMode !== GamesToWinMode.BestOfThree ||
            this.winHistory.currentGameNumber <= 1 ||
            !this.bo3LobbyReadyTimer
        ) {
            return;
        }

        const readyCount = this.users.filter((u) => u.ready).length;

        if (readyCount === 0 && this.bo3LobbyReadyTimer.isRunning) {
            // Both players unready - stop the timer
            this.bo3LobbyReadyTimer.stop();
            this.gameChat.addAlert(AlertType.Notification, 'Timer stopped. It will be reset when a player is ready.');
            logger.info('Lobby: Bo3 lobby ready timer stopped - no players ready', { lobbyId: this.id });
        } else if (readyCount === 1 && !this.bo3LobbyReadyTimer.isRunning) {
            // First player ready - calculate dynamic timer duration
            // Default: 30 seconds, but guarantee minimum 120 seconds from lobby load
            const defaultDurationSeconds = 30;
            const minimumTotalSeconds = 120;
            const elapsedSeconds = this.bo3LobbyLoadedAt
                ? Math.floor((this.scheduler.now() - this.bo3LobbyLoadedAt.getTime()) / 1000)
                : 0;
            const timerDurationSeconds = Math.max(defaultDurationSeconds, minimumTotalSeconds - elapsedSeconds);

            this.bo3LobbyReadyTimer.start(timerDurationSeconds);
            this.gameChat.addAlert(AlertType.Warning, `Timer started because a player has readied. Both players must be readied within ${timerDurationSeconds} seconds.`);
            logger.info(`Lobby: Bo3 lobby ready timer started with ${timerDurationSeconds}s - first player ready`, { lobbyId: this.id, elapsedSeconds, timerDurationSeconds });
        }

        this.sendLobbyState();
    }

    private sendChatMessage(socket: Socket, ...args) {
        const existingUser = this.users.find((u) => u.id === socket.user.getId());
        Contract.assertNotNullLike(existingUser, `Unable to find user with id ${socket.user.getId()} in lobby ${this.id}`);
        rejectCommandUnless(
            args.length === 1 && isChatMessage(args[0]),
            CommandRejectionReason.InvalidArguments,
            `the chat message is not a string of at most ${maxChatMessageLength} characters`
        );
        if (!existingUser || !this.checkUserCanChat(existingUser.id, 'lobby chat message')) {
            return;
        }

        this.gameChat.addChatMessage(existingUser, args[0]);
        this.sendLobbyState();
    }

    private muteChat(socket: Socket): void {
        this.userWhoMutedChat = socket.user.getId();
        this.sendLobbyState();
    }

    private async requestRematch(socket: Socket, ...args: any[]): Promise<void> {
        rejectCommandUnless(args.length === 1 && EnumHelpers.isEnumValue(args[0], RematchMode), CommandRejectionReason.InvalidArguments, 'not a rematch mode');
        const mode: RematchMode = args[0];
        rejectCommandUnless(!this.isGameBeingPlayed, CommandRejectionReason.NotAllowed, 'a game is in progress');

        // Validate mode transitions based on current game mode
        switch (this.gamesToWinMode) {
            case GamesToWinMode.BestOfOne:
                rejectCommandUnless(
                    mode === RematchMode.Regular || mode === RematchMode.Reset || mode === RematchMode.Bo1ConvertToBo3,
                    CommandRejectionReason.NotAllowed,
                    'that kind of rematch is not offered after a best-of-one game'
                );
                rejectCommandUnless(
                    !this.limitedMatch || mode === RematchMode.Reset,
                    CommandRejectionReason.NotAllowed,
                    'players at a Sealed or Draft table change their decks there, not in the lobby'
                );
                // Twin Suns (3-4 players) is played as single games only
                rejectCommandUnless(
                    !(mode === RematchMode.Bo1ConvertToBo3 && this.gameFormat === SwuGameFormat.TwinSuns),
                    CommandRejectionReason.NotAllowed,
                    'a Twin Suns game cannot become a best-of-three match'
                );
                break;
            case GamesToWinMode.BestOfThree:
                // Bo3 mode - only NewBo3 is allowed for rematch (regular/reset should use proceedToNextBo3Game)
                rejectCommandUnless(mode === RematchMode.NewBo3, CommandRejectionReason.NotAllowed, 'only a new set is offered after a best-of-three set');
                break;
            default:
                Contract.fail(`Unknown games to win mode: ${this.gamesToWinMode}`);
        }

        const user = this.getUser(socket.user.getId());

        // Set the rematch request property (allow only one request at a time)
        if (!this.rematchRequest) {
            this.rematchRequest = {
                initiator: user.id,
                mode,
            };
            logger.info(`Lobby: user ${socket.user.getId()} requested a rematch (${mode})`, { lobbyId: this.id, userName: user.username, userId: user.id });

            let alertMessage: string;
            switch (mode) {
                case RematchMode.Reset:
                    alertMessage = '{0} has requested a quick rematch!';
                    break;
                case RematchMode.Bo1ConvertToBo3:
                    alertMessage = '{0} has requested to convert to a best-of-three match!';
                    break;
                case RematchMode.NewBo3:
                    alertMessage = '{0} has requested a new best-of-three match!';
                    break;
                case RematchMode.Regular:
                    alertMessage = '{0} has requested a rematch!';
                    break;
                default:
                    Contract.fail(`Unknown rematch mode: ${mode}`);
            }

            if (this.game) {
                this.game.addAlert(AlertType.Notification, alertMessage, this.game.getPlayerById(user.id));
            } else {
                this.gameChat.addAlert(AlertType.Notification, alertMessage, this.lobbyChatPlayer(user));
            }

            // Track B: bots accept a rematch at once, so a player alone with bots isn't left waiting for an answer
            if (this.humanUsers.length === 1) {
                if (this.limitedMatch) {
                    rejectCommandUnless(this.isFilled(), CommandRejectionReason.NotAllowed, 'the other player has left');
                    await this.startNewGameAsync();
                } else {
                    this.startRematch();
                }
                return;
            }
        }
        this.sendLobbyState();
    }

    /** The `rematch` command: a player accepts the rematch the other player asked for, once no game is in progress. */
    private rematch(socket: Socket) {
        rejectCommandUnless(!this.isGameBeingPlayed, CommandRejectionReason.NotAllowed, 'a game is in progress');
        rejectCommandUnless(this.rematchRequest != null, CommandRejectionReason.NotAllowed, 'no rematch has been asked for');
        rejectCommandUnless(this.rematchRequest.initiator !== socket.user.getId(), CommandRejectionReason.NotAllowed, 'a rematch is accepted by the other player');

        this.startRematch();
    }

    /** Takes the lobby back to before a game, for the rematch asked for ({@link rematchRequest}). */
    private startRematch() {
        const mode = this.rematchRequest.mode;

        // Clear the rematch request and reset the game.
        this.rematchRequest = null;
        this.replaceGame(null);
        if (this.matchmakingType === MatchmakingType.Quick) {
            this.matchmakingType = MatchmakingType.PublicLobby;
        }

        // Handle win history based on rematch mode
        switch (mode) {
            case RematchMode.Bo1ConvertToBo3: {
                // Convert Bo1 to Bo3, using previous winner as first game result
                Contract.assertTrue(this.winHistory.gamesToWinMode === GamesToWinMode.BestOfOne, 'Cannot convert to Bo3 from non-Bo1 mode');
                const previousWinnerId = this.winHistory.lastWinnerId;
                this.initializeBo3History(previousWinnerId);
                break;
            }
            case RematchMode.NewBo3:
                // Start a fresh Bo3 set
                this.initializeBo3History();
                this.resetSideboards();
                break;
            case RematchMode.Regular:
            case RematchMode.Reset:
                // Keep existing win history mode (Bo1 stays Bo1)
                // For Bo1, lastWinnerId is already set by handleGameEnd
                // Clear Bo3 confirmation tracking since we're staying in Bo1
                this.bo3NextGameConfirmedBy = undefined;
                break;
            default:
                Contract.fail(`Unknown rematch mode: ${mode}`);
        }

        // Clear the 'ready' state for all users (a bot is always ready).
        this.users.forEach((user) => {
            user.ready = !!user.bot;
        });
        this.sendLobbyState();
    }

    /**
     * RPC method for proceeding to the next game in a Bo3 set.
     * Both players must call this method to confirm they are ready to proceed.
     * The winner is determined server-side from the game state.
     */
    private proceedToNextBo3Game(socket: Socket): void {
        Contract.assertTrue(this.gamesToWinMode === GamesToWinMode.BestOfThree);
        Contract.assertNotNullLike(this.game, 'Cannot proceed to next game when no game exists');
        Contract.assertTrue(this.game.finishedAt != null, 'Cannot proceed to next game when current game has not finished');
        Contract.assertNotNullLike(this.bo3NextGameConfirmedBy, 'Bo3 confirmation tracking not initialized');

        const userId = socket.user.getId();
        const user = this.getUser(userId);

        // Add this user to the confirmed set
        this.bo3NextGameConfirmedBy.add(userId);
        logger.info(`Lobby: user ${user.username} confirmed proceeding to next Bo3 game`, { lobbyId: this.id, userName: user.username, userId: user.id });

        // Send game message so opponent can see this player confirmed
        this.game.addMessage('{0} is ready to proceed to the next game.', this.game.getPlayerById(userId));

        // Check if both players have confirmed
        if (this.bo3NextGameConfirmedBy.size >= 2) {
            this.transitionToNextBo3Game('Both players confirmed');
        } else {
            this.gameChat.addAlert(AlertType.Notification, '{0} is ready for the next game.', this.lobbyChatPlayer(user));
            this.sendLobbyState();
        }
    }

    /**
     * Concedes the entire Bo3 set. If there's an active game, it will be conceded first.
     * This records the set as conceded by the player.
     */
    private concedeBo3(socket: Socket): void {
        const userId = socket.user.getId();
        this.concedeBo3ByUserId(userId);
    }

    /**
     * Core implementation for conceding a Bo3 set by user ID.
     * Can be called from RPC (via concedeBo3) or internally (e.g., from removeUser).
     */
    private concedeBo3ByUserId(userId: string): void {
        Contract.assertFalse(
            this.gamesToWinMode === GamesToWinMode.BestOfOne,
            'Cannot concede Bo3 set when in Bo1 mode'
        );
        Contract.assertTrue(this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree);

        const user = this.getUser(userId);

        // If there's an active game that hasn't finished and no winner has been determined yet, concede it first
        // (Skip if game already has a winner, e.g., from timeout - endGame guard will prevent double-recording)
        if (this.game && this.game.finishedAt == null && !this.game.isEnded) {
            this.game.concede(userId);
        }

        // Only mark as conceded if the set isn't already decided
        if (!this.winHistory.setEndResult) {
            // Record that this player conceded the set
            this.winHistory.setEndResult = {
                endedReason: Bo3SetEndedReason.Concede,
                concedingPlayerId: userId
            };
        }

        // Add message to game chat if game exists
        if (this.game) {
            this.game.gameChat.addMessage('{0} concedes the best-of-three set', this.game.getPlayerById(userId));
            this.sendGameState(this.game);
        } else {
            this.gameChat.addMessage('{0} has conceded the set.', this.lobbyChatPlayer(user));
        }

        logger.info(`Lobby: user ${user.username} conceded the Bo3 set`, { lobbyId: this.id, userName: user.username, userId: user.id });

        this.sendLobbyState();
    }

    private resetSideboards() {
        for (const user of this.users) {
            if (user.deck) {
                user.deck.resetSideboard();
            }
        }
    }

    /**
     * Records the result of the current game into win history.
     * Reads winner from game.winnerNames (server-authoritative).
     * @param gamesToWinMode The game mode to record the result for
     */
    private recordGameResult(gamesToWinMode: GamesToWinMode): void {
        Contract.assertNotNullLike(this.game, 'Cannot record game result when no game exists');
        Contract.assertTrue(this.winHistory.gamesToWinMode === gamesToWinMode, `recordGameResult called with ${gamesToWinMode} but winHistory is ${this.winHistory.gamesToWinMode}`);

        const winnerNames = this.game.winnerNames;
        let winnerId: string | 'draw' | null = null;

        if (winnerNames.length > 1) {
            // Draw - both players' names are in winnerNames
            winnerId = 'draw';
        } else if (winnerNames.length === 1) {
            // Single winner - find the player ID by name
            const winnerName = winnerNames[0];
            const winner = this.game.getPlayers().find((p) => p.name === winnerName);
            Contract.assertNotNullLike(winner, `Could not find player with name ${winnerName}`);
            winnerId = winner.id;
        }

        switch (gamesToWinMode) {
            case GamesToWinMode.BestOfOne: {
                Contract.assertTrue(this.winHistory.gamesToWinMode === GamesToWinMode.BestOfOne);
                if (winnerId) {
                    this.winHistory.lastWinnerId = winnerId;
                    logger.info(`Lobby: Bo1 game ${winnerId === 'draw' ? 'ended in a draw' : `won by ${winnerId}`}`, { lobbyId: this.id });
                } else {
                    logger.warn('Lobby: Game finished but no winner names recorded', { lobbyId: this.id });
                }
                break;
            }
            case GamesToWinMode.BestOfThree: {
                Contract.assertTrue(this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree);
                if (winnerId) {
                    this.winHistory.winnerIdsInOrder.push(winnerId);
                    logger.info(`Lobby: Bo3 game ${this.winHistory.winnerIdsInOrder.length} ${winnerId === 'draw' ? 'ended in a draw' : `won by ${winnerId}`}`, { lobbyId: this.id });
                } else {
                    Contract.fail('Game finished but no winner names recorded');
                }
                break;
            }
            default:
                Contract.fail(`Unknown games to win mode: ${gamesToWinMode}`);
        }
    }

    private changeDeck(socket: Socket, ...args) {
        this.changeDeckForUser(socket.user.getId(), args[0]);
    }

    /**
     * Applies a deck-change for the given user in this lobby. Used by both the
     * `changeDeck` socket handler and the lobby-scoped REST endpoint
     * (`POST /api/lobby/:lobbyId/change-deck`). Throws if the lobby is in a
     * Bo3 game ≥ 2 state where deck-changes are disallowed; callers should
     * translate that to an appropriate user-facing error.
     */
    public changeDeckForUser(userId: string, deck: ISwuDbFormatDecklist): IDeckValidationFailures | undefined {
        // Changing decks is not allowed after game 1 in a Bo3 set
        if (this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree && this.winHistory.currentGameNumber >= 2) {
            throw new Error('Changing decks is not allowed after game 1 in a Bo3 set');
        }

        const activeUser = this.users.find((u) => u.id === userId);
        Contract.assertNotNullLike(activeUser, `Lobby.changeDeckForUser: user ${userId} not found in lobby ${this.id}`);

        // we check if the deck is valid.
        const validationProperties: IDeckValidationProperties = { format: this.gameFormat, cardPool: this.cardPool };
        activeUser.importDeckValidationErrors = this.deckValidator.validateSwuDbDeck(deck, validationProperties);

        // Determine which failures block accepting this deck as the active (playable) deck.
        // Quick lobbies auto-start with no editing step, so the deck must be immediately legal;
        // editable lobbies allow an in-progress deck since game start re-validates size.
        const blockingErrors = this.matchmakingType === MatchmakingType.Quick
            ? activeUser.importDeckValidationErrors
            : DeckValidator.filterOutSideboardingErrors(activeUser.importDeckValidationErrors);
        if (Object.keys(blockingErrors).length === 0) {
            activeUser.deck = new Deck(deck, this.cardDataGetter);
            activeUser.deckValidationErrors = this.deckValidator.validateInternalDeck(
                activeUser.deck.getDecklist(),
                validationProperties
            );

            // Track deck change for Bo1 first player selection
            if (this.winHistory.gamesToWinMode === GamesToWinMode.BestOfOne) {
                this.winHistory.deckChangedSinceLastGame = true;
            }
        }
        logger.info(`Lobby: user ${activeUser.username} changing deck`, { lobbyId: this.id, userName: activeUser.username, userId: activeUser.id });

        this.updateUserLastActivity(activeUser.id);

        return activeUser.importDeckValidationErrors;
    }

    private updateDeck(socket: Socket, ...args) {
        // Sideboarding is only allowed after game 1 in a Bo3 set
        rejectCommandUnless(
            !(this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree && this.winHistory.currentGameNumber <= 1),
            CommandRejectionReason.NotAllowed,
            'sideboarding is not allowed before game 2 of a best-of-three set'
        );

        const source = args[0];
        const cardId = args[1];

        rejectCommandUnless(EnumHelpers.isEnumValue(source, DecklistSection), CommandRejectionReason.InvalidArguments, 'the list is neither the deck nor the sideboard');

        const user = this.getUser(socket.user.getId());
        const userDeck = user.deck;
        rejectCommandUnless(userDeck != null, CommandRejectionReason.NotAllowed, 'the sender has no deck');
        rejectCommandUnless(userDeck.hasCopyIn(source, cardId), CommandRejectionReason.InvalidArguments, 'the card has no copy in that list');

        if (source === DecklistSection.Deck) {
            userDeck.moveToSideboard(cardId);
        } else {
            userDeck.moveToDeck(cardId);
        }
        // check deck for deckValidationErrors
        const validationProperties: IDeckValidationProperties = { format: this.gameFormat, cardPool: this.cardPool };
        user.deckValidationErrors = this.deckValidator.validateInternalDeck(
            userDeck.getDecklist(),
            validationProperties
        );
        // we need to clear any importDeckValidation errors otherwise they can persist
        user.importDeckValidationErrors = null;

        logger.info(`Lobby: user ${user.username} updating deck`, { lobbyId: this.id, userName: user.username, userId: user.id });

        this.updateUserLastActivity(user.id);
    }

    private typingState(socket: Socket, isTyping: boolean) {
        rejectCommandUnless(typeof isTyping === 'boolean', CommandRejectionReason.InvalidArguments, 'the typing state is not a boolean');

        const userId = socket.user.getId();
        if (isTyping && !this.checkUserCanChat(userId, 'typing state')) {
            return;
        }

        this.gameChat.setTypingState(userId, isTyping);
    }

    private getUser(id: string) {
        const user = this.users.find((u) => u.id === id);
        Contract.assertNotNullLike(user, `Unable to find user with id ${id} in lobby ${this.id}`);
        return user;
    }

    /**
     * Names a user in a lobby chat message as a player part, the way the engine names a `Player` in the game
     * chat. Pass it for a `{0}` placeholder rather than writing the username into the text, so that a client
     * can show the player by seat to someone who should not see their name.
     */
    private lobbyChatPlayer(user: Pick<LobbyUserWrapper, 'id' | 'username'>): IChatPlayer {
        return { id: user.id, name: user.username, type: ChatObjectType.Player };
    }

    public setUserDisconnected(id: string, socketId: string): void {
        const user = this.users.find((u) => u.id === id);
        if (user) {
            if (user.socket.id !== socketId) {
                return;
            }

            user.state = 'disconnected';
            this.gameChat.setTypingState(id, false);
            logger.info(`Lobby: setting user ${user.username} to disconnected on socket id ${socketId}`, { lobbyId: this.id, userName: user.username, userId: user.id });
        }

        const spectator = this.spectators.find((u) => u.id === id);
        if (spectator) {
            if (spectator.socket.id !== socketId) {
                return;
            }

            const countBefore = this.getSpectatorSummary().count;
            spectator.state = 'disconnected';
            logger.info(`Lobby: setting spectator ${spectator.username} to disconnected on socket id ${socketId}`, { lobbyId: this.id, userName: spectator.username, userId: spectator.id });
            this.onSpectatorCountMaybeChanged(countBefore);
        }
    }

    // TODO: right now "this.game === null" has a special meaning that this lobby already had a game and is either rematching or being
    // cleaned up. we need to refactor so that "null" doesn't have a special meaning separate from "undefined".
    public hasOngoingGame(): boolean {
        return this.game !== undefined;
    }

    public setLobbyOwner(id: string): void {
        this.lobbyOwnerId = id;
    }

    public getGamePreview() {
        if (!this.game) {
            return null;
        }
        try {
            if (this.users.length < 2) {
                return null;
            }
            const player1 = this.users[0];
            const player2 = this.users[1];
            // TSTODO: the client's game list shows two players; a Twin Suns game also lists the rest here
            const additionalPlayers = this.users.slice(2).map((user) => ({ leader: user.deck.leader, secondLeader: user.deck.secondLeader, base: user.deck.base }));

            return {
                id: this.id,
                isPrivate: this.isPrivate,
                allowSpectators: this.spectationAllowed,
                player1Leader: player1.deck.leader,
                player1SecondLeader: player1.deck.secondLeader,
                player1Base: player1.deck.base,
                player2Leader: player2.deck.leader,
                player2SecondLeader: player2.deck.secondLeader,
                player2Base: player2.deck.base,
                format: this.gameFormat,
                cardPool: this.cardPool,
                gamesToWinMode: this.gamesToWinMode,
                ...(additionalPlayers.length > 0 ? { additionalPlayers } : {}),
            };
        } catch (error) {
            logger.error('Lobby: error retrieving lobby game data',
                { error: { message: error.message, stack: error.stack }, lobbyId: this.id });
            return null;
        }
    }

    public isDisconnected(id: string, socketId: string): boolean {
        const user = this.users.find((u) => u.id === id);
        if (user) {
            return user.socket?.id === socketId && user.state === 'disconnected';
        }
        const spectator = this.spectators.find((u) => u.id === id);
        return spectator?.socket?.id === socketId && spectator?.state === 'disconnected';
    }

    /** How many players this lobby seats: 3-4 for Twin Suns, otherwise 2 */
    public get maxPlayers(): number {
        return getFormatPlayerCount(this.gameFormat).max;
    }

    /** The fewest players needed to start: 3 for Twin Suns, otherwise 2 */
    public get minPlayers(): number {
        return getFormatPlayerCount(this.gameFormat).min;
    }

    /** Whether a user other than `userId` in this lobby goes by `username` (ignoring case) */
    public hasOtherUserNamed(username: string, userId: string): boolean {
        return this.users.some((user) => user.id !== userId && user.username.toLowerCase() === username.toLowerCase());
    }

    public isFilled(): boolean {
        return this.users.length >= this.maxPlayers;
    }

    public hasConnectedPlayer(): boolean {
        return this.humanUsers.some((u) => u.state === 'connected');
    }

    public removeUser(id: string): void {
        const user = this.users.find((u) => u.id === id);
        if (user) {
            this.gameChat.addMessage('{0} has left the lobby', this.lobbyChatPlayer(user));
        } else {
            return;
        }

        // If we're in a Bo3 set and game 1 has started, concede the set for the leaving player (before removing them)
        // Players can freely leave before game 1 starts without forfeiting the set
        if (this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree && !this.winHistory.setEndResult) {
            const bo3SetHasStarted = this.winHistory.currentGameNumber > 1 || this.game != null;
            if (bo3SetHasStarted) {
                this.clearBo3TransitionTimer();
                this.bo3LobbyReadyTimer?.stop();
                this.concedeBo3ByUserId(id);
            }
        }

        // Record matchmaking entry for quick match to prevent immediate rematches (before removing user)
        this.tryRecordExpiringMatchmakingEntry(id);

        this.cancelConnectWindow(id);

        if (this.lobbyOwnerId === id) {
            const newOwner = this.users.find((u) => u.id !== id && !u.bot);
            this.lobbyOwnerId = newOwner?.id;
        }
        this.users = this.users.filter((u) => u.id !== id);
        logger.info(`Lobby: removing user ${user.username}, id: ${user.id}. User list size = ${this.users.length}`, { lobbyId: this.id, userName: user.username, userId: user.id });

        if (this.game) {
            this.game.addMessage('{0} has left the game', this.game.getPlayerById(id));
            if (formatUsesElimination(this.game.format)) {
                // Twin Suns: a player who leaves is eliminated, and the game goes on for everyone else
                this.game.concede(id);
            } else {
                const otherPlayer = this.users.find((u) => u.id !== id);
                if (otherPlayer) {
                    this.game.endGame(this.game.getPlayerById(otherPlayer.id), GameEndReason.PlayerLeft);
                }
            }
            this.sendGameState(this.game);
        }

        if (!this.game) {
            this.checkIncrementUsersLeftCount();
        }

        this.sendLobbyState();
    }

    private checkIncrementUsersLeftCount() {
        this.usersLeftCount++;
        if (this.usersLeftCount > 4) {
            const minutesSinceLobbyCreation = Math.floor((this.scheduler.now() - this.lobbyCreateTime.getTime()) / 1000 / 60);

            if (minutesSinceLobbyCreation >= 5) {
                logger.warn(`Lobby: cleaning lobby ${this.id} after more than 5 minutes of inactivity and 5 users left`, { lobbyId: this.id });
                this.server.removeLobby(this, 'Lobby timed out');
            }
        }
    }


    /** Whether no one is left in the lobby: bots don't count, so a lobby whose last person leaves is cleaned up */
    public isEmpty(): boolean {
        return this.humanUsers.length === 0;
    }

    /** Whether the user has lost their connection to this lobby (e.g. closed the tab) while no other person is in it */
    public isAbandonedBy(userId: string): boolean {
        const humans = this.humanUsers;
        return humans.length === 1 && humans[0].id === userId && humans[0].state === 'disconnected';
    }

    /** The players who are people rather than bots */
    private get humanUsers(): LobbyUserWrapper[] {
        return this.users.filter((user) => !user.bot);
    }

    /**
     * Records a matchmaking entry if this is a quick match, to prevent immediate rematches.
     * Uses the current time as the entry timestamp.
     */
    private tryRecordExpiringMatchmakingEntry(leavingPlayerId: string): void {
        if (this.matchmakingType !== MatchmakingType.Quick) {
            return;
        }

        const otherPlayer = this.users.find((u) => u.id !== leavingPlayerId);
        if (!otherPlayer) {
            return;
        }

        this.server.recordExpiringMatchmakingEntry(leavingPlayerId, otherPlayer.id, this.scheduler.now());
    }

    /**
     * Makes `game` the lobby's game (or leaves it with none), disposing of the one it had, so that nothing the old game
     * scheduled can act on the lobby afterwards.
     */
    private replaceGame(game: Game | null): void {
        if (this.game && this.game !== game) {
            this.game.dispose();
            // Track B: the old game's bots stop with it
            this.botDriver?.dispose();
            this.botDriver = undefined;
            this.botMoveWatch = undefined;
        }
        this.game = game;
        if (game) {
            this.spectatorView = SpectatorView.of(game);

            // whoever is already watching when a game begins sees all of it
            for (const spectator of this.spectators) {
                game.startMessageLogAt(spectator.id, 0);
            }
        }
    }

    public cleanLobby(): void {
        this.clearBo3TransitionTimer();
        this.bo3LobbyReadyTimer?.stop();

        // the quick-lobby countdown reschedules itself every second, so it has to be stopped here or
        // it keeps firing against an emptied lobby after cleanup
        if (this.matchingCountdownTask) {
            this.matchingCountdownTask.cancel();
            this.matchingCountdownTask = undefined;
        }

        this.spectatorSummaryCooldownTask?.cancel();
        this.spectatorSummaryCooldownTask = undefined;
        this.spectatorSummaryPushPending = false;

        [...this.connectWindows.keys()].forEach((userId) => this.cancelConnectWindow(userId));

        this.replaceGame(null);
        this.users = [];
        this.spectators = [];
        logger.info('Lobby: cleaning lobby', { lobbyId: this.id });
    }

    /** Sets up the lobby's game from `testSetupData`, a board in the `setupTestAsync` schema, played as `options` say. */
    public async startTestGameAsync(
        testSetupData: any,
        player1Info: Pick<IUser, 'id' | 'username'>,
        player2Info: Pick<IUser, 'id' | 'username'>,
        options: IScriptedGameOptions = {}
    ) {
        // cardPool and the undo mode are lobby settings, not board-setup options, so they are not passed on to the test
        // harness. The game runs the undo mode its lobby reports: `options.undoMode`, or else request mode for a setup
        // that asks for undo confirmation (`enableConfirmationToUndo`, as a setup file for `start-test-game` may), or else free
        const { cardPool, enableConfirmationToUndo, ...setupData } = testSetupData;
        const undoMode = options.undoMode ?? (enableConfirmationToUndo === true ? UndoMode.Request : UndoMode.Free);
        if (setupData.autoSingleTarget == null) {
            setupData.autoSingleTarget = false;
        }

        // Only a setup that pins a format gets its "name a card" options filtered, matching real games in that format
        const legalCardTitles = setupData.format != null
            ? this.deckValidator.getLegalCardTitles(this.gameFormat, this.cardPool)
            : undefined;

        Contract.assertNotNullLike(this.testGameBuilder, 'Attempting to start a test game but local test tools were not found');

        // TODO to address this a refactor and change router to lobby
        // eslint-disable-next-line
        const router = this;

        const game: Game = await this.testGameBuilder.setUpTestGameAsync(
            setupData,
            this.cardDataGetter,
            router,
            player1Info,
            player2Info,
            undoMode,
            legalCardTitles,
            options.actionTimers
                ? {
                    useActionTimer: true,
                    scheduler: this.scheduler,
                    // the board is set up before the lobby holds the game, so nothing is pushed until it does
                    pushUpdate: () => {
                        if (this.game) {
                            this.sendGameState(this.game);
                        }
                    },
                }
                : undefined
        );

        this.undoMode = undoMode;
        this.replaceGame(game);

        for (const player of this.game.getPlayers()) {
            const userWrapper = this.getUser(player.user.id);
            userWrapper.deck = player.lobbyDeck;

            logger.info(`Test deck synchronized for user: ${userWrapper.username}`);
        }
    }

    /**
     * The `startGameAsync` command. With no game in the lobby, its owner starts one once every player is ready. After a
     * game, the player who did not ask for a quick rematch accepts it with this, which starts the next game at once.
     * Nothing starts a game while one is being played.
     */
    private async startGameAsync(socket: Socket): Promise<void> {
        const userId = socket.user.getId();
        rejectCommandUnless(!this.hasGameInProgress, CommandRejectionReason.NotAllowed, 'a game is in progress');

        if (this.game) {
            rejectCommandUnless(
                this.rematchRequest?.mode === RematchMode.Reset && this.rematchRequest.initiator !== userId,
                CommandRejectionReason.NotAllowed,
                'after a game, only the opponent of the player who asked for a quick rematch starts the next one'
            );
        } else {
            rejectCommandUnless(userId === this.lobbyOwnerId, CommandRejectionReason.NotAllowed, 'only the lobby owner starts a game');
            rejectCommandUnless(this.users.length >= this.minPlayers && this.users.every((u) => u.ready), CommandRejectionReason.NotAllowed, 'every player must be ready');
        }

        await this.startNewGameAsync();
    }

    /** Starts a new game in the lobby, in place of any it had. Every way a game starts comes through here. */
    private async startNewGameAsync() {
        // a Twin Suns lobby can start once enough players have joined (3 of its 4 seats)
        if (this.users.length < this.minPlayers) {
            logger.warn(`Lobby: not starting game with ${this.users.length} player(s), at least ${this.minPlayers} needed`, { lobbyId: this.id });
            return;
        }

        // 2v2 Twin Suns needs two full teams
        const teams = this.currentTeams();
        if (teams && !teamsAreFull(teams)) {
            logger.warn('Lobby: not starting a 2v2 game without two teams of two', { lobbyId: this.id });
            this.gameChat.addAlert(AlertType.Warning, '2v2 Twin Suns needs two teams of two players to start');
            this.sendLobbyState();
            return;
        }

        // Authoritative deck-size gate. Various flows allow an undersized/oversized deck to be held
        // while editing (size errors are filtered at import time), so we re-validate here - the single
        // entry point for starting a game - to guarantee no game begins with an illegal deck.
        const usersWithInvalidDeckSize = this.getUsersWithInvalidDeckSize();
        if (usersWithInvalidDeckSize.length > 0) {
            this.handleInvalidDeckSizeAtStart(usersWithInvalidDeckSize);
            return;
        }

        try {
            this.bo3LobbyReadyTimer?.stop();
            this.rematchRequest = null;
            this.statsUpdateStatus.clear();

            const game = new Game(this.buildGameSettings(), { router: this });
            this.replaceGame(game);
            this.limitedMatch?.startGame(game.id);

            logger.info(`Lobby: starting game id: ${game.id}`, { lobbyId: this.id });

            // Initialize playerNames for Bo3 when game 1 starts (captures players before anyone can leave)
            if (this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree && this.winHistory.currentGameNumber === 1) {
                this.winHistory.playerNames = {};
                for (const user of this.users) {
                    this.winHistory.playerNames[user.id] = user.username;
                }
            }

            // Give each user the standard disconnect handler (longer timeout than during matchmaking); a bot has no socket
            this.humanUsers.forEach((user) => {
                this.server.registerDisconnect(user.socket, user.id);
            });

            // Ask each player's client for their screen resolution so we can log it for analytics.
            // Fire-and-forget; clients reply via the `reportScreenResolution` lobby command.
            this.requestScreenResolutionsForGameStart();

            // For each user, if they have a deck, select it in the game
            this.users.forEach((user) => {
                Contract.assertNotNullLike(user.deck, `User ${user.id} doesn't have a deck assigned at game start for lobby ${this.id}`);
                game.selectDeck(user.id, user.deck);
                if (!user.bot) {
                    game.attachLobbyUser(user.id, user.socket.user);
                }
            });
            await game.initialiseAsync();
            this.startBots(game);
            this.sendLobbyState(true);
            this.sendGameState(game);
        } catch (error) {
            if (this.matchmakingType === MatchmakingType.Quick) {
                logger.error(
                    'Lobby: error attempting to start matchmaking lobby, cancelling and requeueing users',
                    { error: { message: error.message, stack: error.stack }, lobbyId: this.id }
                );
                this.matchmakingFailed(error);

                this.discordDispatcher?.formatAndSendGameStartErrorAsync(
                    'Game failed to start, lobby closed',
                    error,
                    this.id,
                    this.gameFormat,
                    this.matchmakingType
                ).catch((e) => {
                    logger.error('Lobby: error sending game start error to discord', { error: { message: e.message, stack: e.stack }, lobbyId: this.id });
                });
            }
        }
    }

    /**
     * Deck-validation failures that indicate an illegal deck to actually play with (as opposed
     * to in-progress editing state). These are the failures that in-lobby flows filter out at
     * import time (deck size) or that could only be introduced by a later change such as the
     * lobby's format (Twin Suns leader-pair invariants), so they must be re-checked before a
     * game can start.
     */
    private static readonly startBlockingFailures: readonly DeckValidationFailureReason[] = [
        DeckValidationFailureReason.MinMainboardSizeNotMet,
        DeckValidationFailureReason.MinDecklistSizeNotMet,
        DeckValidationFailureReason.MaxSideboardSizeExceeded,
        DeckValidationFailureReason.MissingSecondLeader,
        DeckValidationFailureReason.MixedAlignmentLeaders,
        DeckValidationFailureReason.DuplicateLeaders,
    ];

    /**
     * Returns the lobby users whose active deck cannot legally start a game because of its size
     * (missing deck, undersized mainboard/decklist, or oversized sideboard) or a Twin Suns
     * leader-pair invariant (missing/duplicate/mismatched second leader). Also refreshes each
     * user's `deckValidationErrors` so the current state is surfaced to clients.
     */
    private getUsersWithInvalidDeckSize(): LobbyUserWrapper[] {
        const validationProperties: IDeckValidationProperties = { format: this.gameFormat, cardPool: this.cardPool };
        const invalidUsers: LobbyUserWrapper[] = [];

        for (const user of this.users) {
            if (!user.deck) {
                invalidUsers.push(user);
                continue;
            }

            const errors = this.deckValidator.validateInternalDeck(user.deck.getDecklist(), validationProperties);
            user.deckValidationErrors = errors;

            if (Lobby.startBlockingFailures.some((reason) => reason in errors)) {
                invalidUsers.push(user);
            }
        }

        return invalidUsers;
    }

    /**
     * Handles the case where one or more players cannot legally start due to deck size. Quick
     * lobbies have no in-lobby editing step, so they are torn down and both players are requeued
     * (requeue re-validates decks without filtering size errors, rejecting any tampered deck).
     * Editable lobbies are kept open with ready state cleared and the errors surfaced so the
     * affected player(s) can fix their deck and ready up again.
     */
    private handleInvalidDeckSizeAtStart(usersWithInvalidDeckSize: LobbyUserWrapper[]): void {
        const names = usersWithInvalidDeckSize.map((u) => u.username).join(', ');
        logger.warn(
            `Lobby: refusing to start game, invalid deck size for user(s): ${names}`,
            { lobbyId: this.id, userIds: usersWithInvalidDeckSize.map((u) => u.id) }
        );

        this.bo3LobbyReadyTimer?.stop();

        if (this.matchmakingType === MatchmakingType.Quick) {
            this.matchmakingFailed(new Error('Cannot start game: one or more players have an invalid deck'));
            return;
        }

        this.users.forEach((user) => {
            user.ready = false;
        });
        this.gameChat.addAlert(
            AlertType.Danger,
            `Cannot start game: {0} ${usersWithInvalidDeckSize.length > 1 ? 'have' : 'has'} an invalid deck (check deck size). Please fix your deck and ready up again.`,
            usersWithInvalidDeckSize.map((user) => this.lobbyChatPlayer(user))
        );
        this.sendLobbyState();
    }

    private matchmakingFailed(error?: Error) {
        this.server.removeLobby(this);

        for (const user of this.users) {
            // this will end up resolving to a call to GameServer.requeueUser, putting them back in the queue
            user.socket.send('matchmakingFailed', error.message);
        }
    }

    /**
     * Determines which player should get to choose who starts with initiative.
     * Returns the player ID of the loser of the previous game, or null for random selection.
     */
    private determineFirstPlayer(): string | null {
        switch (this.winHistory.gamesToWinMode) {
            case GamesToWinMode.BestOfThree: {
                Contract.assertTrue(this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree);

                // Game 1 of Bo3: random
                if (this.winHistory.currentGameNumber <= 1) {
                    return null;
                }

                // Game 2+: find the most recent non-draw game's loser
                for (let i = this.winHistory.winnerIdsInOrder.length - 1; i >= 0; i--) {
                    const winnerId = this.winHistory.winnerIdsInOrder[i];
                    if (winnerId !== 'draw') {
                        // Return the loser (the other player)
                        const loser = this.users.find((u) => u.id !== winnerId);
                        return loser?.id ?? null;
                    }
                }

                // All prior games were draws: random
                return null;
            }
            case GamesToWinMode.BestOfOne: {
                Contract.assertTrue(this.winHistory.gamesToWinMode === GamesToWinMode.BestOfOne);
                const bo1History = this.winHistory;

                // No previous game: random
                if (!bo1History.lastWinnerId) {
                    return null;
                }

                // Deck changed since last game: random (and reset the flag)
                if (bo1History.deckChangedSinceLastGame) {
                    bo1History.deckChangedSinceLastGame = false;
                    return null;
                }

                // Rematch with no deck change: loser of previous game
                const loser = this.users.find((u) => u.id !== bo1History.lastWinnerId);
                return loser?.id ?? null;
            }
            default:
                Contract.fail(`Unknown games to win mode: ${(this.winHistory as IGameWinHistory).gamesToWinMode}`);
        }
    }

    private buildGameSettings(): GameConfiguration {
        // 2v2 Twin Suns: the players are seated alternating teams, so teammates sit across (startNewGameAsync checked the
        // teams are full)
        const teams = this.currentTeams();
        const seating = teams ? seatTeams(this.users.map((user) => user.id), teams) : null;
        const seatedUsers = seating ? seating.seatOrder.map((userId) => this.getUser(userId)) : this.users;

        const players: IUser[] = seatedUsers.map((user) => {
            // a bot has no account: no preferences, and the default card back and card art
            const preferences = user.socket?.user.getPreferences();
            const cosmeticsSelection = user.socket?.user.getCosmeticsSelection();
            const resolvedCosmetics = this.resolveCosmetics(cosmeticsSelection);

            return getUserWithDefaultsSet({
                id: user.id,
                username: user.username,
                settings: {
                    optionSettings: {
                        // Persisted prefs nest prompt-reduction settings under gameOptions.autoResolve;
                        // the engine keeps optionSettings flat. Anonymous users have no persisted
                        // preferences; default to off to preserve prior behavior.
                        autoSingleTarget: preferences?.gameOptions?.autoResolve?.singleTarget ?? false,
                    }
                },
                cosmetics: resolvedCosmetics,
                cardArt: cosmeticsSelection?.cardArt ?? DefaultCardArtChoice,
            });
        });

        return {
            id: uuidv4(),
            owner: 'Order66',
            format: this.gameFormat,
            players,
            teams: seating?.teams,
            undoMode: this.undoMode,
            houseRules: this.houseRules,
            cardArtCatalogue: this.server.cardArtCatalogue,
            cardDataGetter: this.cardDataGetter,
            legalCardTitles: this.deckValidator.getLegalCardTitles(this.gameFormat, this.cardPool),
            useActionTimer: this.useActionTimers,
            preselectedFirstPlayerId: this.determineFirstPlayer(),
            pushUpdate: () => this.sendGameState(this.game),
            scheduler: this.scheduler,
            onBo3SetForfeit: this.gamesToWinMode === GamesToWinMode.BestOfThree
                ? (losingPlayerId: string, game: Game) => {
                    if (game === this.game) {
                        this.concedeBo3ByUserId(losingPlayerId);
                    }
                }
                : undefined,
        };
    }

    private async onSpectatorLobbyMessage(socket: Socket, command: string, ...args): Promise<void> {
        try {
            if (!this.withinCommandLimit(socket, command)) {
                return;
            }

            const method = spectatorCommands.get(command);
            if (!method || typeof this[method] !== 'function') {
                this.rejectCommand(socket, command, CommandRejectionReason.UnknownCommand, 'not a spectator command');
                return;
            }

            await this[method](socket, ...args);
        } catch (error) {
            if (error instanceof CommandRejectedError) {
                this.rejectCommand(socket, command, error.reason, error.message);
                return;
            }

            logger.error('Lobby: error processing spectator lobby message', { error: { message: error.message, stack: error.stack }, lobbyId: this.id });
        }
    }

    /**
     * Tells the sender that their command was refused, with the {@link commandRejectedEvent}, and logs it as a warning: a
     * client sending something the server cannot use is not an error of the server's. `detail` is for the log only.
     */
    private rejectCommand(socket: Socket, command: unknown, reason: CommandRejectionReason, detail: string): void {
        // a client may send anything as the command, including an object that cannot be turned into a string
        const rejection: ICommandRejection = { command: typeof command === 'string' ? command.substring(0, 64) : `<${typeof command}>`, reason };

        logger.warn(`Lobby: refused command '${rejection.command}' (${reason}): ${detail}`, { lobbyId: this.id, userId: socket.user.getId() });
        socket.send(commandRejectedEvent, rejection);
    }

    /**
     * Counts a command, whatever it is, against the sender's {@link CommandLimit}, and says whether it may go on. Past the
     * limit it is refused, and the sender is told (and it is logged) only for the first of a run of refused commands, so
     * that sending more makes the server do no more.
     */
    private withinCommandLimit(socket: Socket, command: unknown): boolean {
        const userId = socket.user.getId();
        if (this.commandsSent.msUntilAllowed(userId, Lobby.CommandLimit.perWindow) > 0) {
            if (!this.usersOverCommandLimit.has(userId)) {
                this.usersOverCommandLimit.add(userId);
                this.rejectCommand(
                    socket,
                    command,
                    CommandRejectionReason.RateLimited,
                    `more than ${Lobby.CommandLimit.perWindow} commands within ${Lobby.CommandLimit.windowMs / 1000}s; refusing the rest without notice until one is accepted`
                );
            }
            return false;
        }

        this.usersOverCommandLimit.delete(userId);
        this.commandsSent.record(userId);
        return true;
    }

    private async onLobbyMessage(socket: Socket, command: string, ...args): Promise<void> {
        const start = process.hrtime.bigint();
        try {
            if (!this.withinCommandLimit(socket, command)) {
                return;
            }

            if (!EnumHelpers.isEnumValue(command, LobbyCommand) || typeof this[command] !== 'function') {
                this.rejectCommand(socket, command, CommandRejectionReason.UnknownCommand, 'not a lobby command');
                return;
            }

            this.updateUserLastActivity(socket.user.getId());
            await this[command](socket, ...args);
            this.sendLobbyState();
            const end = process.hrtime.bigint();
            const durationMs = Number(end - start) / 1e6;

            if (durationMs > 100) {
                logger.info('[Lobby] LobbyCommand took longer than 100ms to process', {
                    command,
                    userId: socket.user.getId(),
                    lobbyId: this.id,
                    durationMs: Number(durationMs.toFixed(2)),
                    timestamp: new Date().toISOString(),
                    promptType: this.game?.getPlayerById(socket.user.getId())?.promptState.promptType ?? 'null',
                });
            }
        } catch (error) {
            if (error instanceof CommandRejectedError) {
                this.rejectCommand(socket, command, error.reason, error.message);
                return;
            }

            logger.error('Lobby: error processing lobby message', { error: { message: error.message, stack: error.stack }, lobbyId: this.id });
        }
    }

    private async onGameMessage(socket: Socket, command: string, ...args): Promise<void> {
        const start = process.hrtime.bigint();

        try {
            if (!this.withinCommandLimit(socket, command)) {
                return;
            }

            this.gameMessageErrorCount = 0;

            if (!EnumHelpers.isEnumValue(command, GameCommand)) {
                this.rejectCommand(socket, command, CommandRejectionReason.UnknownCommand, 'not a game command');
                return;
            }

            if (!this.game) {
                this.rejectCommand(socket, command, CommandRejectionReason.NoGame, 'the lobby has no game');
                return;
            }

            this.updateUserLastActivity(socket.user.getId());

            // if (command === 'leavegame') {
            //     return this.onLeaveGame(socket);
            // }

            if (typeof this.game[command] !== 'function') {
                this.rejectCommand(socket, command, CommandRejectionReason.UnknownCommand, 'not a method of the game');
                return;
            }

            if (command === GameCommand.Chat || command === GameCommand.TeamChat) {
                if (!isChatMessage(args[0])) {
                    this.rejectCommand(socket, command, CommandRejectionReason.InvalidArguments, `the message is not a string of at most ${maxChatMessageLength} characters`);
                    return;
                }
                if (!this.checkUserCanChat(socket.user.getId(), 'game chat message')) {
                    return;
                }
            }

            rejectUnusableGameCommandArguments(command, args, socket.user.getId());

            if (command !== GameCommand.Chat && command !== GameCommand.TeamChat) {
                this.keepingNotes(() => this.server.moveNotes?.onPlayerCommand(this.game, socket.user.getId(), command as GameCommand, args));
            }

            const result = await this.game[command](socket.user.getId(), ...args);

            // an undo the game refuses has changed nothing, and the sender is told so; a failed one is the server's error,
            // already reported, and the players are sent what the game restored. Other commands' results are not reported.
            if (command === GameCommand.RollbackToSnapshot && result === UndoOutcome.Refused) {
                this.rejectCommand(socket, command, CommandRejectionReason.NotAllowed, 'the game refused the undo');
                return;
            }

            this.game.continue();

            this.sendGameState(this.game);

            // Track L: a bot that talks may answer it
            if (command === GameCommand.Chat) {
                this.botDriver?.onChatLine(socket.user.getId(), args[0]);
            }

            const end = process.hrtime.bigint();
            const durationMs = Number(end - start) / 1e6;

            if (durationMs > 100) {
                logger.info('[Lobby] GameCommand took longer than 100ms to process', {
                    command,
                    userId: socket.user.getId(),
                    lobbyId: this.id,
                    durationMs: Number(durationMs.toFixed(2)),
                    timestamp: new Date().toISOString(),
                    promptType: this.game.getPlayerById(socket.user.getId())?.promptState.promptType ?? 'null',
                });
            }
        } catch (error) {
            if (error instanceof CommandRejectedError) {
                this.rejectCommand(socket, command, error.reason, error.message);
                return;
            }

            logger.error('Game: error processing game message', { error: { message: error.message, stack: error.stack }, lobbyId: this.id });
            this.game?.recordError(error);
        }
    }

    public handleMatchmakingDisconnect() {
        if (this.matchmakingType !== MatchmakingType.Quick) {
            logger.error('Lobby: attempting to use quick lobby disconnect on non-quick lobby', { lobbyId: this.id });
            return;
        }

        if (this.game) {
            return;
        }

        if (this.matchingCountdownTask) {
            this.matchingCountdownTask.cancel();
        }

        this.matchingCountdownText = 'Opponent has disconnected, re-entering queue';
        this.sendLobbyState();

        this.buildSafeTimeout(() => {
            for (const user of this.users) {
                logger.error(`Lobby: requeueing user ${user.id} after matched user disconnected`);
                if (!user.deck || !user.deck.originalDeckList) {
                    logger.error(`Lobby: Cannot requeue user ${user.id} - no deck found`, { lobbyId: this.id, userId: user.id });
                    user.socket.send('connection_error', 'Unable to requeue: deck not found');
                    continue;
                }
                this.server.requeueUser(
                    user.socket,
                    this.queueFormatKey,
                    user.socket.user,
                    user.deck.originalDeckList,
                    user.matchmakingSearchContext?.preference,
                    user.matchmakingSearchContext?.searchStartedAt,
                    user.matchmakingSearchContext?.preferencesPublishedAt
                );
                user.socket.send('matchmakingFailed', 'Player disconnected');
            }

            this.server.removeLobby(this);
        },
        2000, 'Lobby: error requeueing user after disconnect');
    }

    /**
     * Schedules lobby-owned work, tagging it so that anything the callback throws is attributed to
     * this lobby in the logs. The guard itself lives in the scheduler, so scheduling is safe whether
     * or not a caller comes through here.
     */
    private buildSafeTimeout(callback: () => void, delayMs: number, errorMessage: string): IScheduledTask {
        return this.scheduler.setTimeout(callback, delayMs, {
            message: errorMessage,
            metadata: { lobbyId: this.id },
        });
    }

    public handleError(game: Game, error: Error, severity = GameErrorSeverity.Normal) {
        logger.error('Lobby: handleError', { error: { message: error.message, stack: error.stack }, lobbyId: this.id });

        let maxErrorCountExceeded = false;

        this.gameMessageErrorCount++;
        if (this.gameMessageErrorCount > Lobby.MaxGameMessageErrors) {
            logger.error('Lobby: too many errors for request, halting', { lobbyId: this.id });
            severity = GameErrorSeverity.SevereHaltGame;
            maxErrorCountExceeded = true;
        }

        if (game && (severity === GameErrorSeverity.SevereGameMessageOnly || severity === GameErrorSeverity.SevereHaltGame)) {
            const discordMessage = maxErrorCountExceeded
                ? `Maximum error count ${Lobby.MaxGameMessageErrors} exceeded, game halted to prevent server crash`
                : 'Severe game error reported, game is in an unrecoverable state';

            const [player1Id, player2Id] = game.getPlayers().map((p) => p.id);

            const gameState = this.game.captureGameState(player1Id);
            this.discordDispatcher.formatAndSendServerErrorAsync(
                discordMessage,
                error,
                gameState,
                this.game.getLogMessages(),
                this.id,
                player1Id,
                player2Id,
                this.gameFormat,
                this.matchmakingType,
                this.game.gameStepsSinceLastUndo,
                game.getErrorHistory()
            )
                .catch((e) => logger.error('Server error could not be sent to Discord: Unhandled error', { error: { message: e.message, stack: e.stack }, lobbyId: this.id }));

            game.addMessage(
                `A server error has occurred, apologies. Your game may now be in an inconsistent state, or you may be able to continue. The error has been reported to the dev team. If this happens again, please take a screenshot and reach out in the Karabast discord (game id ${this.id})`,
            );

            // send game state so that the message can be seen
            this.sendGameState(this.game);

            if (severity === GameErrorSeverity.SevereHaltGame) {
                // this is ugly since we're probably within an exception handler currently, but if we get here it's already crisis
                throw error;
            }
        }
    }

    public handleSerializationFailure(game: Game, error: Error): never {
        logger.error('Lobby: handleSerializationFailure', { error: { message: error.message, stack: error.stack }, lobbyId: this.id });

        const [player1Id, player2Id] = game.getPlayers().map((p) => p.id);

        const gameState = this.game.captureGameState(player1Id);

        this.discordDispatcher.formatAndSendServerErrorAsync(
            'Error during game state serialization, game is an unrecoverable state',
            error,
            gameState,
            this.game.getLogMessages(),
            this.id,
            player1Id,
            player2Id,
            this.gameFormat,
            this.matchmakingType,
            this.game.gameStepsSinceLastUndo,
            game.getErrorHistory()
        )
            .catch((e) => logger.error('Server error could not be sent to Discord: Unhandled error', { error: { message: e.message, stack: e.stack }, lobbyId: this.id }));

        // send a failure game state to the players
        this.sendGameState(this.game);

        throw error;
    }

    /**
     * Public method to send a statsSubmitNotification message to a player.
     */
    public sendStatsMessageToUser(userId: string, messageParameters: IStatsMessageFormat | null) {
        // if the user doesn't exist in the lobby skip
        if (this.hasPlayer(userId) && messageParameters && messageParameters.type !== StatsSaveStatus.DoNotSend) {
            // we try/catch in the offchance the user disconnects after the if statement
            try {
                // cache update message in case we undo the game-end and end again
                if (this.statsUpdateStatus.has(userId)) {
                    this.statsUpdateStatus.get(userId).set(messageParameters.source, messageParameters);
                } else {
                    this.statsUpdateStatus.set(userId, new Map([[messageParameters.source, messageParameters]]));
                }
                this.getUser(userId).socket.send('statsSubmitNotification', messageParameters);
            } catch (error) {
                logger.error('(sendStatsMessageToUser): Error sending statsSubmitNotification', { error: { message: error.message, stack: error.stack }, lobbyId: this.id, userId });
                return;
            }
        }
    }

    /**
     * Private method to update a players stats on Karabast
     */
    private async updateKarabastPlayerStatsAsync(updatingPlayer: Player, opponentPlayer: Player, score: ScoreType): Promise<StatsMessageKey> {
        try {
            Contract.assertNotNullLike(updatingPlayer.lobbyDeck, `Updating player ${updatingPlayer.id} has no deck assigned at stats update time`);
            Contract.assertNotNullLike(opponentPlayer.lobbyDeck, `Opponent player ${opponentPlayer.id} has no deck assigned at stats update time`);

            if (!updatingPlayer.lobbyUser.isAuthenticatedUser()) {
                return StatsMessageKey.LoggedInOnly;
            }
            if (!updatingPlayer.lobbyDeck.isPresentInDb) {
                return StatsMessageKey.SavedDecksOnly;
            }

            // Get the deck service
            const opponentPlayerLeaderId = await this.cardDataGetter.getCardBySetCodeAsync(opponentPlayer.lobbyDeck.leader.id);
            const opponentPlayerBaseId = await this.cardDataGetter.getCardBySetCodeAsync(opponentPlayer.lobbyDeck.base.id);
            await this.server.deckService.updateDeckStatsAsync(
                updatingPlayer.lobbyUser.getId(),
                updatingPlayer.lobbyDeck.id,
                score,
                opponentPlayerLeaderId.internalName,
                opponentPlayerBaseId.internalName,
            );
            logger.info(`Lobby ${this.id}: Successfully updated deck stats in Karabast for game ${this.id}`, { lobbyId: this.id, userId: updatingPlayer.lobbyUser.getId() });
            return StatsMessageKey.Success;
        } catch (error) {
            logger.error(`Lobby ${this.id}: Error updating deck Karabast stats for a player:`, { error: { message: error.message, stack: error.stack }, lobbyId: this.id, userId: updatingPlayer.lobbyUser.getId() });
            return StatsMessageKey.DefaultErrorUpdatingStats;
        }
    }


    /**
     * Private method to update a players SWU stats
     * @param game
     * @param player1
     * @param player2
     * @param sequenceNumber - For Bo3 games, indicates which game in the set (1, 2, or 3). Omitted for Bo1.
     */
    private async updatePlayerSWUStatsAsync(game: Game, player1: Player, player2: Player, sequenceNumber?: number): Promise<{ player1StatsMessageKey: StatsMessageKey | null; player2StatsMessageKey: StatsMessageKey | null }> {
        try {
            const swuStatsMessageKey = await this.server.swuStatsHandler.sendSWUStatsGameResultAsync(
                game,
                player1,
                player2,
                this.id,
                this.server,
                sequenceNumber,
            );
            // Success return message
            logger.info(`Lobby ${this.id}: Successfully updated deck SWUStats stats for game ${game.id}`, { lobbyId: this.id });
            return {
                player1StatsMessageKey: player1.lobbyDeck.deckSource === DeckSource.SWUStats ? swuStatsMessageKey : null,
                player2StatsMessageKey: player2.lobbyDeck.deckSource === DeckSource.SWUStats ? swuStatsMessageKey : null
            };
        } catch (error) {
            // return error stat message for SWUStats
            logger.error(`Lobby ${this.id}: An error occurred while sending stats to SWUStats in ${game.id}`, { error: { message: error.message, stack: error.stack }, lobbyId: this.id });
            return {
                player1StatsMessageKey: player1.lobbyDeck.deckSource === DeckSource.SWUStats ? StatsMessageKey.DefaultErrorSendingStats : null,
                player2StatsMessageKey: player2.lobbyDeck.deckSource === DeckSource.SWUStats ? StatsMessageKey.DefaultErrorSendingStats : null
            };
        }
    }


    /**
     * Private method to update a players SWU stats
     * @param game
     * @param player1
     * @param player2
     * @param sequenceNumber - For Bo3 games, indicates which game in the set (1, 2, or 3). Omitted for Bo1.
     */
    private async updatePlayerSWUBaseAsync(game: Game, player1: Player, player2: Player, sequenceNumber?: number): Promise<{ player1StatsMessageKey: StatsMessageKey | null; player2StatsMessageKey: StatsMessageKey | null }> {
        try {
            const [p1statsMessageKey, p2statsMessageKey] = await this.server.swuBaseHandler.sendGameResultAsync(game, player1, player2, this.id, this.server, sequenceNumber ?? 1, this.format);
            // Success return message
            logger.info(`Lobby ${this.id}: Successfully updated deck SWUBase stats for game ${game.id}`, { lobbyId: this.id });
            return {
                player1StatsMessageKey: player1.lobbyDeck.deckSource === DeckSource.SWUBase ? p1statsMessageKey : null,
                player2StatsMessageKey: player2.lobbyDeck.deckSource === DeckSource.SWUBase ? p2statsMessageKey : null
            };
        } catch (error) {
            // return error stat message for SWUStats
            logger.error(`Lobby ${this.id}: An error occurred while sending stats to SWUBase in ${game.id}`, { error: { message: error.message, stack: error.stack }, lobbyId: this.id });
            return {
                player1StatsMessageKey: player1.lobbyDeck.deckSource === DeckSource.SWUBase ? StatsMessageKey.DefaultErrorSendingStats : null,
                player2StatsMessageKey: player2.lobbyDeck.deckSource === DeckSource.SWUBase ? StatsMessageKey.DefaultErrorSendingStats : null
            };
        }
    }

    /**
     * Updates deck statistics when a game ends
     * @param game The game that has ended
     * @param sequenceNumber - For Bo3 games, indicates which game in the set (1, 2, or 3). Omitted for Bo1.
     */
    private async endGameUpdateStatsAsync(game: Game, sequenceNumber?: number): Promise<void> {
        logger.info(`Lobby ${this.id}: Updating deck stats for game ${game.id}`, { lobbyId: this.id });
        // pre-populate the status messages with an error that we will send by default in case something fails
        const player1KarabastStatus = createStatsMessage(StatsSource.Karabast);
        const player2KarabastStatus = createStatsMessage(StatsSource.Karabast);

        // Get the players from the game
        const players = game.getPlayers();
        if (players.length !== 2) {
            for (const player of players) {
                this.sendStatsMessageToUser(player.id, player1KarabastStatus);
            }
            throw Error(`Lobby ${this.id}: Cannot update stats for game with ${players.length} players`);
        }
        const [player1, player2] = players;

        // Validate that lobby users are attached to players
        Contract.assertNotNullLike(player1.lobbyUser, `Lobby ${this.id}: player1 ${player1.id} has no lobbyUser attached at stats send time`);
        Contract.assertNotNullLike(player2.lobbyUser, `Lobby ${this.id}: player2 ${player2.id} has no lobbyUser attached at stats send time`);
        Contract.assertNotNullLike(player1.lobbyDeck, `Lobby ${this.id}: player1 ${player1.id} has no deck assigned at stats send time`);
        Contract.assertNotNullLike(player2.lobbyDeck, `Lobby ${this.id}: player2 ${player2.id} has no deck assigned at stats send time`);

        // SWUStats
        const player1SwuStatsStatus = player1.lobbyDeck?.deckSource === DeckSource.SWUStats
            ? createStatsMessage(StatsSource.SwuStats)
            : null;
        const player2SwuStatsStatus = player2.lobbyDeck?.deckSource === DeckSource.SWUStats
            ? createStatsMessage(StatsSource.SwuStats)
            : null;

        // SWUBase
        const player1SwuBaseStatus = player1.lobbyDeck?.deckSource === DeckSource.SWUBase
            ? createStatsMessage(StatsSource.SwuBase)
            : null;
        const player2SwuBaseStatus = player2.lobbyDeck?.deckSource === DeckSource.SWUBase
            ? createStatsMessage(StatsSource.SwuBase)
            : null;

        try {
            // Determine the winner and loser
            let winner, loser;
            if (game.winnerNames.includes(player1.name)) {
                winner = player1;
                loser = player2;
            } else if (game.winnerNames.includes(player2.name)) {
                winner = player2;
                loser = player1;
            }

            // If we have a draw (or couldn't determine winner/loser), set as draw
            const isDraw = !winner || !loser || game.winnerNames.length > 1;

            // set winner/loser state
            const player1Score = isDraw ? ScoreType.Draw : winner === player1 ? ScoreType.Win : ScoreType.Lose;
            const player2Score = isDraw ? ScoreType.Draw : winner === player1 ? ScoreType.Lose : ScoreType.Win;

            // Only update stats if the game has a winner and made it into the second round at least
            if (!game.isEnded || !game.finishedAt) {
                throw new Error(`Lobby ${this.id}: Cannot update stats for game with: ${!game.isEnded
                    ? `winnerNames length being ${game.winnerNames.length}` : ''}
                    ${!game.finishedAt ? 'game finishedAt missing' : ''} `);
            }

            if (this.game.roundNumber <= 1) {
                updateStatsMessage(player1KarabastStatus, StatsMessageKey.NotUpdatedBeforeRound2);
                updateStatsMessage(player2KarabastStatus, StatsMessageKey.NotUpdatedBeforeRound2);
                updateStatsMessage(player1SwuStatsStatus, StatsMessageKey.NotUpdatedBeforeRound2);
                updateStatsMessage(player2SwuStatsStatus, StatsMessageKey.NotUpdatedBeforeRound2);
                updateStatsMessage(player1SwuBaseStatus, StatsMessageKey.NotUpdatedBeforeRound2);
                updateStatsMessage(player2SwuBaseStatus, StatsMessageKey.NotUpdatedBeforeRound2);
                logger.info('stats not updated due to game ending before round 2', { lobbyId: this.id });
                return;
            }

            // Update Karabast stats
            const player1KarabastMessageKey = await this.updateKarabastPlayerStatsAsync(player1, player2, player1Score);
            const player2KarabastMessageKey = await this.updateKarabastPlayerStatsAsync(player2, player1, player2Score);

            updateStatsMessage(player1KarabastStatus, player1KarabastMessageKey);
            updateStatsMessage(player2KarabastStatus, player2KarabastMessageKey);

            // Send to SWUstats if handler is available
            if (this.swuStatsEnabled && (player1SwuStatsStatus || player2SwuStatsStatus)) {
                if (this.format === SwuGameFormat.Premier) {
                    const {
                        player1StatsMessageKey,
                        player2StatsMessageKey
                    } = await this.updatePlayerSWUStatsAsync(game, player1, player2, sequenceNumber);
                    updateStatsMessage(player1SwuStatsStatus, player1StatsMessageKey);
                    updateStatsMessage(player2SwuStatsStatus, player2StatsMessageKey);
                } else { // Send warning that swustats are not updated when in non-premier format.
                    updateStatsMessage(player1SwuStatsStatus, StatsMessageKey.NonPremierNotSupported);
                    updateStatsMessage(player2SwuStatsStatus, StatsMessageKey.NonPremierNotSupported);
                }
            }

            // Send to SWUBase if handler is available
            if (this.swuBaseEnabled && (player1SwuBaseStatus || player2SwuBaseStatus)) {
                if (this.format === SwuGameFormat.Premier) {
                    const {
                        player1StatsMessageKey,
                        player2StatsMessageKey
                    } = await this.updatePlayerSWUBaseAsync(game, player1, player2, sequenceNumber ?? 1);

                    updateStatsMessage(player1SwuBaseStatus, player1StatsMessageKey);
                    updateStatsMessage(player2SwuBaseStatus, player2StatsMessageKey);
                } else {
                    updateStatsMessage(player1SwuBaseStatus, StatsMessageKey.NonPremierNotSupported);
                    updateStatsMessage(player2SwuBaseStatus, StatsMessageKey.NonPremierNotSupported);
                }
            }
            logger.info(`Lobby ${this.id}: Successfully updated deck stats for ${game.id}`, { lobbyId: this.id });
        } finally {
            this.sendStatsMessageToUser(player1.id, player1KarabastStatus);
            this.sendStatsMessageToUser(player2.id, player2KarabastStatus);
            if (this.swuStatsEnabled) {
                this.sendStatsMessageToUser(player1.id, player1SwuStatsStatus);
                this.sendStatsMessageToUser(player2.id, player2SwuStatsStatus);
            }
            if (this.swuBaseEnabled) {
                this.sendStatsMessageToUser(player1.id, player1SwuBaseStatus);
                this.sendStatsMessageToUser(player2.id, player2SwuBaseStatus);
            }
        }
    }

    /**
     * Updates stats for the current game, handling both fresh updates and repeated end-game scenarios.
     * @param sequenceNumber - For Bo3 games, indicates which game in the set (1, 2, or 3). Omitted for Bo1.
     */
    private updateEndGameStatsIfNeeded(sequenceNumber?: number): void {
        if (this.game.statsUpdated) {
            this.sendRepeatedEndGameUpdateStatsMessages();
        } else if (this.users.some((user) => user.bot)) {
            // Track B: a game with a bot in it is never sent to the stats sites
            this.game.statsUpdated = true;
        } else if (formatUsesElimination(this.game.format)) {
            // TSTODO: stats for Twin Suns games with 3-4 players
            this.game.statsUpdated = true;
        } else if (hasAnyHouseRule(this.game.houseRules)) {
            // a game played with house rules is not a standard game, so its result is not sent to the stats sites
            this.game.statsUpdated = true;
        } else {
            this.game.statsUpdated = true;
            this.endGameUpdateStatsAsync(this.game, sequenceNumber).catch((error) => {
                logger.error(`Lobby ${this.id}: Failed to update deck stats:`, { error: { message: error.message, stack: error.stack }, lobbyId: this.id });
            });
        }
    }

    /**
     * If the game has already ended and stats were updated (i.e. there was an undo and we're ending again),
     * send a clear stats message to the user
     */
    private sendRepeatedEndGameUpdateStatsMessages(): void {
        const cachedMessages: { userId: string; content: IStatsMessageFormat }[] = [];

        for (const [userId, messageTypes] of this.statsUpdateStatus) {
            for (const messageType of messageTypes.values()) {
                cachedMessages.push({ userId, content: messageType });
            }
        }

        for (const message of cachedMessages) {
            // if the last message was not a success, just repeat the same message
            if (message.content.type !== StatsSaveStatus.Success) {
                this.sendStatsMessageToUser(message.userId, message.content);
                continue;
            }

            this.sendStatsMessageToUser(message.userId,
                {
                    type: StatsSaveStatus.Warning,
                    source: message.content.source,
                    message: 'stats already updated for this game'
                }
            );
        }
    }

    private sendGameStateToSpectator(socket: Socket, spectatorId: string): void {
        if (this.game) {
            this.sendSpectatorGameState(socket, this.game, spectatorId, this.getSpectatorSummary());
        }
    }

    /**
     * Sends a spectator the game, which also counts the current hour as one the spectator spent watching
     * ({@link GameServer.recordSpectatingHour}). Every game state a spectator is sent goes through here.
     */
    private sendSpectatorGameState(socket: Socket, game: Game, spectatorId: string, spectatorSummary: ISpectatorSummary): void {
        socket.send('gamestate', this.buildSpectatorGameState(game, spectatorId, spectatorSummary));
        this.server.recordSpectatingHour(spectatorId);
    }

    /** What the lobby sends as `gamestate` to one player: the engine's state for them, plus who is watching. */
    private buildGameState(game: Game, participantId: string, spectatorSummary: ISpectatorSummary) {
        return { ...game.getState(participantId), ...this.clarityOf(game), spectatorSummary };
    }

    /** What the lobby sends as `gamestate` to one spectator: as for a player, but seen through {@link SpectatorView}. */
    private buildSpectatorGameState(game: Game, spectatorId: string, spectatorSummary: ISpectatorSummary): ISpectatorGameState & { spectatorSummary: ISpectatorSummary; botWatch?: IBotWatchState } {
        // development: the watcher of a game of bots sees every hand and resource, and how the bots are set to play
        const isBotWatcher = spectatorId === this.botWatcherId;
        // the clarity names bots by account id, which the spectator view replaces by seat, as it does in the players' states
        const state = this.getSpectatorView().gameState({ ...game.getState(spectatorId, isBotWatcher), ...this.clarityOf(game) });
        return isBotWatcher
            ? { ...state, spectatorSummary, botWatch: this.botWatchState(game) }
            : { ...state, spectatorSummary };
    }

    /**
     * Clarity: what a Twin Suns game's clients are told to show what happens at the table (the action number, the slow
     * mode and what the bots have picked), as `clarity` in the state of each player and spectator. Nothing for other games.
     */
    private clarityOf(game: Game): { clarity?: IClarityState } {
        if (!formatUsesElimination(game.format)) {
            return {};
        }
        return { clarity: buildClarityState(game.actionNumber, this.activeSlowMode, this.botMoveWatch?.picks ?? null) };
    }

    /** What the lobby sends as `lobbystate` to a spectator: only what its client reads, seen through {@link SpectatorView}. */
    private buildSpectatorLobbyState(): ISpectatorLobbyState {
        return this.getSpectatorView().lobbyState(this.getLobbyState());
    }

    /** There is a spectator only once a game has started, and so a view of its players. */
    private getSpectatorView(): SpectatorView {
        Contract.assertNotNullLike(this.spectatorView, 'Lobby: a spectator is being sent a state before any game has started');
        return this.spectatorView;
    }

    public getSpectatorSummary(): ISpectatorSummary {
        return {
            count: this.spectators.filter((spectator) => spectator.state === 'connected').length,
        };
    }

    /**
     * Call after anything that may change who is watching, with the count from before. If the count changed, pushes
     * it to the lobby's participants, at most once per {@link SpectatorSummaryPushIntervalMs}.
     *
     * @returns whether a push went out now
     */
    private onSpectatorCountMaybeChanged(countBefore: number): boolean {
        if (this.getSpectatorSummary().count === countBefore) {
            return false;
        }

        return this.requestSpectatorSummaryPush();
    }

    /** Pushes the spectator summary now, or at the end of the cooldown if one is running. Returns whether it went now. */
    private requestSpectatorSummaryPush(): boolean {
        if (this.spectatorSummaryCooldownTask) {
            this.spectatorSummaryPushPending = true;
            return false;
        }

        this.pushSpectatorSummary();
        this.spectatorSummaryCooldownTask = this.buildSafeTimeout(() => {
            this.spectatorSummaryCooldownTask = undefined;
            if (this.spectatorSummaryPushPending) {
                this.spectatorSummaryPushPending = false;
                this.requestSpectatorSummaryPush();
            }
        }, Lobby.SpectatorSummaryPushIntervalMs, 'Lobby: error pushing the spectator summary');
        return true;
    }

    /**
     * During a game, the game state goes to the players and spectators. Between games, the lobby state goes to the
     * players only: spectators are sent the lobby state once, when they arrive.
     */
    private pushSpectatorSummary(): void {
        if (this.game) {
            this.sendGameState(this.game);
        } else {
            this.sendLobbyState();
        }
    }

    private sendLobbyStateToSpectator(socket: Socket): void {
        socket.send('lobbystate', this.buildSpectatorLobbyState());
    }

    public handleGameEnd(game: Game): void {
        // only the lobby's current game decides its results
        if (game !== this.game) {
            return;
        }
        this.server.moveNotes?.forgetGame(game.id);

        // Record winner based on game mode
        this.recordGameResult(this.gamesToWinMode);
        this.limitedMatch?.recordResult(game.id, game.getPlayers().filter(({ name }) => game.winnerNames.includes(name))
            .map(({ id }) => id));

        // Handle stats and other end-game logic based on game mode
        switch (this.gamesToWinMode) {
            case GamesToWinMode.BestOfOne:
                this.updateEndGameStatsIfNeeded();
                break;
            case GamesToWinMode.BestOfThree: {
                const bo3History = this.winHistory as IBestOfThreeHistory;
                this.updateEndGameStatsIfNeeded(bo3History.currentGameNumber);

                // Start a 30s timer to auto-transition if the set is not complete
                if (this.useActionTimers && !this.isBo3SetComplete()) {
                    this.startBo3TransitionTimer();
                }
                break;
            }
            default:
                Contract.fail(`Unknown games to win mode: ${this.gamesToWinMode}`);
        }

        // Send updated lobby state so clients see the new score immediately
        this.sendLobbyState();
    }

    /**
     * Reverts the win history state when a game end is undone via the rollback mechanism.
     * This is called when a player uses undo to revert past the game end.
     * Note: Stats updates are not affected - this scenario is already handled by the stats logic.
     */
    public handleUndoGameEnd(): void {
        if (this.game) {
            this.limitedMatch?.recordResult(this.game.id, null);
        }
        switch (this.winHistory.gamesToWinMode) {
            case GamesToWinMode.BestOfOne:
                // Clear the recorded winner
                this.winHistory.lastWinnerId = undefined;
                logger.info('Lobby: Bo1 game end undone, cleared lastWinnerId', { lobbyId: this.id });
                break;
            case GamesToWinMode.BestOfThree: {
                // Remove the last recorded game result
                if (this.winHistory.winnerIdsInOrder.length > 0) {
                    const removedWinnerId = this.winHistory.winnerIdsInOrder.pop();
                    logger.info(`Lobby: Bo3 game end undone, removed winner ${removedWinnerId} from history`, { lobbyId: this.id });
                }

                // Clear set end result (the undone game may have been the deciding game)
                this.winHistory.setEndResult = undefined;

                // Clear the transition timer since we're back to an active game
                this.clearBo3TransitionTimer();

                // Clear confirmation tracking since we're back to an active game
                this.bo3NextGameConfirmedBy?.clear();
                break;
            }
            default:
                Contract.fail(`Unknown games to win mode: ${(this.winHistory as any).gamesToWinMode}`);
        }

        // Send updated lobby state so clients see the reverted state
        this.sendLobbyState();
    }

    /**
     * Checks if the Bo3 set is complete (a player has 2 wins).
     * If a player has won 2 games and setEndResult hasn't been set yet, it sets the WonTwoGames result.
     */
    private isBo3SetComplete(): boolean {
        Contract.assertTrue(this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree);

        const winsPerPlayer = this.countWinsPerPlayer(this.winHistory.winnerIdsInOrder);

        const hasWinner = Object.values(winsPerPlayer).some((wins) => wins >= 2);

        // If someone has 2 wins and we haven't recorded the end result yet, record it now
        if (hasWinner && !this.winHistory.setEndResult) {
            this.winHistory.setEndResult = {
                endedReason: Bo3SetEndedReason.WonTwoGames
            };
        }

        return hasWinner;
    }

    /**
     * Starts the 30-second timer for auto-transitioning to the next Bo3 game.
     */
    private startBo3TransitionTimer(): void {
        this.clearBo3TransitionTimer();

        this.bo3TransitionTask = this.buildSafeTimeout(
            () => this.onBo3TransitionTimerExpired(),
            30 * 1000,
            'Lobby: error in Bo3 transition timer'
        );

        this.gameChat.addAlert(AlertType.Notification, 'The game will be ended and moved to the next lobby in 30 seconds.');
        logger.info('Lobby: started 30s Bo3 transition timer', { lobbyId: this.id });
    }

    /**
     * Clears the Bo3 transition timer if it exists.
     */
    private clearBo3TransitionTimer(): void {
        if (this.bo3TransitionTask) {
            this.bo3TransitionTask.cancel();
            this.bo3TransitionTask = undefined;
            logger.info('Lobby: cleared Bo3 transition timer', { lobbyId: this.id });
        }
    }

    /**
     * Performs the transition to the next Bo3 game. This is the shared logic
     * called when both players confirm or when the transition timer expires.
     * @param alertPrefix The message prefix for the alert (e.g., "Both players confirmed" or "Time expired")
     */
    private transitionToNextBo3Game(alertPrefix: string): void {
        this.clearBo3TransitionTimer();

        Contract.assertTrue(this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree);
        this.winHistory.currentGameNumber++;

        // Reset for next game (winner was already recorded in handleGameEnd)
        this.replaceGame(null);
        this.bo3NextGameConfirmedBy?.clear();

        // Clear the 'ready' state for all users
        this.users.forEach((u) => {
            u.ready = false;
        });

        // Track when lobby was loaded for timer calculation
        this.bo3LobbyLoadedAt = this.scheduler.currentDate();

        this.gameChat.addAlert(AlertType.Notification, `${alertPrefix}. Proceeding to game ${this.winHistory.currentGameNumber}.`);
        logger.info(`Lobby: ${alertPrefix.toLowerCase()}, proceeding to Bo3 game ${this.winHistory.currentGameNumber}`, { lobbyId: this.id });

        this.sendLobbyState();
    }

    /**
     * Initializes the Bo3 lobby ready timer with handlers.
     * Called once when Bo3 mode is initialized. Does nothing if action timers are disabled.
     */
    private initializeBo3LobbyReadyTimer(): void {
        if (!this.useActionTimers) {
            return;
        }

        this.bo3LobbyReadyTimer = new SimpleActionTimer(
            30,
            this.scheduler,
            { message: 'Lobby: error in Bo3 lobby ready timer', metadata: { lobbyId: this.id } }
        );

        // Handler at 20 seconds remaining (warning)
        this.bo3LobbyReadyTimer.addSpecificTimeHandler(20, (setStatus) => {
            setStatus(PlayerTimeRemainingStatus.Warning);
            this.gameChat.addAlert(AlertType.Warning, '20 seconds remaining to sideboard and ready up.');
            this.sendLobbyState();
        });

        // Handler at 10 seconds remaining (danger)
        this.bo3LobbyReadyTimer.addSpecificTimeHandler(10, (setStatus) => {
            setStatus(PlayerTimeRemainingStatus.Danger);
            this.gameChat.addAlert(AlertType.Danger, '10 seconds remaining to sideboard and ready up.');
            this.sendLobbyState();
        });

        // Handler at 0 seconds (timer expired)
        this.bo3LobbyReadyTimer.addSpecificTimeHandler(0, () => {
            this.onBo3LobbyReadyTimerExpired();
        });
    }

    /**
     * Called when the Bo3 lobby ready timer expires.
     * Handles three cases: both ready, one ready, neither ready.
     */
    private onBo3LobbyReadyTimerExpired(): void {
        Contract.assertTrue(this.winHistory.gamesToWinMode === GamesToWinMode.BestOfThree);

        const readyUsers = this.users.filter((u) => u.ready);
        const notReadyUsers = this.users.filter((u) => !u.ready);

        if (readyUsers.length >= 2) {
            // Both players are ready - start the game
            logger.info('Lobby: Bo3 lobby ready timer expired, both players ready - starting game', { lobbyId: this.id });
            this.startNewGameAsync();
        } else if (readyUsers.length === 1 && notReadyUsers.length === 1) {
            // One player ready, one not - timeout the player who is not ready
            const timeoutPlayer = notReadyUsers[0];
            logger.info(`Lobby: Bo3 lobby ready timer expired, player ${timeoutPlayer.username} timed out`, { lobbyId: this.id, userName: timeoutPlayer.username, userId: timeoutPlayer.id });

            this.winHistory.setEndResult = {
                endedReason: Bo3SetEndedReason.OnePlayerLobbyTimeout,
                timeoutPlayerId: timeoutPlayer.id
            };

            this.gameChat.addAlert(AlertType.Danger, '{0} did not ready in time. The set has ended.', this.lobbyChatPlayer(timeoutPlayer));
            this.sendLobbyState();
        } else {
            // Neither player is ready - both timed out
            logger.info('Lobby: Bo3 lobby ready timer expired, neither player ready - set ended', { lobbyId: this.id });

            this.winHistory.setEndResult = {
                endedReason: Bo3SetEndedReason.BothPlayersLobbyTimeout
            };

            this.gameChat.addAlert(AlertType.Danger, 'Neither player readied in time. The set has ended.');
            this.sendLobbyState();
        }
    }

    /**
     * Called when the Bo3 transition timer expires. Auto-transitions both players to the next game.
     */
    private onBo3TransitionTimerExpired(): void {
        // Safety checks: ensure we're still in a valid state for transition
        if (!this.game || this.game.finishedAt == null) {
            logger.warn('Lobby: Bo3 transition timer expired but game is not in finished state', { lobbyId: this.id });
            return;
        }

        if (this.winHistory.gamesToWinMode !== GamesToWinMode.BestOfThree) {
            logger.warn('Lobby: Bo3 transition timer expired but not in Bo3 mode', { lobbyId: this.id });
            return;
        }

        if (this.bo3NextGameConfirmedBy && this.bo3NextGameConfirmedBy.size >= 2) {
            logger.warn('Lobby: Bo3 transition timer expired but both players already confirmed', { lobbyId: this.id });
            return;
        }

        if (this.isBo3SetComplete()) {
            logger.warn('Lobby: Bo3 transition timer expired but set is already complete', { lobbyId: this.id });
            return;
        }

        logger.info('Lobby: Bo3 transition timer expired, auto-transitioning to next game', { lobbyId: this.id });

        this.transitionToNextBo3Game('Time expired');
    }


    public sendGameState(game: Game, forceSend = false): void {
        // we send the game state to all users and spectators
        const spectatorSummary = this.getSpectatorSummary();
        for (const user of this.users) {
            if (user.socket && (user.socket.socket.connected || forceSend)) {
                user.socket.send('gamestate', this.buildGameState(game, user.id, spectatorSummary));
            }
        }
        for (const spectator of this.spectators) {
            if (spectator.socket && (spectator.socket.socket.connected || forceSend)) {
                this.sendSpectatorGameState(spectator.socket, game, spectator.id, spectatorSummary);
            }
        }

        // Track B: every new state may give a bot something to answer
        if (game === this.game) {
            this.botDriver?.onStateChanged();
        }
    }

    /**
     * Handle client request for message retransmit when gaps are detected.
     * Client calls this with (startIndex, endIndex) to get messages in that range.
     */
    private retransmitGameMessages(socket: Socket, startIndex: number, endIndex: number): void {
        this.sendRetransmitResponse(socket, startIndex, endIndex, (messages) => messages);
    }

    /** {@link retransmitGameMessages} for a spectator: the messages are always seen through {@link SpectatorView}. */
    private retransmitGameMessagesToSpectator(socket: Socket, startIndex: number, endIndex: number): void {
        this.sendRetransmitResponse(socket, startIndex, endIndex, (messages) => this.getSpectatorView().messages(messages));
    }

    /**
     * Sends the game messages from `startIndex` up to `endIndex`, as `view` shows them to the client asking. The indices
     * are in the client's own numbering of the log, which for a spectator starts where they joined
     * ({@link Game.startMessageLogAt}), and are kept within it. Answers each client at most as often as
     * {@link GameMessageResendLimit} allows.
     */
    private sendRetransmitResponse<T extends ISpectatorMessage>(
        socket: Socket,
        startIndex: number,
        endIndex: number,
        view: (messages: ISerializedMessage[]) => T[]
    ): void {
        rejectCommandUnless(this.game != null, CommandRejectionReason.NoGame, 'the lobby has no game');
        rejectCommandUnless(Number.isInteger(startIndex) && Number.isInteger(endIndex), CommandRejectionReason.InvalidArguments, 'the indices are not whole numbers');

        const userId = socket.user.getId();
        rejectCommandUnless(
            this.gameMessageResends.msUntilAllowed(userId, Lobby.GameMessageResendLimit.perWindow) === 0,
            CommandRejectionReason.RateLimited,
            'game messages were asked for again too often'
        );

        const range = this.game.getMessageRange(userId, startIndex, endIndex);

        logger.warn('Lobby: retransmitting game messages', { lobbyId: this.id, userId, requestedStart: startIndex, requestedEnd: endIndex, sentStart: range.startIndex, totalCount: range.totalCount });

        socket.send('retransmitResponse', {
            messages: view(range.messages),
            startIndex: range.startIndex,
            totalCount: range.totalCount
        });
        this.gameMessageResends.record(userId);
    }

    public sendLobbyState(forceSend = false): void {
        for (const user of this.users) {
            if (user.socket && (user.socket.socket.connected || forceSend)) {
                user.socket.send('lobbystate', this.getLobbyState(user));
            }
        }
    }

    private updateSetting(socket: Socket, ...args: any[]): void {
        // Expect the rematch mode to be passed as the first argument: 'reset' or 'regular'
        rejectCommandUnless(args.length === 2, CommandRejectionReason.InvalidArguments, 'expected a setting name and a value');
        const settingName = args[0];
        const settingValue = args[1];
        rejectCommandUnless(typeof settingName === 'string', CommandRejectionReason.InvalidArguments, 'the setting name is not a string');

        const user = this.getUser(socket.user.getId());
        rejectCommandUnless(user.id === this.lobbyOwnerId, CommandRejectionReason.NotAllowed, 'only the lobby\'s owner may change its settings');

        // the settings belong to a private lobby's pre-game screen, the only place the client offers them; public and quick
        // lobbies keep the policy they were made with
        rejectCommandUnless(this.isPrivate, CommandRejectionReason.NotAllowed, 'the settings can be changed only in a private lobby');

        // a game takes the lobby's undo mode when it starts, so a change while it is there, even ended (it can be undone
        // past its end), would reach only the next; a rematch or the next game of a set replaces it with none. The slow mode
        // is the exception: it changes how the game being played is shown
        rejectCommandUnless(this.game == null || settingName === LobbySettingKeys.SlowMode, CommandRejectionReason.NotAllowed, 'the lobby settings cannot be changed while the lobby has a game');

        switch (settingName) {
            case LobbySettingKeys.RequestUndo:
                this.assertSettingType(settingName, settingValue, 'boolean');
                this.undoMode = settingValue ? UndoMode.Request : UndoMode.Free;
                this.gameChat.addAlert(AlertType.Warning, `{0} has ${settingValue ? 'enabled' : 'disabled'} undo confirmation`, this.lobbyChatPlayer(user));
                break;
            case LobbySettingKeys.AllowSpectators:
                this.assertSettingType(settingName, settingValue, 'boolean');
                this.allowSpectators = settingValue;
                this.gameChat.addAlert(AlertType.Warning, `{0} has ${settingValue ? 'enabled' : 'disabled'} spectation`, this.lobbyChatPlayer(user));
                break;
            case LobbySettingKeys.ExtraBaseHp:
                rejectCommandUnless(this.isPrivate, CommandRejectionReason.NotAllowed, 'house rules are only for a private lobby');
                rejectCommandUnless(isValidExtraBaseHp(settingValue), CommandRejectionReason.InvalidArguments, `the extra base HP is not a whole number from 0 to ${MaxExtraBaseHp}`);
                this.houseRules = { ...this.houseRules, extraBaseHp: settingValue };
                this.gameChat.addAlert(AlertType.Warning, `{0} has set the extra HP of every base to ${settingValue}`, this.lobbyChatPlayer(user));
                break;
            case LobbySettingKeys.CreditCounter:
            case LobbySettingKeys.RestoreCounter: {
                const counter = settingName === LobbySettingKeys.CreditCounter ? 'Credit' : 'Restore';
                rejectCommandUnless(this.isPrivate, CommandRejectionReason.NotAllowed, 'house rules are only for a private lobby');
                rejectCommandUnless(formatUsesClaimCounters(this.gameFormat), CommandRejectionReason.NotAllowed, `the ${counter} counter is only for Twin Suns and Faux Suns`);
                this.assertSettingType(settingName, settingValue, 'boolean');
                this.houseRules = settingName === LobbySettingKeys.CreditCounter
                    ? { ...this.houseRules, creditCounter: settingValue }
                    : { ...this.houseRules, restoreCounter: settingValue };
                this.gameChat.addAlert(AlertType.Warning, `{0} has ${settingValue ? 'added' : 'removed'} the ${counter} counter`, this.lobbyChatPlayer(user));
                break;
            }
            case LobbySettingKeys.Teams:
                rejectCommandUnless(this.teamsAllowed, CommandRejectionReason.NotAllowed, 'teams are only for a private Twin Suns lobby');
                rejectCommandUnless(!this.game, CommandRejectionReason.NotAllowed, 'teams are changed between games');
                this.assertSettingType(settingName, settingValue, 'boolean');
                this.teamsEnabled = settingValue;
                this.teamsByUserId.clear();
                this.gameChat.addAlert(AlertType.Warning, `{0} has ${settingValue ? 'turned on' : 'turned off'} 2v2 teams`, this.lobbyChatPlayer(user));
                break;
            case LobbySettingKeys.SlowMode:
                this.changeSlowMode(user, settingValue);
                break;
            default:
                throw new CommandRejectedError(CommandRejectionReason.InvalidArguments, 'not a lobby setting');
        }

        this.sendLobbyState();
    }

    /** Clarity: whether the owner may turn on the slow mode: in a private Twin Suns lobby */
    private get slowModeAllowed(): boolean {
        return this.isPrivate && formatUsesElimination(this.gameFormat);
    }

    /** Clarity: the slow mode, while it is on (in a lobby where it is allowed) */
    private get activeSlowMode(): Readonly<ISlowModeSettings> | null {
        return this.slowModeAllowed && this.slowMode.enabled ? this.slowMode : null;
    }

    /**
     * Clarity: the owner changes the slow mode, between games or during one: the bots wait as it says from their next
     * move, and everyone's next game state shows what it shows. Only turning it on or off is told in the chat.
     */
    private changeSlowMode(user: LobbyUserWrapper, value: unknown): void {
        rejectCommandUnless(this.slowModeAllowed, CommandRejectionReason.NotAllowed, 'the slow mode is only for a private Twin Suns lobby');
        const change = parseSlowModeChange(value);
        rejectCommandUnless(change != null, CommandRejectionReason.InvalidArguments, 'not a change to the slow mode');

        const wasEnabled = this.slowMode.enabled;
        this.slowMode = { ...this.slowMode, ...change };
        if (this.slowMode.enabled !== wasEnabled) {
            // during a game, in the game log, which is what the players read then
            const alert = `{0} has turned slow mode ${this.slowMode.enabled ? 'on' : 'off'}`;
            if (this.game) {
                this.game.addAlert(AlertType.Warning, alert, this.game.getPlayerById(user.id));
            } else {
                this.gameChat.addAlert(AlertType.Warning, alert, this.lobbyChatPlayer(user));
            }
        }

        this.applySlowModeToBots();
        if (this.game) {
            this.sendGameState(this.game);
        }
    }

    /** Clarity: has the bots wait before each move as long as the slow mode says, or as usual when it is off */
    private applySlowModeToBots(): void {
        this.botDriver?.setMoveDelay(this.activeSlowMode?.waitMs ?? LobbyBotDriver.MoveDelayMs);
    }

    /** 2v2 Twin Suns: whether the owner may turn on teams: in a private best-of-one Twin Suns lobby */
    private get teamsAllowed(): boolean {
        return this.isPrivate && formatUsesElimination(this.gameFormat) && this.gamesToWinMode === GamesToWinMode.BestOfOne;
    }

    /**
     * 2v2 Twin Suns: each user's team, or null when teams are off. A user keeps the team they were given; anyone new
     * joins the team with fewer players. The result is kept, so a team never changes as others come and go, and users
     * who left are forgotten.
     */
    private currentTeams(): Map<string, LobbyTeam> | null {
        if (!this.teamsEnabled) {
            return null;
        }
        this.teamsByUserId = teamsByUser(this.users.map((user) => user.id), this.teamsByUserId);
        return this.teamsByUserId;
    }

    /** 2v2 Twin Suns: the owner puts a player or bot on a team, between games */
    private setTeam(socket: Socket, ...args: unknown[]): void {
        rejectCommandUnless(
            args.length === 2 && typeof args[0] === 'string' && LobbyTeams.includes(args[1] as LobbyTeam),
            CommandRejectionReason.InvalidArguments,
            'expected a player id and a team (1 or 2)'
        );
        const owner = this.getUser(socket.user.getId());
        rejectCommandUnless(owner.id === this.lobbyOwnerId, CommandRejectionReason.NotAllowed, 'only the lobby\'s owner may choose the teams');
        rejectCommandUnless(this.teamsEnabled, CommandRejectionReason.NotAllowed, 'the lobby has no teams');
        rejectCommandUnless(!this.game, CommandRejectionReason.NotAllowed, 'teams are changed between games');
        const member = this.users.find((user) => user.id === args[0]);
        rejectCommandUnless(member != null, CommandRejectionReason.InvalidArguments, 'no player in this lobby has that id');

        const team = args[1] as LobbyTeam;
        this.currentTeams().set(member.id, team);
        this.gameChat.addMessage(`{0} is on Team ${team}`, this.lobbyChatPlayer(member));
        this.sendLobbyState();
    }

    /**
     * Changes an anonymous player's card back and background on a server that allows them to choose (a self-hosted
     * server: the choice is kept in their browser, and also comes with their identity when they connect). In a game it
     * shows at once, to everyone at the table; otherwise it is used for the next game. The card art choice (which comes
     * with the same selection) is always for the next game, since a card's art is picked when its deck is loaded. A
     * signed-in player saves theirs in their preferences instead.
     */
    private setCosmetics(socket: Socket, ...args: any[]): void {
        rejectCommandUnless(
            this.config.allowAnonymousCosmetics && socket.user instanceof AnonymousUser,
            CommandRejectionReason.NotAllowed,
            'only an anonymous player on a server that allows it chooses cosmetics this way'
        );
        const selection = args.length === 1 ? AnonymousUser.normalizeCosmeticsSelection(args[0]) : null;
        rejectCommandUnless(selection != null, CommandRejectionReason.InvalidArguments, 'expected one cosmetics selection');

        socket.user.setCosmeticsSelection(selection);

        const player = this.game?.getPlayers().find((gamePlayer) => gamePlayer.id === socket.user.getId());
        if (player) {
            // purely cosmetic, so not part of the game's own state: undo leaves it as it is
            player.user.cosmetics = this.resolveCosmetics(selection);
            this.sendGameState(this.game);
        }
    }

    /** A card back and background choice, resolved against the catalogue (unknown or missing ids become the defaults) */
    private resolveCosmetics(selection: ICosmeticsSelection | undefined): IActiveCosmetics {
        return this.server.cosmeticsService
            ? this.server.cosmeticsService.resolveActiveCosmetics(selection)
            : CosmeticsService.resolveDefaultCosmetics(selection);
    }

    /** Track B: whether bots may sit in this lobby: a private Twin Suns or Limited lobby, on a server with bots enabled */
    private get botsAllowed(): boolean {
        return this.config.botsEnabled && this.isPrivate && (formatUsesElimination(this.gameFormat) || this.gameFormat === SwuGameFormat.Limited) && this.gamesToWinMode === GamesToWinMode.BestOfOne;
    }

    /** Track L: whether one of the bots in this lobby is a Diplomat */
    public get hasDiplomat(): boolean {
        return this.users.some((user) => user.bot?.strategy === BotStrategyName.Diplomat);
    }

    /**
     * Track B, B6: a player's note on a move in a game against bots, on a server that keeps them (the play test): why they
     * are about to make their next move, or what a bot's last move should have been. It is written with the board, to
     * become a test position (`MoveNotes`).
     */
    private noteMove(socket: Socket, ...args: any[]): void {
        const notes = this.server.moveNotes;
        rejectCommandUnless(notes != null, CommandRejectionReason.NotAllowed, 'this server keeps no notes on moves');
        rejectCommandUnless(this.game != null, CommandRejectionReason.NoGame, 'the lobby has no game');
        const [kind, text] = args;
        rejectCommandUnless(
            args.length === 2 && EnumHelpers.isEnumValue(kind, MoveNoteKind) && typeof text === 'string' && text.trim().length > 0 && text.length <= MAX_MOVE_NOTE_LENGTH,
            CommandRejectionReason.InvalidArguments,
            `expected a kind of note (${Object.values(MoveNoteKind).join(', ')}) and its text, of 1 to ${MAX_MOVE_NOTE_LENGTH} characters`
        );
        rejectCommandUnless(this.isPlayerOfGame(socket), CommandRejectionReason.NotAllowed, 'only a player of the game writes notes on its moves');
        notes.addNote(this.game, socket.user.getId(), kind, text);
    }

    /**
     * Track B, B6: a player of a game with bots asks the bot thinking about its move (`thinkingBotId` in the lobby state)
     * to make it now, with the best it has found: the play test's Move now button. If the bot has just finished, nothing
     * happens.
     */
    private hurryBot(socket: Socket, ...args: unknown[]): void {
        rejectCommandUnless(this.game != null, CommandRejectionReason.NoGame, 'the lobby has no game');
        rejectCommandUnless(args.length === 0, CommandRejectionReason.InvalidArguments, 'expected no arguments');
        rejectCommandUnless(this.isPlayerOfGame(socket), CommandRejectionReason.NotAllowed, 'only a player of the game hurries its bots');
        rejectCommandUnless(this.botDriver != null, CommandRejectionReason.NotAllowed, 'the game has no bots');
        this.botDriver.hurry();
    }

    private isPlayerOfGame(socket: Socket): boolean {
        return this.game.getPlayers().some((player) => player.id === socket.user.getId());
    }

    /** Keeps a note of a move (`MoveNotes`): what goes wrong there is logged, and never stops the move */
    private keepingNotes(keep: () => void): void {
        try {
            keep();
        } catch (error) {
            logger.warn('Lobby: could not keep a note of a move', { error: { message: error?.message, stack: error?.stack }, lobbyId: this.id });
        }
    }

    /**
     * Track L: whether a Diplomat may take a seat here: there are others to make deals with, the server's model answers,
     * and no table has a Diplomat yet
     */
    private get diplomatAllowed(): boolean {
        return this.botsAllowed && formatUsesElimination(this.gameFormat) && this.server.isLlmClientFree;
    }

    /**
     * Track B: the host fills an empty seat with a bot playing the strategy named, between games. The bot plays a deck
     * from {@link chooseBotDecklist}, is always ready, and goes by a droid's name with "(bot)" after it.
     *
     * Track L: a Diplomat, which talks and makes deals, needs a model of its own: the server has one, so there is one
     * Diplomat at a time, at one table ({@link GameServer.isLlmClientFree}). The host may name its persona.
     */
    private addBot(socket: Socket, ...args: unknown[]): void {
        rejectCommandUnless(this.config.botsEnabled, CommandRejectionReason.NotAllowed, 'bots are not enabled on this server');
        rejectCommandUnless(
            args.length >= 1 && typeof args[0] === 'string' && isBotStrategyName(args[0]),
            CommandRejectionReason.InvalidArguments,
            'not a bot strategy'
        );
        const strategy = args[0] as BotStrategyName;
        const isDiplomat = strategy === BotStrategyName.Diplomat;
        rejectCommandUnless(args.length === 1 || (args.length === 2 && isDiplomat && isBotPersonaName(args[1])), CommandRejectionReason.InvalidArguments, 'not a persona');
        rejectCommandUnless(!isDiplomat || this.server.llmClient != null, CommandRejectionReason.NotAllowed, 'this server has no language model for a Diplomat bot');
        const owner = this.getUser(socket.user.getId());
        rejectCommandUnless(owner.id === this.lobbyOwnerId, CommandRejectionReason.NotAllowed, 'only the lobby\'s owner may add a bot');
        rejectCommandUnless(this.botsAllowed, CommandRejectionReason.NotAllowed, 'bots are only for a private Twin Suns or Limited lobby');
        rejectCommandUnless(!this.game, CommandRejectionReason.NotAllowed, 'bots are added between games');
        rejectCommandUnless(!this.isFilled(), CommandRejectionReason.NotAllowed, 'the lobby has no empty seat');

        rejectCommandUnless(!isDiplomat || this.server.isLlmAnswering, CommandRejectionReason.NotAllowed, 'the language model does not answer just now');
        rejectCommandUnless(!isDiplomat || this.diplomatAllowed, CommandRejectionReason.NotAllowed, 'the language model has a Diplomat already');
        const persona = isDiplomat ? args[1] as BotPersonaName ?? allBotPersonas[0].name : undefined;

        // where there are Diplomats, no other bot goes by one of their names
        const bot = this.addBotSeat(strategy, persona, this.server.llmClient ? allBotPersonas.map(({ name }) => personaBotName(name)) : []);
        logger.info(`Lobby: added bot ${bot.username} (${strategy}), id: ${bot.id} (${this.users.length} user(s))`, { lobbyId: this.id, userId: owner.id });
    }

    /**
     * Makes this the lobby of a game between two at a Sealed or Draft table. Nobody waits in it: the game starts once both
     * are here, a rematch is with the same decks and starts at once, and to change their deck the players go back to
     * their table.
     */
    public setLimitedMatch(match: ILimitedMatch): void {
        this.limitedMatch = match;
    }

    /** Has the player's cards show the arts they came out of their boosters in, for as long as they play this deck */
    public setCopyArts(userId: string, copyArts: CopyArts): void {
        this.getUser(userId).deck.copyArts = copyArts;
    }

    /** What the lobby is to `userId`, for the others at their Sealed or Draft table: null once their match in it is over */
    public limitedGameOf(userId: string): ILimitedGameState | null {
        if (this.isMatchComplete || !this.hasPlayer(userId)) {
            return null;
        }
        return {
            opponent: this.users.find((user) => user.id !== userId)?.username ?? null,
            isNew: this.getUser(userId).state == null,
        };
    }

    /** Seats a bot from a Sealed event or a draft, with its name there and the deck it built (`LimitedTable`); returns its id */
    public addLimitedBot(strategy: BotStrategyName, opponent: { name: string; decklist: ISwuDbFormatDecklist; copyArts: CopyArts }): string {
        Contract.assertTrue(this.botsAllowed && !this.isFilled(), `Lobby ${this.id} has no seat for a bot`);
        const bot = this.seatBot(strategy, opponent.name, opponent.decklist);
        this.setCopyArts(bot.id, opponent.copyArts);
        logger.info(`Lobby: added Limited bot ${bot.username} (${strategy}), id: ${bot.id}`, { lobbyId: this.id });
        return bot.id;
    }

    /**
     * Seats a bot playing the strategy named, with a deck from {@link chooseBotDecklist}: always ready, and named after a
     * droid with "(bot)" after it, or after its `persona`. It gets none of the `namesToKeep`.
     */
    private addBotSeat(strategy: BotStrategyName, persona?: BotPersonaName, namesToKeep: readonly string[] = []): LobbyUserWrapper {
        const taken = this.users.map((user) => user.username);
        const personaName = persona && personaBotName(persona);
        const username = personaName && !taken.includes(personaName) ? personaName : nextBotName([...taken, ...namesToKeep]);
        const validation: IDeckValidationProperties = { format: this.gameFormat, cardPool: this.cardPool };
        const decklist = chooseBotDecklist(this.deckValidator, {
            ...validation,
            name: `${username}'s deck`,
            randomness: new Randomness(uuid()),
            decksInUse: this.users.filter((user) => user.bot).map((user) => user.deck?.name),
        });
        return this.seatBot(strategy, username, decklist, persona);
    }

    private seatBot(strategy: BotStrategyName, username: string, decklist: ISwuDbFormatDecklist, persona?: BotPersonaName): LobbyUserWrapper {
        const validation: IDeckValidationProperties = { format: this.gameFormat, cardPool: this.cardPool };
        const deck = new Deck(decklist, this.cardDataGetter);
        const bot: LobbyUserWrapper = {
            id: `bot-${uuid()}`,
            username,
            state: 'connected',
            ready: true,
            socket: null,
            deck,
            deckValidationErrors: this.deckValidator.validateInternalDeck(deck.getDecklist(), validation),
            reportedBugs: 0,
            bot: { strategy, ...(persona && { persona }) },
        };
        this.users.push(bot);
        this.gameChat.addMessage('{0} has joined the lobby', this.lobbyChatPlayer(bot));
        return bot;
    }

    /**
     * Development (`POST /api/start-bot-game`): starts a game of bots, one a seat playing each strategy given, for
     * `watcher` to watch. The watcher is a spectator who sees every player's hand and resources, and may pause the bots,
     * have them make one move at a time, and change how fast they move and how long Hard thinks ({@link setBotWatch},
     * {@link stepBots}). The bots wait for the watcher to connect before their first move.
     */
    public async startBotGameAsync(watcher: User, strategies: readonly BotStrategyName[], teams: boolean): Promise<void> {
        Contract.assertTrue(this.users.length === 0 && !this.game, 'Lobby: a game of bots starts in a new lobby');
        this.botWatcherId = watcher.getId();
        this.lobbyOwnerId = watcher.getId();
        this.teamsEnabled = teams;
        // the watcher is a spectator (others may watch too, but they see only what a spectator sees)
        this.allowSpectators = true;
        // the Diplomats are each persona in turn, under its own name, which no other bot takes
        const personas = strategies.filter((strategy) => strategy === BotStrategyName.Diplomat)
            .map((_, index) => allBotPersonas[index % allBotPersonas.length].name);
        const personaNames = personas.map(personaBotName);
        for (const strategy of strategies) {
            this.addBotSeat(strategy, strategy === BotStrategyName.Diplomat ? personas.shift() : undefined, personaNames);
        }
        await this.startNewGameAsync();
        Contract.assertNotNullLike(this.botDriver, 'Lobby: the game of bots did not start');
        logger.info(`Lobby: started a game of bots (${strategies.join(', ')}${teams ? ', 2v2' : ''}) for ${watcher.getUsername()} to watch`, { lobbyId: this.id, userId: watcher.getId() });
    }

    /** Whether `socket` is the watcher's, in a development game of bots */
    private isBotWatcher(socket: Socket): boolean {
        return this.botWatcherId != null && socket.user.getId() === this.botWatcherId;
    }

    /**
     * Development: the watcher of a game of bots changes how its bots play (pausing them, how long they wait before each
     * move, how long Hard thinks, how many tries it takes and how far it looks ahead): an {@link IBotWatchChange}
     */
    private setBotWatch(socket: Socket, ...args: unknown[]): void {
        rejectCommandUnless(this.isBotWatcher(socket), CommandRejectionReason.NotAllowed, 'only the person watching a game of bots may change how they play');
        rejectCommandUnless(this.botDriver != null, CommandRejectionReason.NoGame, 'the game of bots is over');
        const change = args.length === 1 ? parseBotWatchChange(args[0]) : null;
        rejectCommandUnless(change != null, CommandRejectionReason.InvalidArguments, 'not a change to how the bots play');

        const driver = this.botDriver;
        if (change.moveDelayMs != null) {
            driver.setMoveDelay(change.moveDelayMs);
        }
        const budget = driver.thinkingBudget;
        if (budget && (change.maxThinkMs != null || change.maxTries != null || change.lookAhead != null)) {
            driver.setThinkingBudget({
                maxThinkMs: change.maxThinkMs ?? budget.maxThinkMs,
                maxTries: change.maxTries ?? budget.maxTries,
                lookAhead: change.lookAhead ?? budget.lookAhead,
            });
        }
        if (change.paused === true) {
            driver.pause();
        } else if (change.paused === false) {
            driver.resume();
        }
        this.sendBotWatcherState();
    }

    /** Development: while the bots of a watched game are paused, one makes the move that is due */
    private stepBots(socket: Socket): void {
        rejectCommandUnless(this.isBotWatcher(socket), CommandRejectionReason.NotAllowed, 'only the person watching a game of bots may step through their moves');
        rejectCommandUnless(this.botDriver != null, CommandRejectionReason.NoGame, 'the game of bots is over');
        rejectCommandUnless(this.botDriver.isPaused, CommandRejectionReason.NotAllowed, 'the bots step one move at a time only while paused');
        this.botDriver.step();
    }

    /** Development: what the watcher of a game of bots is told about them, by the seats their state names */
    private botWatchState(game: Game): IBotWatchState | undefined {
        const driver = this.botDriver;
        if (this.botWatcherId == null || !driver) {
            return undefined;
        }
        const players = game.getPlayers();
        const seatOf = (playerId: string) => SpectatorView.seatAt(players.findIndex((player) => player.id === playerId)).id;
        return {
            paused: driver.isPaused,
            moveDelayMs: driver.moveDelay,
            thinkingBudget: driver.thinkingBudget,
            thinkingSeat: driver.thinkingPlayerId ? seatOf(driver.thinkingPlayerId) : null,
            seats: players.map((player, index) => {
                const diplomat = driver.diplomats.find((bot) => bot.playerId === player.id);
                return {
                    seatId: SpectatorView.seatAt(index).id,
                    name: player.name,
                    strategy: this.users.find((user) => user.id === player.id)?.bot?.strategy,
                    ...(diplomat && { diplomat: diplomatWatch(diplomat, game, seatOf) }),
                };
            }),
            limits: BotWatchLimits,
        };
    }

    /**
     * Development: sends the watcher of a game of bots their game state, and only them: when the bots' status changes
     * with no new state for the players (pausing, a bot starting to think)
     */
    private sendBotWatcherState(): void {
        const watcher = this.spectators.find((spectator) => spectator.id === this.botWatcherId);
        if (this.game && watcher?.socket?.socket.connected) {
            this.sendSpectatorGameState(watcher.socket, this.game, watcher.id, this.getSpectatorSummary());
        }
    }

    /**
     * Track B: the lobby's owner gives one of its bots a deck of their choosing, between games (`POST
     * /api/lobby/:lobbyId/change-bot-deck`). A bot cannot fix a deck, so only one that is legal as it stands is taken;
     * otherwise the bot keeps the deck it has.
     */
    public changeBotDeck(callerId: string, botId: string, deck: ISwuDbFormatDecklist): IBotDeckChangeResult {
        if (callerId !== this.lobbyOwnerId) {
            return { refusal: BotDeckChangeRefusal.NotLobbyOwner };
        }
        const bot = this.users.find((user) => user.bot && user.id === botId);
        if (!bot) {
            return { refusal: BotDeckChangeRefusal.NoSuchBot };
        }
        if (this.game) {
            return { refusal: BotDeckChangeRefusal.GameInProgress };
        }

        const validation: IDeckValidationProperties = { format: this.gameFormat, cardPool: this.cardPool };
        const importDeckErrors = this.deckValidator.validateSwuDbDeck(deck, validation);
        if (Object.keys(importDeckErrors).length > 0) {
            return { refusal: BotDeckChangeRefusal.IllegalDeck, importDeckErrors };
        }

        bot.deck = new Deck(deck, this.cardDataGetter);
        bot.deckValidationErrors = this.deckValidator.validateInternalDeck(bot.deck.getDecklist(), validation);
        if (this.winHistory.gamesToWinMode === GamesToWinMode.BestOfOne) {
            this.winHistory.deckChangedSinceLastGame = true;
        }
        logger.info(`Lobby: owner gave bot ${bot.username} a deck`, { lobbyId: this.id, userId: callerId });
        this.updateUserLastActivity(callerId);

        return {};
    }

    /** Track B: the host takes a bot out of the lobby, between games */
    private removeBot(socket: Socket, ...args: unknown[]): void {
        rejectCommandUnless(args.length === 1 && typeof args[0] === 'string', CommandRejectionReason.InvalidArguments, 'not a player id');
        const owner = this.getUser(socket.user.getId());
        rejectCommandUnless(owner.id === this.lobbyOwnerId, CommandRejectionReason.NotAllowed, 'only the lobby\'s owner may remove a bot');
        const bot = this.users.find((user) => user.id === args[0] && user.bot);
        rejectCommandUnless(bot != null, CommandRejectionReason.InvalidArguments, 'no bot in this lobby has that id');
        rejectCommandUnless(!this.game, CommandRejectionReason.NotAllowed, 'bots are removed between games');

        this.users = this.users.filter((user) => user !== bot);
        logger.info(`Lobby: removed bot ${bot.username}, id: ${bot.id} (${this.users.length} user(s))`, { lobbyId: this.id, userId: owner.id });
        this.gameChat.addMessage('{0} has left the lobby', this.lobbyChatPlayer(bot));
    }

    /** Track B: has the game's bots play their seats, if it has any */
    private startBots(game: Game): void {
        const seats: ILobbyBotSeat[] = this.users
            .filter((user) => user.bot)
            .map((user) => ({ playerId: user.id, strategy: user.bot.strategy, persona: user.bot.persona }));
        if (seats.length === 0) {
            return;
        }

        const botMoveWatch = new BotMoveWatch(game);
        this.botMoveWatch = botMoveWatch;
        this.botDriver = new LobbyBotDriver(game, seats, this.scheduler, {
            afterMove: () => this.sendGameState(game),
            onError: (error) => {
                logger.error('Lobby: error during a bot move', { error: { message: error.message, stack: error.stack }, lobbyId: this.id });
                game.recordError(error);
            },
            onThinkingChanged: () => {
                // players see who is thinking, for the Move now button; the watcher of a game of bots, in its own view
                this.sendLobbyState();
                this.sendBotWatcherState();
            },
            say: (playerId, text) => {
                if (this.checkUserCanChat(playerId, 'bot chat message')) {
                    game.chat(playerId, text);
                    this.sendGameState(game);
                }
            },
            onTypingChanged: (playerId, isTyping) => {
                this.gameChat.setTypingState(playerId, isTyping);
                this.sendLobbyState();
            },
            onPlanChanged: (diplomat) => {
                // once for each time the model goes away: it is asked again after every action
                if (!diplomat.isPlanning && diplomat.failuresInARow === 1) {
                    logger.warn(`Lobby: no plan for ${diplomat.persona.droidName} from its model (${diplomat.lastFailure.failure}): ${diplomat.lastFailure.detail}`, { lobbyId: this.id });
                }
                this.sendBotWatcherState();
            },
            watchMove: (playerId, command) => {
                this.keepingNotes(() => this.server.moveNotes?.onBotMove(this.game, playerId, command));
                const moveApplied = botMoveWatch.watch(playerId, command);
                return () => {
                    const effect = moveApplied();
                    const slowMode = this.activeSlowMode;
                    return slowMode ? slowModeExtraWaitMs(slowMode, effect) : 0;
                };
            },
        }, { errorMetadata: { lobbyId: this.id }, llmClient: this.server.llmClient });
        if (this.activeSlowMode) {
            this.applySlowModeToBots();
        }

        // a game of bots waits for the person watching it
        if (this.botWatcherId != null && !this.botWatcherArrived) {
            this.botDriver.pause();
        }
    }

    private assertSettingType(settingName: string, settingValue: any, expectedType: string): void {
        rejectCommandUnless(typeof settingValue === expectedType, CommandRejectionReason.InvalidArguments, `the value of ${settingName} is not a ${expectedType}`);
    }

    /**
     * Sends a `requestScreenResolution` socket event to every connected player at game start.
     * Players reply via the `reportScreenResolution` lobby command, which logs the result.
     */
    private requestScreenResolutionsForGameStart(): void {
        for (const user of this.users) {
            try {
                user.socket?.send('requestScreenResolution');
            } catch (error) {
                logger.warn('Lobby: failed to send requestScreenResolution to user', {
                    lobbyId: this.id,
                    userId: user.id,
                    error: { message: error?.message, stack: error?.stack },
                });
            }
        }
    }

    /**
     * Lobby command handler invoked by clients in response to `requestScreenResolution`.
     * Logs the player's screen resolution as a structured field for log aggregation.
     */
    private reportScreenResolution(socket: Socket, payload: any): void {
        const userId = socket.user.getId();
        const user = this.getUser(userId);
        if (!user || !this.game) {
            return;
        }

        const width = payload?.width;
        const height = payload?.height;
        if (
            !Number.isInteger(width) || !Number.isInteger(height) ||
            width <= 0 || height <= 0
        ) {
            throw new CommandRejectedError(CommandRejectionReason.InvalidArguments, 'the screen resolution is not two positive whole numbers');
        }

        logger.info(`[Lobby] Player screen resolution at game start: ${width}x${height}`, {
            lobbyId: this.id,
            gameId: this.game.id,
            userId,
            username: user.username,
            screenResolution: { width, height },
        });
    }

    private async submitReport(socket: Socket, ...args: any[]): Promise<void> {
        rejectCommandUnless(EnumHelpers.isEnumValue(args[0], ReportType), CommandRejectionReason.InvalidArguments, 'not a kind of report');
        const reportType = args[0] as ReportType;
        const reportMessage = args[1];
        const playerReportType = Object.values(PlayerReportType).includes(args[2]) ? args[2] as PlayerReportType : null;
        const resultEvent = reportType === ReportType.BugReport ? 'bugReportResult' : 'playerReportResult';
        const reportLabel = reportType === ReportType.BugReport ? 'bug report' : 'player report';

        // the client only offers reports to logged-in players, and player reports only against logged-in opponents
        const sender = this.users.find((u) => u.id === socket.user.getId());
        const opponentUser = this.users.find((u) => u.id !== socket.user.getId());
        if ((sender && this.isLobbyUserAnonymous(sender)) ||
          (reportType === ReportType.PlayerReport && opponentUser && this.isLobbyUserAnonymous(opponentUser))) {
            logger.warn(`Lobby (submitReport): dropped ${reportLabel} from user ${socket.user.getId()}: anonymous reporter or reported player`, {
                lobbyId: this.id,
                userId: socket.user.getId(),
            });
            socket.send(resultEvent, {
                id: uuid(),
                success: false,
                message: 'Please log in to submit reports',
            });
            return;
        }

        const modActionService = this.server.modActionService;
        if (!modActionService) {
            logger.error('Lobby (submitReport): mod action service unavailable, allowing report without checking restrictions', {
                lobbyId: this.id,
                userId: socket.user.getId(),
            });
        } else if (modActionService.isReportingDisabled(socket.user.getId())) {
            logger.info(`Lobby (submitReport): Blocked ${reportLabel} from ${socket.user.getId()}, reporting is disabled`, {
                lobbyId: this.id,
                userId: socket.user.getId(),
            });
            socket.send(resultEvent, {
                id: uuid(),
                success: false,
                message: 'Reporting has been disabled for your account'
            });
            return;
        }

        try {
            let parsedDescription = '';
            let screenResolution = null;
            let viewport = null;

            if (reportMessage && typeof reportMessage === 'object') {
                parsedDescription = typeof reportMessage.description === 'string' ? reportMessage.description : '';
                // Sent by the client as-is (bug reports only); anything that is not a plain size is dropped
                screenResolution = ReportDimensionsSchema.safeParse(reportMessage.screenResolution).data ?? null;
                viewport = ReportDimensionsSchema.safeParse(reportMessage.viewport).data ?? null;
            } else {
                parsedDescription = typeof reportMessage === 'string' ? reportMessage : '';
            }

            const gameState = this.game
                ? this.game.captureGameState(socket.user.getId())
                : { phase: 'action', player1: {}, player2: {} };

            let gameMessages: ISerializedMessage[];
            let chatMessages: ISerializedMessage[] | undefined;
            let opponent: { id: string; username: string };
            if (this.game) {
                const opponentObject = this.game.getPlayers().find((u) => u.id !== socket.user.getId());
                opponent = { id: opponentObject.id, username: opponentObject.user.username };
                // A player report keeps chat in its own log, so its game log leaves the chat out
                gameMessages = reportType === ReportType.BugReport ? this.game.getLogMessages() : this.game.gameChat.getGameLogMessages();
                if (reportType === ReportType.PlayerReport) {
                    chatMessages = this.game.gameChat.getPlayerChatMessages();
                }
            } else {
                // this is for lobby player reports
                const opponentObject = this.users.find((u) => u.id !== socket.user.getId());
                if (opponentObject) {
                    opponent = { id: opponentObject.id, username: opponentObject.username };
                } else {
                    throw new Error(`${reportLabel} failed since opponent wasn't found`);
                }
                gameMessages = reportType === ReportType.BugReport ? this.gameChat.messages : this.gameChat.getGameLogMessages();
                chatMessages = this.gameChat.getPlayerChatMessages();
            }

            // Player reports are stored for the mod tools dashboard and, while the dashboard is rolling out,
            // also sent to Discord as a backup. The report counts as sent if either of them takes it.
            if (reportType === ReportType.PlayerReport) {
                const [storeResult, discordResult] = await Promise.allSettled([
                    this.server.playerReportService.createReportAsync({
                        reporter: { id: socket.user.getId(), username: socket.user.getUsername() },
                        reportedPlayer: opponent,
                        offense: playerReportType ?? PlayerReportType.Other,
                        description: parsedDescription,
                        lobbyId: this.id,
                        gameId: this.game?.id,
                        gameFormat: String(this.gameFormat),
                        matchType: String(this.matchmakingType),
                        gameStepsSinceLastUndo: this.game?.snapshotManager.gameStepsSinceLastUndo,
                        // Screen and viewport size are only kept for bug reports; a player report does not need them
                        gameMessages,
                        chatMessages: chatMessages ?? [],
                    }),
                    // async so that a throw while formatting rejects this leg alone instead of the whole report
                    (async () => await this.discordDispatcher.formatAndSendReportAsync(
                        this.discordDispatcher.formatReport(
                            parsedDescription,
                            gameState,
                            playerReportType,
                            socket.user,
                            opponent,
                            // The Discord copy keeps its original layout: the game log with the chat interleaved
                            (this.game ? this.game.gameChat : this.gameChat).messages,
                            this.id,
                            this.gameFormat,
                            this.matchmakingType,
                            this.game?.snapshotManager.gameStepsSinceLastUndo,
                            this.game?.id,
                            screenResolution,
                            viewport,
                            chatMessages
                        ),
                        reportType
                    ))(),
                ]);

                if (storeResult.status === 'rejected') {
                    logger.error('Lobby (submitReport): failed to store player report for the mod tools', {
                        error: { message: storeResult.reason?.message, stack: storeResult.reason?.stack },
                        lobbyId: this.id,
                        userId: socket.user.getId(),
                    });
                }
                // the dispatcher logs its own failures
                const sentToDiscord = discordResult.status === 'fulfilled' && !!discordResult.value;
                if (storeResult.status === 'rejected' && !sentToDiscord) {
                    throw new Error(`${reportLabel} could neither be stored nor sent to Discord. See logs for details.`);
                }

                socket.send(resultEvent, {
                    id: uuid(),
                    success: true,
                    message: `Successfully sent ${reportLabel}`
                });
                this.sendLobbyState();
                return;
            }

            const report = this.discordDispatcher.formatReport(
                parsedDescription,
                gameState,
                null,
                socket.user,
                opponent,
                gameMessages,
                this.id,
                this.gameFormat,
                this.matchmakingType,
                this.game?.snapshotManager.gameStepsSinceLastUndo,
                this.game?.id,
                screenResolution,
                viewport,
                undefined,
                this.game?.getErrorHistory()
            );

            const success = await this.discordDispatcher.formatAndSendReportAsync(report, reportType);
            if (!success) {
                throw new Error(`${reportLabel} failed to send to discord. See logs for details.`);
            }
            const existingUser = this.users.find((u) => u.id === socket.user.getId());
            existingUser.reportedBugs += 1;

            socket.send(resultEvent, {
                id: uuid(),
                success: true,
                message: `Successfully sent ${reportLabel}`
            });

            this.game.addAlert(
                AlertType.Notification,
                `{0} has submitted a ${reportLabel}`,
                this.game.getPlayerById(existingUser.id)
            );

            this.sendLobbyState();
        } catch (error) {
            logger.error(`Error processing ${reportLabel}`, {
                error: { message: error.message, stack: error.stack },
                lobbyId: this.id,
                userId: socket.user.id
            });

            socket.send(resultEvent, {
                id: uuid(),
                success: false,
                message: `An error occurred while processing your ${reportLabel}.`
            });
        }
    }
}
