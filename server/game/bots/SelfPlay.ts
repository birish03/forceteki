import seedrandom from 'seedrandom';
import { Game } from '../core/Game';
import type { GameConfiguration } from '../core/GameInterfaces';
import { CardPool, EventName, GameErrorSeverity, PhaseName, SwuGameFormat } from '../core/Constants';
import type { Player } from '../core/Player';
import { PromptType } from '../core/gameSteps/PromptInterfaces';
import { Randomness } from '../core/Randomness';
import { getUserWithDefaultsSet } from '../../Settings';
import { NoopScheduler } from '../../utils/NoopScheduler';
import type { CardDataGetter } from '../../utils/cardData/CardDataGetter';
import { Deck } from '../../utils/deck/Deck';
import type { DeckValidator } from '../../utils/deck/DeckValidator';
import type { ISwuDbFormatDecklist } from '../../utils/deck/DeckInterfaces';
import { buildTestDecklist } from '../../utils/deck/TestDecklistBuilder';
import type { IBotChoice } from './BotChoices';
import { BotPlayer } from './BotPlayer';
import { gameLogLines } from './GameLogText';
import { chooseBotDecklist, readyMadeBotDecks } from './BotDecks';
import { playerDecks } from './PlayerDecks';
import { createBotStrategy } from './strategies/BotStrategies';
import { unitValue } from './strategies/BotEvaluation';
import { BotStrategyName } from './strategies/BotStrategyName';
import type { IBotStrategy, IBotThinking } from './strategies/IBotStrategy';

export interface ISelfPlayOptions {
    cardDataGetter: CardDataGetter;
    deckValidator: DeckValidator;

    /** Makes the game (decks, shuffles, the bots' choices) repeatable: the same seed plays the same game */
    seed: string;

    /** Default 4 */
    playerCount?: number;

    /** 2v2 Twin Suns (RULES.md "2v2 Twin Suns"): bot1 and bot3 play bot2 and bot4. Needs 4 players. Default false. */
    teams?: boolean;

    /** Default Twin Suns */
    format?: SwuGameFormat;

    /** Default Unlimited */
    cardPool?: CardPool;

    /** The game stops (as `stalled`) after this many bot answers. Default 4000. */
    maxAnswers?: number;

    /**
     * The strategy for each seat, in seat order (player1 first): a strategy's name, for a new one in that seat, or a
     * strategy to use as it is (don't give one strategy object to two seats: a strategy may remember its own game).
     * Fewer than the seats repeat from the start. Default random for every seat.
     */
    strategies?: (BotStrategyName | IBotStrategy)[];

    /** Also build every player's game state after each answer, as the server does before sending it. Default true. */
    checkGameState?: boolean;

    /** Default {@link SelfPlayDecks.Random} */
    decks?: SelfPlayDecks;

    /** Each seat's deck, in seat order, instead of {@link decks}: Sealed and Draft decks, say (`LimitedSelfPlay.ts`) */
    decklists?: readonly ISwuDbFormatDecklist[];

    /** Return the game's log as text in {@link ISelfPlayResult.gameLog}, to read what the bots did. Default false. */
    keepGameLog?: boolean;

    /**
     * Record each player's board at the end of every action phase in {@link ISelfPlayResult.roundEnds}, to learn from
     * (`scripts/bot-learn-unit-values.js`). Default false.
     */
    recordRoundEnds?: boolean;

    /**
     * Called whenever a seat's bot is about to choose an action in its action window, before it chooses: for reading real
     * positions out of a game (the LLM bots' prompt set, `scripts/llm-bot-prompts.js`). Never during a simulation.
     */
    onActionWindow?: (game: Game, player: Player) => void;
}


/**
 * How a bot that thinks (Hard) thinks in self-play: with nothing else to make way for, and by its number of tries only,
 * not by the clock, so that a game plays out the same from the same seed however fast the machine is. Self-play records
 * how long each decision took, to check Hard's tries fit the time a lobby gives it.
 */
const selfPlayThinking: IBotThinking = {
    yieldAsync: () => Promise.resolve(true),
    now: () => 0,
    hurried: () => false,
};

/** The decks the bots play in a self-play game */
export enum SelfPlayDecks {

    /** Random legal decks, of any aspects: they bring the most different cards into play, for finding crashes */
    Random = 'random',

    /** The decks bots get in a lobby (see `chooseBotDecklist`), for judging how well they play */
    Bot = 'bot',

