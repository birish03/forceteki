import seedrandom from 'seedrandom';
import { EventName, PhaseName } from '../../core/Constants';
import type { Game } from '../../core/Game';
import type { Player } from '../../core/Player';
import { PromptType } from '../../core/gameSteps/PromptInterfaces';
import { BotBoardView, isActionWindowOpen } from '../BotBoardView';
import type { IBotChoice } from '../BotChoices';
import { BotChoiceKind, listBotChoices } from '../BotChoices';
import { BotPlayer } from '../BotPlayer';
import type { IDeed } from '../Deeds';
import { DeedSource, observeDeeds } from '../Deeds';
import type { IBoardScoreWeights } from './BoardScore';
import { BoardScorer } from './BoardScore';
import { asksToConfirmNoEffect } from './BotEvaluation';
import type { IBotBias } from './BotBias';
import { BotStrategyName } from './BotStrategyName';
import type { IBotDecisionContext, IBotStrategy, IBotThinking, IBotThinkingBudget } from './IBotStrategy';
import type { IScoredChoice } from './RulesOfThumbStrategy';
import { claimsCounter, RulesOfThumbStrategy } from './RulesOfThumbStrategy';

/** How long and how widely the Hard bot thinks about one action */
export interface IHardStrategyOptions {

    /** Most tries (an action played out, with some of its follow-up answers chosen) for one decision */
    maxTries?: number;

    /** Most time to think about one decision, in milliseconds of the thinking's clock */
    maxThinkMs?: number;

    /** The board score's weights that differ from its defaults (for tuning them by self-play) */
    weights?: Partial<IBoardScoreWeights>;

    /**
     * How many of its best tries it plays on further, through everyone else's next action, to see how they answer it
     * (0: none). Those it saw through then decide between them.
     */
    lookAhead?: number;

    /**
     * Whether its Normal reads the cards' profiles (cardSense/CardProfiles.ts) where it answers for Hard: which cards to
     * resource. The board score reads them by its weights (`cardThreat`, `cardKeep`).
     */
    cardProfiles?: boolean;

    /** Whether its Normal reads the cards' profiles for its mulligan: only the cards to play early count as early plays */
    profileMulligan?: boolean;

    /** Whether its Normal reads its deck's plan (cardSense/DeckPlanData.ts), if its deck has one, to resource and for its mulligan */
    deckPlans?: boolean;

    /**
     * Whether, when Normal backs out of an action it tries (a cost it won't pay, such as defeating a friendly unit for
     * Director Krennic), it tries the answers Normal declined there (default; B6, 2026-12-14). False is Hard as it was.
     */
    tryDeclinedAnswers?: boolean;
}

export const DEFAULT_HARD_MAX_TRIES = 40;

/** The table is happy to wait up to about 4 seconds for a bot's action (B4's limit): this keeps a margin */
export const DEFAULT_HARD_MAX_THINK_MS = 3000;

/**
 * Seated fairly round the table, over 1,800 four-player self-play games, Hard looking 3 ahead won 10.9 points more
 * (±3.0) than Hard not looking ahead, for about a quarter more thinking time (TRACK-B-BOTS.md, 2026-12-09)
 */
export const DEFAULT_HARD_LOOK_AHEAD = 3;

/** When it looks ahead, the share of its thinking time for trying actions: the rest is for playing the best on */
const TRYING_SHARE = 0.6;

/** A try's follow-up answers are chosen for the bot's first prompts after the action, up to this many choices in all */
const MAX_PATH_LENGTH = 3;

/** At a follow-up prompt, how many answers other than Normal's to try */
const MAX_ALTERNATIVES = 6;

/** Answers in one simulated action after which it is taken to be going nowhere */
const MAX_ANSWERS_IN_ONE_ACTION = 60;

/** A try has to beat the best one before it by this much to replace it: on a tie, Normal's order decides */
const SCORE_EPSILON = 0.01;

/**
 * What a try does: the action (a key of an action-window choice), then answers to the bot's follow-up prompts, each a
 * choice's key. Beyond them Normal answers.
 */
type Path = string[];

/** How far a try plays on */
enum PlayOutLength {

    /** Until the action is over */
    Action = 'action',

    /**
     * Until everyone else has had an action, or the bot's next action comes first (another player has passed), or the
     * phase or the game is over: every line tried this way is played as far, a pass included
     */
    ThroughReplies = 'throughReplies',
}

