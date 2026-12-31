/**
 * The commands a player's client may send on the `lobby` socket event: each names the `Lobby` method that handles it.
 * Every other method on `Lobby` is server-internal, and a command not listed here is refused ({@link CommandRejectionReason}).
 */
export enum LobbyCommand {
    AddBot = 'addBot',
    ConcedeBo3 = 'concedeBo3',
    HurryBot = 'hurryBot',
    MuteChat = 'muteChat',
    NoteMove = 'noteMove',
    ProceedToNextBo3Game = 'proceedToNextBo3Game',
    Rematch = 'rematch',
    ReportScreenResolution = 'reportScreenResolution',
    RemoveBot = 'removeBot',
    RequestRematch = 'requestRematch',
    RetransmitGameMessages = 'retransmitGameMessages',
    SendChatMessage = 'sendChatMessage',
    SetCosmetics = 'setCosmetics',
    SetBotWatch = 'setBotWatch',
    SetReadyStatus = 'setReadyStatus',
    SetTeam = 'setTeam',
    StartGameAsync = 'startGameAsync',
    StepBots = 'stepBots',
    SubmitReport = 'submitReport',
    TypingState = 'typingState',
    UpdateDeck = 'updateDeck',
    UpdateSetting = 'updateSetting',
}

/**
 * The commands a player's client may send on the `game` socket event: each names the `Game` method that handles it,
 * including the commands the engine puts on prompt buttons. Every other method on `Game` is server-internal, and a
 * command not listed here is refused.
 */
export enum GameCommand {
    CardClicked = 'cardClicked',
    Chat = 'chat',
    Concede = 'concede',
    MenuButton = 'menuButton',
    PerCardMenuButton = 'perCardMenuButton',
    RollbackToSnapshot = 'rollbackToSnapshot',
    StatefulPromptResults = 'statefulPromptResults',
    TeamChat = 'teamChat',
    ToggleOptionSetting = 'toggleOptionSetting',
}

/** The lobby settings a lobby's owner may change with the `updateSetting` command. */
export enum LobbySettingKeys {

    /** A boolean */
    RequestUndo = 'requestUndo',

    /** A boolean; it can be turned off only in a private lobby */
    AllowSpectators = 'allowSpectators',

    /** House rule of a private lobby: a whole number of HP added to every base (see IHouseRules) */
    ExtraBaseHp = 'extraBaseHp',

    /** House rule of a private Twin Suns or Faux Suns lobby: a boolean, whether the Credit counter is used */
    CreditCounter = 'creditCounter',

    /** House rule of a private Twin Suns or Faux Suns lobby: a boolean, whether the Restore counter is used */
    RestoreCounter = 'restoreCounter',

    /** 2v2 Twin Suns, in a private best-of-one Twin Suns lobby: a boolean, whether the players play in two teams of two */
    Teams = 'teams',

    /** In a private Twin Suns lobby, also during a game: a change to the slow mode (`SlowModeChange`), any of its fields */
    SlowMode = 'slowMode',
}

/**
 * The lobby commands a spectator's client may send, each with the `Lobby` method that answers it for a spectator. A
 * spectator's commands have their own methods, so what a spectator is sent follows the handler its request came in on. A
 * spectator has no `game` event, and any other command is refused.
 */
export const spectatorCommands: ReadonlyMap<string, string> = new Map<LobbyCommand, string>([
    [LobbyCommand.RetransmitGameMessages, 'retransmitGameMessagesToSpectator'],

    // development: the person watching a game of bots (`POST /api/start-bot-game`), and only them, controls its bots
    [LobbyCommand.SetBotWatch, 'setBotWatch'],
    [LobbyCommand.StepBots, 'stepBots'],
]);

/** The most characters a chat message may have, in a lobby (`sendChatMessage`) or in a game (`chat`). */
export const maxChatMessageLength = 1000;

/** Whether `message` is one a player may send to a chat: a string of at most {@link maxChatMessageLength} characters. */
export function isChatMessage(message: unknown): message is string {
    return typeof message === 'string' && message.length <= maxChatMessageLength;
}

/** The event a client is sent when the server refuses one of its commands. It carries an {@link ICommandRejection}. */
export const commandRejectedEvent = 'commandRejected';

/** Why the server refused a command, as the client is told: a fixed code, never the server's own error message. */
export enum CommandRejectionReason {

    /** The channel has no such command; for a spectator, that is any command but theirs. */
    UnknownCommand = 'unknownCommand',

    /** The command's arguments are not ones it can use. */
    InvalidArguments = 'invalidArguments',

    /** The sender may not send the command, or not now: a setting only the lobby's owner may change, for example. */
    NotAllowed = 'notAllowed',

    /** A command for a game, sent while the lobby has none. */
    NoGame = 'noGame',

    /** The sender has sent the command too often lately; it is answered again once enough time has passed. */
    RateLimited = 'rateLimited',
}

/** What the {@link commandRejectedEvent} carries: the command as sent (cut to 64 characters) and why it was refused. */
export interface ICommandRejection {
    command: string;
    reason: CommandRejectionReason;
}

/**
 * Thrown by a command that refuses what a client sent it. `Lobby`'s dispatchers catch it, log it as a warning and send
 * the sender the {@link commandRejectedEvent}; any other error is the server's own, and is logged as an error. Its message
 * is for the log only, and should not repeat what the client sent.
 */
export class CommandRejectedError extends Error {
    public constructor(public readonly reason: CommandRejectionReason, message: string) {
        super(message);
    }
}

/** Refuses the command, with a {@link CommandRejectedError}, unless `condition` holds. */
export function rejectCommandUnless(condition: boolean, reason: CommandRejectionReason, message: string): asserts condition {
    if (!condition) {
        throw new CommandRejectedError(reason, message);
    }
}