    /** Each seat one of the precons and the group's own decks (`PlayerDecks.ts`), all different: decks the bots were not tuned for */
    Lists = 'lists',

    /** Decks built around random leaders and their aspects, as a bot gets when no ready-made deck is legal: any deck at all */
    Fitted = 'fitted',
}

/** Something that went wrong in a self-play game, with what is needed to replay it */
export interface ISelfPlayError {
    message: string;
    stack?: string;
    severity?: string;

    /** How many answers had been given when it happened, and the latest ones (newest last) */
    answerIndex: number;
    recentAnswers: string[];
}

export enum SelfPlayOutcome {

    /** The game ended normally */
    Ended = 'ended',

    /** The answer limit was reached before the game ended */
    Stalled = 'stalled',

    /** Nobody had anything to answer, but the game hadn't ended */
    Stuck = 'stuck',

    /** The game reported an error that halts it, or threw */
    Crashed = 'crashed',
}

/** How long one seat's bot took to decide, in milliseconds, over the answers it gave */
export interface ISelfPlayDecisionTimes {

    /** Answers the bot gave, and the time they took */
    decisions: number;
    totalMs: number;
    slowestMs: number;

    /** The answers in its action windows (where it chooses what to do next), and the time those took */
    actionDecisions: number;
    actionTotalMs: number;
}

export interface ISelfPlayResult {
    seed: string;
    outcome: SelfPlayOutcome;
    answers: number;
    rounds: number;
    winners: readonly string[];

    /** The strategy in each seat, in seat order (`bot1` first) */
    strategies: BotStrategyName[];

    /** Each player's leaders and base, e.g. `player1: Han Solo + Leia Organa / Echo Base` */
    decks: string[];

    /** How long each seat's bot took to decide, in seat order */
    decisionTimes: ISelfPlayDecisionTimes[];

    /** Who had the initiative in the first round (`bot1`, ...), the first to act: null if the game never got that far */
    firstPlayer: string | null;

    /** Each player's base as the game stopped, in seat order: empty if it never started */
    finalBases: ISelfPlayFinalBase[];
    errors: ISelfPlayError[];

    /** When the game stalled, the latest answers before it stopped (newest last), to see what went round in circles */
    lastAnswers?: string[];

    /** The game's log, one line a message, when {@link ISelfPlayOptions.keepGameLog} asked for it */
    gameLog?: string[];

    /** Each player's board at the end of each action phase, when {@link ISelfPlayOptions.recordRoundEnds} asked for it */
    roundEnds?: ISelfPlayRoundEnd[];
}

/** Every player's board at the end of an action phase, in seat order */
export interface ISelfPlayRoundEnd {
    round: number;
    players: ISelfPlayBoard[];
}

/** A player's board at the end of an action phase */
export interface ISelfPlayBoard {

    /** Base HP left: 0 once it is defeated */
    baseHp: number;
    handSize: number;
    resources: number;

    /** The units they control in the arenas, by internal name, each with its value by its stats ({@link unitValue}) */
    units: { name: string; value: number }[];
}

/** A player's base as a self-play game stopped */
export interface ISelfPlayFinalBase {

    /** HP left: 0 once it is defeated */
    hp: number;

    /** The base's full HP */
    maxHp: number;

    /** The base is gone: its player was eliminated, or in 2v2 the base was defeated */
    eliminated: boolean;
}

const RECENT_ANSWERS_KEPT = 15;

/**
 * Plays one whole game between bots, with random legal decks, without a server or browsers (roadmap Track B, B1). The
 * bots answer prompts exactly as browsers would, so every crash it finds is one a real game could hit. Errors are
 * collected rather than thrown, so one run can play many games.
 */
/** A seat's deck, as {@link ISelfPlayOptions.decks} says; `chosen` are the seats' decks before it */
function chooseSelfPlayDecklist(
    options: ISelfPlayOptions,
    deckOptions: { format: SwuGameFormat; cardPool: CardPool; randomness: Randomness },
    playerId: string,
    chosen: readonly ISwuDbFormatDecklist[],
): ISwuDbFormatDecklist {
    const decksInUse = chosen.map((decklist) => decklist.metadata?.name);
    switch (options.decks ?? SelfPlayDecks.Random) {
        case SelfPlayDecks.Bot:
            return chooseBotDecklist(options.deckValidator, { ...deckOptions, name: `${playerId}'s deck`, decksInUse });
        case SelfPlayDecks.Lists:
            return chooseBotDecklist(options.deckValidator, {
                ...deckOptions,
                name: `${playerId}'s deck`,
                decksInUse,
                readyMadeDecks: [...readyMadeBotDecks, ...playerDecks],
            });
        case SelfPlayDecks.Fitted:
            return buildTestDecklist(options.deckValidator, { ...deckOptions, name: `${playerId}'s deck`, fitToLeaders: true });
        case SelfPlayDecks.Random:
            return buildTestDecklist(options.deckValidator, { ...deckOptions, name: `${playerId}'s random deck` });
    }
}