interface IPlayOut {

    /** The board score after the action, or null when the action went nowhere or failed */
    score: number | null;

    /**
     * The other answers at the bot's first follow-up prompt that Normal answered with a choice to make: to try next. Also
     * when Normal backed out of the action there (a cost it won't pay, such as defeating a friendly unit): what it would
     * not choose may be the point of the action.
     */
    alternatives: string[];

    /** What the action did to the other players and for them, if someone asks ({@link ITry.deeds}) */
    deeds: IDeed[];
}

/** An action tried, with the answers chosen for its follow-up prompts */
export interface ITry {
    path: Path;

    /** The board score it leads to */
    score: number;

    /** What the action did to the other players and for them, for an {@link ITryJudge}: empty without one */
    deeds: readonly IDeed[];
}

/** What a bot answers to besides the board: for an LLM bot, its deals. It has its say over the moves Hard may take. */
export interface ITryJudge {

    /** Of everything tried, what the bot may take: never nothing, when something was tried */
    admissible(tries: readonly ITry[]): readonly ITry[];

    /** Whether the bot may stop looking once its time is up: false while everything tried goes against it */
    hasEnough(tries: readonly ITry[]): boolean;

    /** Whether an answer that picks this card is worth trying before the others (above 0) or after them (below 0) */
    rankAnswer(cardUuid: string): number;
}

/** A choice's identity, the same across simulations (a choice's prompt uuid changes whenever the action window reopens) */
function choiceKey(choice: IBotChoice): string {
    return `${choice.kind}|${choice.command.command}|${choice.cardUuid ?? ''}|${choice.label}`;
}

/** The card a choice's key names, if any */
function cardOfKey(key: string): string | null {
    return key.split('|')[2] || null;
}

/** The best of some tries: on a tie, the one tried first */
function bestOf(tries: readonly ITry[]): ITry | null {
    let best: ITry | null = null;
    for (const next of tries) {
        if (!best || next.score > best.score + SCORE_EPSILON) {
            best = next;
        }
    }
    return best;
}

function findChoice(choices: IBotChoice[], key: string): IBotChoice | undefined {
    return choices.find((choice) => choiceKey(choice) === key);
}

/**
 * Track B, milestone B4: plays its actions out before choosing. In its action window it tries each action in a
 * simulation of the game (`Game.simulate`), with Normal ({@link RulesOfThumbStrategy}) answering what follows, scores the
 * board each one leads to ({@link BoardScorer}), and takes the best. It also tries other answers to an action's first
 * follow-up prompts (which unit to attack, which arena), best actions first, within its thinking budget. Then, looking
 * ahead ({@link IHardStrategyOptions.lookAhead}), it plays its best few on through everyone else's next action, Normal
 * answering for them, and takes the best of those. Everywhere else it answers as Normal does.
 *
 * It sees no more than a player: the board score reads only what {@link BotBoardView} shows (hand sizes, not hands), and
 * a simulation deals the other players' hands again from what the bot can't see and shuffles every deck with its own
 * seed, so a draw, a random effect or an opponent's reply in it shows nothing real.
 */
export class HardStrategy implements IBotStrategy {
    public readonly name: BotStrategyName = BotStrategyName.Hard;

    private readonly normal: RulesOfThumbStrategy;
    private maxTries: number;
    private maxThinkMs: number;
    private readonly weights: Partial<IBoardScoreWeights>;
    private lookAhead: number;
    private readonly cardProfiles: boolean;
    private readonly tryDeclinedAnswers: boolean;

    /** The answers chosen for the follow-up prompts of the action it is taking */
    protected plan: Path = [];

    /** What it expects the action it is taking to do: null when it didn't try it out */
    protected taking: ITry | null = null;

    public constructor(options: IHardStrategyOptions = {}) {
        this.maxTries = options.maxTries ?? DEFAULT_HARD_MAX_TRIES;
        this.maxThinkMs = options.maxThinkMs ?? DEFAULT_HARD_MAX_THINK_MS;
        this.weights = { ...options.weights };
        this.lookAhead = options.lookAhead ?? DEFAULT_HARD_LOOK_AHEAD;
        this.cardProfiles = options.cardProfiles ?? false;
        this.tryDeclinedAnswers = options.tryDeclinedAnswers ?? true;
        this.normal = new RulesOfThumbStrategy({ cardProfiles: this.cardProfiles, profileMulligan: options.profileMulligan, deckPlans: options.deckPlans });
    }

    public get thinkingBudget(): IBotThinkingBudget {
        return { maxTries: this.maxTries, maxThinkMs: this.maxThinkMs, lookAhead: this.lookAhead };
    }

    public setThinkingBudget(budget: IBotThinkingBudget): void {
        this.maxTries = budget.maxTries;
        this.maxThinkMs = budget.maxThinkMs;
        this.lookAhead = budget.lookAhead;
    }

    public choose(choices: IBotChoice[], context: IBotDecisionContext): IBotChoice {
        if (!this.isActionWindow(context)) {
            return this.answerFollowUp(choices, context);
        }

        const thinking = this.think(choices, context, { now: () => performance.now(), yieldAsync: () => Promise.resolve(true), hurried: () => false });
        let step = thinking.next();
        while (!step.done) {
            step = thinking.next();
        }
        return this.decideAction(choices, context, step.value);
    }

    public async chooseAsync(choices: IBotChoice[], context: IBotDecisionContext, thinkingClock: IBotThinking): Promise<IBotChoice | null> {
        if (!this.isActionWindow(context)) {
            return this.answerFollowUp(choices, context);
        }

        const { game, player } = context;
        const roundNumber = game.roundNumber;
        const actionNumber = game.actionNumber;
        const thinking = this.think(choices, context, thinkingClock);
        let step = thinking.next();
        while (!step.done) {
            const goOn = await thinkingClock.yieldAsync();
            // someone may have done something meanwhile (conceded, left, undone): only go on if the bot is still at the
            // start of the same action. (Its action window is a new one after every try, as after an undo.)
            const stillHere = goOn &&
              !game.isEnded &&
              !game.isDisposed &&
              game.roundNumber === roundNumber &&
              game.actionNumber === actionNumber &&
              game.actionPhaseActivePlayer === player &&
              game.canSimulate();
            if (!stillHere) {
                return null;
            }
            step = thinking.next();
        }
        return this.decideAction(choices, context, step.value);
    }

    /** What leans this decision's scores one way: nothing for Hard itself (an LLM bot leans towards its plan) */
    protected biasFor(_context: IBotDecisionContext): IBotBias | null {
        return null;
    }

    /** Who else has a say over this decision: nobody for Hard itself (an LLM bot answers to its deals) */
    protected judgeFor(_context: IBotDecisionContext): ITryJudge | null {
        return null;
    }

    protected isActionWindow(context: IBotDecisionContext): boolean {
        return context.player.currentPrompt().promptType === PromptType.ActionWindow;
    }

    /** A prompt after the action: the answer it planned, if it is there, else Normal's */
    protected answerFollowUp(choices: IBotChoice[], context: IBotDecisionContext): IBotChoice {
        const planned = this.plan.length > 0 ? findChoice(choices, this.plan[0]) : undefined;
        if (planned) {
            this.plan.shift();
            return planned;
        }
        this.plan = [];
        return this.normal.choose(this.unplannedAnswers(choices, context), context);
    }

    /** Of the answers to a prompt it has no plan for, those Normal may choose from */
    protected unplannedAnswers(choices: IBotChoice[], _context: IBotDecisionContext): IBotChoice[] {
        return choices;
    }

    /** Takes the best action found (Normal's choice when thinking found nothing better, or couldn't run) */
    private decideAction(offered: IBotChoice[], context: IBotDecisionContext, best: ITry | null): IBotChoice {
        // listed again: each simulation reopened the action window, whose buttons now carry its new prompt uuid
        const choices = best ? listBotChoices(context.player, context.random) : offered;
        const view = new BotBoardView(context.game, context.player);
        const ranked = this.normal.rankActions(choices, view);
        const action = best ? ranked.find((entry) => choiceKey(entry.choice) === best.path[0]) : undefined;
        this.taking = action ? best : null;
        if (!action) {
            this.plan = [];
            return this.normal.choose(choices, context);
        }

        this.normal.commitAction(action);
        this.plan = best.path.slice(1);
        return action.choice;
    }