export async function runSelfPlayGameAsync(options: ISelfPlayOptions): Promise<ISelfPlayResult> {
    const playerCount = options.playerCount ?? 4;
    const format = options.format ?? SwuGameFormat.TwinSuns;
    const cardPool = options.cardPool ?? CardPool.Unlimited;
    const maxAnswers = options.maxAnswers ?? 4000;
    const checkGameState = options.checkGameState ?? true;
    const random = seedrandom(`${options.seed}:bots`);

    const errors: ISelfPlayError[] = [];
    const recentAnswers: string[] = [];
    let answers = 0;
    let halted = false;
    const recordError = (error: Error, severity?: string) => {
        errors.push({ message: error?.message ?? String(error), stack: error?.stack, severity, answerIndex: answers, recentAnswers: [...recentAnswers] });
    };

    const playerIds = Array.from({ length: playerCount }, (_, index) => `bot${index + 1}`);
    if (options.teams && playerCount !== 4) {
        throw new Error(`2v2 Twin Suns needs 4 players, not ${playerCount}`);
    }
    // seated alternating teams, so teammates sit across from each other
    const teams = options.teams ? [[playerIds[0], playerIds[2]], [playerIds[1], playerIds[3]]] : undefined;
    const seatStrategies = options.strategies ?? [BotStrategyName.Random];
    const strategies = playerIds.map((_, index) => {
        const strategy = seatStrategies[index % seatStrategies.length];
        return typeof strategy === 'string' ? createBotStrategy(strategy) : strategy;
    });
    const strategyNames = strategies.map((strategy) => strategy.name);
    const decklists: ISwuDbFormatDecklist[] = [];
    for (const [index, playerId] of playerIds.entries()) {
        if (options.decklists) {
            decklists.push(options.decklists[index]);
            continue;
        }
        const deckOptions = { format, cardPool, randomness: new Randomness(`${options.seed}:${playerId}:deck`) };
        decklists.push(chooseSelfPlayDecklist(options, deckOptions, playerId, decklists));
    }

    const router = {
        id: `selfplay-${options.seed}`,
        handleError: (_game: Game, error: Error, severity: GameErrorSeverity) => {
            recordError(error, severity);
            if (severity === GameErrorSeverity.SevereHaltGame) {
                halted = true;
            }
        },
        handleSerializationFailure: (_game: Game, error: Error) => recordError(error, 'serialization'),
        handleGameEnd: () => undefined,
        handleUndoGameEnd: () => undefined,
    };

    const configuration: GameConfiguration = {
        id: router.id,
        owner: playerIds[0],
        players: playerIds.map((id) => getUserWithDefaultsSet({ id, username: id, settings: { optionSettings: { autoSingleTarget: false } } })),
        format,
        teams,
        cardDataGetter: options.cardDataGetter,
        pushUpdate: () => undefined,
        scheduler: new NoopScheduler(),
    };

    let game: Game;
    try {
        // the router only needs what the game calls on it, so it is a plain object rather than a Lobby
        game = new Game(configuration, { router: router as never });
        game.setRandomSeed(`${options.seed}:game`);
        playerIds.forEach((playerId, index) => game.selectDeck(playerId, new Deck(decklists[index], options.cardDataGetter)));
        await game.initialiseAsync();
    } catch (error) {
        recordError(error);
        return { seed: options.seed, outcome: SelfPlayOutcome.Crashed, answers, rounds: 0, winners: [], strategies: strategyNames, decks: describeDecks(playerIds, decklists), decisionTimes: [], firstPlayer: null, finalBases: [], errors };
    }

    const bots = playerIds.map((playerId, index) => new BotPlayer(game, playerId, strategies[index], random));
    const roundEnds: ISelfPlayRoundEnd[] = [];
    if (options.recordRoundEnds) {
        game.on(EventName.OnPhaseEndedCleanup, (event: { phase?: PhaseName }) => {
            if (event?.phase === PhaseName.Action && !game.isSimulating) {
                roundEnds.push({ round: game.roundNumber, players: game.getPlayers().map(boardOf) });
            }
        });
    }
    const decisionTimes: ISelfPlayDecisionTimes[] = bots.map(() => ({ decisions: 0, totalMs: 0, slowestMs: 0, actionDecisions: 0, actionTotalMs: 0 }));

    let outcome = SelfPlayOutcome.Stalled;
    let nextBot = 0;
    let firstPlayer: string | null = null;
    while (answers < maxAnswers) {
        if (!firstPlayer && game.currentPhase === PhaseName.Action) {
            firstPlayer = game.initiativePlayer?.id ?? null;
        }
        if (game.isEnded) {
            outcome = SelfPlayOutcome.Ended;
            break;
        }
        if (halted) {
            outcome = SelfPlayOutcome.Crashed;
            break;
        }

        // whoever has something to answer, taking turns when several do (setup choices are made by everyone at once)
        let decision: { bot: BotPlayer; choice: IBotChoice } | null = null;
        for (let offset = 0; offset < bots.length && !decision; offset++) {
            const seat = (nextBot + offset) % bots.length;
            const bot = bots[seat];
            const isActionWindow = bot.player.currentPrompt().promptType === PromptType.ActionWindow;
            const started = performance.now();
            let choice: IBotChoice | null;
            try {
                if (isActionWindow) {
                    options.onActionWindow?.(game, bot.player);
                }
                choice = await bot.decideAsync(selfPlayThinking);
            } catch (error) {
                // a bot that fails to decide is a crash too, reported with what led to it
                recordError(error, 'thrown by the bot');
                halted = true;
                break;
            }
            if (choice) {
                recordDecisionTime(decisionTimes[seat], performance.now() - started, isActionWindow);
                decision = { bot, choice };
                nextBot = (seat + 1) % bots.length;
            }
        }
        if (halted) {
            outcome = SelfPlayOutcome.Crashed;
            break;
        }
        if (!decision) {
            outcome = SelfPlayOutcome.Stuck;
            break;
        }

        recentAnswers.push(`${decision.bot.playerId} [${game.currentPhase ?? '-'} r${game.roundNumber}] ${decision.choice.kind}: ${decision.choice.label}`);
        if (recentAnswers.length > RECENT_ANSWERS_KEPT) {
            recentAnswers.shift();
        }
        answers++;

        try {
            decision.bot.sendCommand(decision.choice.command);
            if (checkGameState) {
                for (const playerId of playerIds) {
                    game.getState(playerId);
                }
            }
        } catch (error) {
            recordError(error, 'thrown');
            outcome = SelfPlayOutcome.Crashed;
            break;
        }
    }

    return {
        seed: options.seed,
        outcome,
        answers,
        rounds: game.roundNumber,
        winners: game.winnerNames,
        strategies: strategyNames,
        decks: describeDecks(playerIds, decklists),
        decisionTimes,
        firstPlayer,
        finalBases: game.getPlayers().map((player) => ({
            hp: player.baseDefeated ? 0 : Math.max(0, player.base.remainingHp),
            maxHp: player.base.getHp(),
            eliminated: player.isOutOfTeamGame,
        })),
        errors,
        lastAnswers: outcome === SelfPlayOutcome.Stalled ? [...recentAnswers] : undefined,
        gameLog: options.keepGameLog ? gameLogLines(game) : undefined,
        roundEnds: options.recordRoundEnds ? roundEnds : undefined,
    };
}

function boardOf(player: Player): ISelfPlayBoard {
    return {
        baseHp: player.baseDefeated ? 0 : Math.max(0, player.base.remainingHp),
        handSize: player.hand.length,
        resources: player.resources.length,
        units: player.getArenaUnits().map((unit) => ({ name: unit.internalName, value: unitValue(unit) })),
    };
}

function recordDecisionTime(times: ISelfPlayDecisionTimes, ms: number, isActionWindow: boolean): void {
    times.decisions++;
    times.totalMs += ms;
    times.slowestMs = Math.max(times.slowestMs, ms);
    if (isActionWindow) {
        times.actionDecisions++;
        times.actionTotalMs += ms;
    }
}

function describeDecks(playerIds: string[], decklists: ISwuDbFormatDecklist[]): string[] {
    return playerIds.map((playerId, index) => {
        const deck = decklists[index];
        const leaders = [deck.leader?.id, deck.secondleader?.id].filter((id) => !!id).join(' + ');
        return `${playerId}: ${leaders} / ${deck.base?.id}`;
    });
}