    /**
     * Tries actions until it runs out of tries, time or actions to try, yielding after each try, and returns the best
     * (null if none could be tried). Every action first, in Normal's order; then other answers to the follow-up prompts
     * of the best so far. When it looks ahead, it keeps some of its budget to play its best tries on through everyone
     * else's next action, and takes the best of those it could.
     */
    private *think(choices: IBotChoice[], context: IBotDecisionContext, clock: IBotThinking): Generator<void, ITry | null> {
        const { game, player } = context;
        if (!game.canSimulate()) {
            return null;
        }

        const started = clock.now();
        const view = new BotBoardView(game, player);
        const bias = this.biasFor(context);
        const judge = this.judgeFor(context);
        const scorer = new BoardScorer(view, this.weights, undefined, bias);
        const ranked = this.normal.rankActions(choices, view);
        const actionBonuses = new Map(ranked.map((entry) => [choiceKey(entry.choice), bias?.handCardBonuses.get(entry.choice.cardUuid) ?? 0]));
        // every try of one decision meets the same luck, so that luck doesn't decide between them
        const seed = `hard-${game.roundNumber}-${game.actionNumber}-${player.id}`;

        let order = 0;
        const queue: { path: Path; priority: number; order: number }[] = ranked.map((entry) => ({
            path: [choiceKey(entry.choice)],
            priority: Number.POSITIVE_INFINITY,
            order: order++,
        }));

        const lookingAhead = this.lookAhead > 0;
        const tryingTries = lookingAhead ? Math.max(1, this.maxTries - this.lookAhead) : this.maxTries;
        const tryingMs = lookingAhead ? this.maxThinkMs * TRYING_SHARE : this.maxThinkMs;

        const tried: ITry[] = [];
        let tries = 0;
        const inTime = () => tries < tryingTries && clock.now() - started < tryingMs;
        // on a busy server there may be time for a few tries only: that is no reason to take one its judge is against,
        // unless a player is waiting on the bot
        const judgeWantsMore = () => judge != null && !judge.hasEnough(tried) && tries < this.maxTries;
        while (queue.length > 0 && !clock.hurried() && (inTime() || judgeWantsMore())) {
            queue.sort((a, b) => b.priority - a.priority || a.order - b.order);
            const { path } = queue.shift();

            const outcome = game.simulate(() => this.playOut(game, player, path, ranked, scorer, seed, PlayOutLength.Action, judge), { seed, seenBy: player });
            tries++;
            if (!outcome.restored) {
                // the game could not be put back where it was: stop thinking, and answer as Normal would
                return null;
            }

            const playOut = outcome.error ? null : outcome.value;
            if (playOut?.score != null) {
                const score = playOut.score + actionBonuses.get(path[0]);
                tried.push({ path, score, deeds: playOut.deeds });
                if (path.length < MAX_PATH_LENGTH) {
                    for (const { key, rank } of this.worthTrying(playOut.alternatives, judge)) {
                        queue.push({ path: [...path, key], priority: rank > 0 ? Number.POSITIVE_INFINITY : score, order: order++ });
                    }
                }
            } else if (playOut && this.tryDeclinedAnswers && path.length < MAX_PATH_LENGTH) {
                // Normal backed out of the action: tried with the answers it declined, after the actions not yet tried
                for (const { key } of this.worthTrying(playOut.alternatives, judge)) {
                    queue.push({ path: [...path, key], priority: Number.POSITIVE_INFINITY, order: order++ });
                }
            }
            yield;
        }
        // an action that gains something doesn't cost the bot its counter, as long as there are others to claim after it
        const claims = new Set(ranked.filter(({ choice }) => claimsCounter(choice)).map(({ choice }) => choiceKey(choice)));
        const now = scorer.score(view).total;
        const laterClaim = scorer.laterClaim(tried.filter(({ path }) => path.length === 1 && claims.has(path[0])).map(({ score }) => score), now);
        const worth = (action: ITry, score = action.score) => score + (action.score > now && !claims.has(action.path[0]) ? laterClaim : 0);

        const mayTake = () => judge?.admissible(tried) ?? tried;
        const best = (from: readonly ITry[]) => bestOf(from.map((action) => ({ ...action, score: worth(action) })));
        const allowed = mayTake();
        if (!lookingAhead || allowed.length < 2) {
            return best(allowed);
        }

        // the best tries, best first (a stable sort: on a tie, the one tried first), played on through the replies
        const candidates = [...allowed].sort((a, b) => worth(b) - worth(a)).slice(0, this.lookAhead);
        const seenThrough = new Map<ITry, number>();
        for (const candidate of candidates) {
            const { path } = candidate;
            if (tries >= this.maxTries || clock.now() - started >= this.maxThinkMs || clock.hurried()) {
                break;
            }
            const outcome = game.simulate(() => this.playOut(game, player, path, ranked, scorer, seed, PlayOutLength.ThroughReplies, judge), { seed, seenBy: player });
            tries++;
            if (!outcome.restored) {
                return null;
            }
            const boardScore = outcome.error ? null : outcome.value?.score;
            if (boardScore != null) {
                seenThrough.set(candidate, boardScore + actionBonuses.get(path[0]));
            }
            yield;
        }
        // asked again: what the bot may do can have changed while it thought
        const stillAllowed = mayTake();
        const throughReplies = [...seenThrough]
            .filter(([candidate]) => stillAllowed.includes(candidate))
            .map(([candidate, score]) => ({ ...candidate, score: worth(candidate, score) }));
        return bestOf(throughReplies) ?? best(stillAllowed);
    }

    /** The answers to try next instead of Normal's: those its judge is for first, those it is against last */
    private worthTrying(alternatives: string[], judge: ITryJudge | null): { key: string; rank: number }[] {
        const ranked = alternatives.map((key) => {
            const cardUuid = judge && cardOfKey(key);
            return { key, rank: cardUuid ? judge.rankAnswer(cardUuid) : 0 };
        });
        // a stable sort: without a judge, as they came
        return ranked.sort((a, b) => b.rank - a.rank).slice(0, MAX_ALTERNATIVES);
    }

    /**
     * In a simulation: plays the path's action and its chosen answers, with Normal answering every other prompt (the
     * bot's and everyone else's), until the action is over or, through the replies, until the bot's next action, and
     * scores the board it leads to. With a judge, it also notes what the action does to the others.
     */
    private playOut(
        game: Game,
        me: Player,
        path: Path,
        ranked: IScoredChoice[],
        scorer: BoardScorer,
        seed: string,
        length: PlayOutLength,
        judge: ITryJudge | null
    ): IPlayOut {
        const failed: IPlayOut = { score: null, alternatives: [], deeds: [] };
        const random = seedrandom(seed);
        const view = new BotBoardView(game, me);
        const actionNumber = game.actionNumber;

        // the bot's own Normal carries out the action being tried, as it would in the real game
        const myStrategy = this.normal.fork();
        const action = ranked.find((entry) => choiceKey(entry.choice) === path[0]);
        if (!action) {
            return failed;
        }
        myStrategy.commitAction(action);
        // what it would pick at a prompt if its word didn't hold it back there
        let tempting: IBotChoice | null = null;
        const myAnswers: IBotStrategy = {
            name: myStrategy.name,
            choose: (choices, context) => {
                const open = this.unplannedAnswers(choices, context);
                tempting = open.length < choices.length ? myStrategy.fork().choose(choices, context) : null;
                return myStrategy.choose(open, context);
            },
        };
        const myBot = new BotPlayer(game, me.id, myAnswers, random);
        const others = game.getPlayers()
            .filter((player) => player !== me)
            // the others as Normal plays: reading the profiles too, a unit to avoid defeating is spared, as a person would
            .map((player) => new BotPlayer(game, player.id, new RulesOfThumbStrategy({ cardProfiles: this.cardProfiles }), random));
        const bots = [myBot, ...others];

        // an action that ends the action phase is scored as the phase ends, before the regroup phase draws and readies
        let phaseEndScore: number | null = null;
        const onPhaseEnded = (event: { phase?: PhaseName }) => {
            if (event?.phase === PhaseName.Action && phaseEndScore === null) {
                phaseEndScore = scorer.score(view).total;
            }
        };
        game.on(EventName.OnPhaseEndedCleanup, onPhaseEnded);
        const deeds: IDeed[] = [];
        const stopObserving = judge ? observeDeeds(game, DeedSource.Simulation, (deed) => deeds.push(deed)) : null;
        try {
            const first = findChoice(myBot.getChoices(), path[0]);
            if (!first) {
                return failed;
            }
            myBot.sendCommand(first.command);

            let forced = 1;
            let alternatives: string[] | null = null;
            for (let answers = 0; !this.actionIsOver(game); answers++) {
                if (answers >= MAX_ANSWERS_IN_ONE_ACTION) {
                    return failed;
                }

                const bot = bots.find((seat) => seat.getChoices().some((choice) => !choice.isCancel));
                if (!bot) {
                    // nobody has anything to answer
                    break;
                }

                let choice: IBotChoice | null | undefined;
                if (bot === myBot && forced < path.length) {
                    choice = findChoice(bot.getChoices(), path[forced++]);
                    if (!choice) {
                        return failed;
                    }
                } else {
                    const offered = bot.getChoices();
                    // the game says the action will have no effect: no answer here is worth trying (B6, the user's play
                    // test of 2026-12-15: Anakin's and Padmé's leader actions, used to no effect rather than pass)
                    const noEffect = bot === myBot && asksToConfirmNoEffect(me.currentPrompt().menuTitle ?? '');
                    choice = bot.decide();
                    if (bot === myBot && alternatives === null && choice) {
                        alternatives = noEffect ? [] : this.alternativesTo(choice, offered, tempting);
                    }
                }
                if (!choice) {
                    break;
                }
                bot.sendCommand(choice.command);
            }

            if (this.backedOut(game, actionNumber, me)) {
                return { ...failed, alternatives: alternatives ?? [] };
            }
            if (length === PlayOutLength.ThroughReplies && !this.playRepliesOut(game, me, bots, actionNumber)) {
                return failed;
            }
            const final = scorer.score(view);
            const score = final.outcome === 0 && phaseEndScore !== null ? phaseEndScore : final.total;
            return { score, alternatives: alternatives ?? [], deeds };
        } finally {
            stopObserving?.();
            game.removeListener(EventName.OnPhaseEndedCleanup, onPhaseEnded);
        }
    }

    /**
     * After the bot's action (number `myActionNumber`): everyone answers as Normal would until each other player has had
     * an action, or the bot's next action comes first, or the phase or the game is over. A bot that has passed for the
     * phase is not played on to its end, which would see further than an action it compares with. False if that went
     * nowhere.
     */
    private playRepliesOut(game: Game, me: Player, bots: BotPlayer[], myActionNumber: number): boolean {
        const maxAnswers = MAX_ANSWERS_IN_ONE_ACTION * bots.length;
        // each action window has the next number: the bot's, then one an action of everyone else's
        const repliesOver = () => this.actionIsOver(game) && game.actionNumber >= myActionNumber + bots.length;
        for (let answers = 0; !this.isMyActionAgain(game, me) && !repliesOver(); answers++) {
            if (answers >= maxAnswers) {
                return false;
            }
            const bot = bots.find((seat) => seat.getChoices().some((choice) => !choice.isCancel));
            const choice = bot?.decide();
            if (!choice) {
                // nobody has anything to answer
                return true;
            }
            bot.sendCommand(choice.command);
        }
        return true;
    }

    /** The bot's next action has come, or the phase or the game is over */
    private isMyActionAgain(game: Game, me: Player): boolean {
        return this.actionIsOver(game) && (game.currentPhase !== PhaseName.Action || game.winnerNames.length > 0 || game.actionPhaseActivePlayer === me);
    }

    /** The answers worth trying instead of `taken` at a prompt with a choice to make, `first` before the rest: none if it had no other */
    private alternativesTo(taken: IBotChoice, offered: IBotChoice[], first: IBotChoice | null): string[] | null {
        const others = offered.filter((choice) => choice !== taken && !choice.isCancel && choice.kind !== BotChoiceKind.Distribution);
        const takenKey = choiceKey(taken);
        const keys = others.map(choiceKey).filter((key) => key !== takenKey);
        const firstKey = first && choiceKey(first);
        if (firstKey && keys.includes(firstKey)) {
            keys.unshift(...keys.splice(keys.indexOf(firstKey), 1));
        }
        // a prompt with nothing else to choose isn't where to branch: the next one may be
        return keys.length > 0 ? keys : null;
    }

    /** The action is over: the game or the phase ended, or an action window is open again */
    private actionIsOver(game: Game): boolean {
        if (game.winnerNames.length > 0 || game.currentPhase !== PhaseName.Action) {
            return true;
        }
        return isActionWindowOpen(game);
    }

    /** The bot is back at the same action window: it backed out of the action, which did nothing */
    private backedOut(game: Game, actionNumber: number, me: Player): boolean {
        return game.winnerNames.length === 0 &&
          game.currentPhase === PhaseName.Action &&
          game.actionNumber === actionNumber &&
          game.actionPhaseActivePlayer === me;
    }
}
