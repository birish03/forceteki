
import type { IScheduler } from '../../../utils/IScheduler';
import { LlmRequestPriority } from '../../../utils/llm/LlmClient';
import { SlidingWindowRateLimiter } from '../../../utils/SlidingWindowRateLimiter';
import { PhaseName } from '../../core/Constants';
import type { Game } from '../../core/Game';
import type { Player } from '../../core/Player';
import type { BotBoardView } from '../BotBoardView';
import type { RandomSource } from '../BotChoices';
import { chatLines, readableChatText } from '../GameLogText';
import type { ISpeaker } from './ChatLines';
import {
    callNames,
    cleanChatLine,
    handleOfAddressee,
    isPlainYes,
    lastRoundNamedIn,
    offersDeal,
    openingOf,
    playersNamedIn,
    promisesSomething,
    saysYesOutright,
    unseenCardIn
} from './ChatLines';
import type { DealLedger, IClosedDeal } from './DealLedger';
import { DealOutcome } from './DealLedger';
import type { IDealNames, IDealTerm } from './Deals';
import { DealExpiry, DealTermKind, describeTerm, isSameTerm } from './Deals';
import type { DeedLog, IDeed } from '../Deeds';
import { DeedKind, GiftKind, recordUnit } from '../Deeds';
import type { GiftsInReach } from './Gifts';
import { describeGifts, giftsAskedForIn, giftsInReach, giftsNamedIn, giftsOfferedIn, giftsPromisedIn } from './Gifts';
import { describeTreatment, harmOf, soleLeader, summarizeDeeds } from './Grudges';
import type { IBotPersona } from './Personas';
import { BetrayalRule } from './Personas';
import type { INegotiationAnswer, IPlanAnswer, ISpeaking, ITableNotes, ITermAnswer } from './Prompts';
import {
    buildNegotiationAnswerSchema,
    messageTask,
    NegotiationDecision,
    NO_GIFT,
    PromptKind,
    readAnswerHandles,
    remarkAnswerSchema,
    remarkTask,
    secondMessageTask,
    usualDecisions,
    WHOLE_TABLE,
} from './Prompts';
import type { IReply, TableConversation } from './TableConversation';
import type { ITableDescription } from './TableDescriber';
import { DEFAULT_CHAT_LINES } from './TableDescriber';
import { describeExposed, describeThreats, findThreats, killersOf, unitsNamedIn } from './Threats';

/** The gifts that can go to a unit rather than to its player */
const giftsToUnits: readonly GiftKind[] = [GiftKind.Shield, GiftKind.Experience, GiftKind.Heal];

/** A chat line a person at the table has said, as it reaches a bot */
export interface IHeardLine {

    /** Who said it, by player id */
    from: string;
    text: string;

    /** Whom it is said to, by player id, as far as its words tell: null when they don't */
    to: string | null;

    /** It names nobody, and comes soon after the bot has said something to whoever says it */
    mayBeReply?: boolean;
}

export interface ITableTalkHandlers {

    /** Sends a line to the table's chat as the bot: `to` is the player it talks to, by id, or null for the whole table */
    say(text: string, to: string | null): void;

    /** The bot starts or stops writing an answer */
    onTypingChanged?(isTyping: boolean): void;

    /** Called when a deal is made, or has come to an end */
    onDealsChanged?(): void;
    onError(error: Error): void;
}

/** Whose talk it is, and what it goes by */
export interface ITableTalkContext {
    game: Game;
    playerId: string;
    persona: IBotPersona;
    conversation: TableConversation;
    scheduler: IScheduler;
    ledger: DealLedger;
    deeds: DeedLog;

    /** The players the bot talks to and makes deals with, by id: the people at the table */
    people: readonly string[];
    random: RandomSource;
}

/** What limits a bot's talk, counted over {@link TableTalk.WindowMs} */
const limits = {

    /** Lines of one person it answers */
    toOnePerson: 6,

    /** Lines said to nobody in particular, or to others about it, that it considers */
    overheard: 3,

    /** Lines it says in all */
    said: 8,

    /** Lines it says of its own accord */
    unasked: 2,
};

/** Lines that wait for it while it answers another: beyond this the oldest go unanswered */
const MAX_WAITING_LINES = 3;

/** An answer to a chat line takes about 200 tokens, and a remark 60: one this long has gone astray */
const MAX_NEGOTIATION_TOKENS = 600;
const MAX_REMARK_TOKENS = 200;

/** How many of its last lines it is asked not to sound like */
const MAX_RECENT_LINES = 4;

/** Livelier than its plans */
const TALK_TEMPERATURE = 0.7;

/** Points lost to one player in one go that are worth a word: two middling units, or one big one */
const HARM_WORTH_A_WORD = 14;

/** The closed deals a bot is reminded of */
const MAX_OLD_DEALS = 4;

/** "Hit the leader for me": whoever leads, where a model thinks of a leader card, its own included */
const whoeverLeads = /\bthe leader\b(?! (?:card|unit|side|ability|action))|\bwho(?:ever)?(?:['’]s| is)? (?:leads|leading|winning|ahead)\b/i;

/** Who a line means by "the leader", for the model: nothing when it doesn't speak of them */
function describeLeading(view: BotBoardView, { handles: { players } }: ITableDescription, text: string): string[] {
    if (!whoeverLeads.test(text)) {
        return [];
    }
    const most = Math.max(...view.activePlayers.map((player) => view.baseHp(player)));
    const leading = [...players].filter(([, player]) => view.activePlayers.includes(player) && view.baseHp(player) === most)
        .map(([handle, player]) => (player === view.me ? 'you' : `${handle} ${player.name}`));
    return [`"The leader" is the player who leads the game, not a leader card: now ${leading.join(' and ')}, with ${most} base HP.`];
}

/**
 * Terms with the gifts in them written as gifts. To choose someone for a gift is to give it to them. And a model may tuck what
 * it wants into another promise of theirs ("P2 noAttack P1, gift: credit"): that is two promises. Not in one of the bot's own
 * (`me`), where it is what the bot is paid for it.
 */
function giftsAsGifts(terms: readonly ITermAnswer[], { players }: ITableDescription['handles'], me: Player): ITermAnswer[] {
    const written = terms.map((term) => (term.kind === DealTermKind.ChoosePlayer && term.gift !== NO_GIFT ? { ...term, kind: DealTermKind.Give } : term));
    const tucked = written.filter(({ by, kind, gift, subject }) => (
        kind !== DealTermKind.Give && gift !== NO_GIFT && players.get(by) !== me && players.get(subject) === me &&
        !written.some((term) => term.kind === DealTermKind.Give && term.gift === gift)
    ));
    return [...written, ...tucked.map((term) => ({ ...term, kind: DealTermKind.Give }))];
}

/** Something for the bot to do in the chat: answer a line, or speak up about what happened */
type ITalkTask = { line: IHeardLine } | { event: string };

function isLineTask(task: ITalkTask): task is { line: IHeardLine } {
    return 'line' in task;
}

/**
 * Track L, L4: one LLM bot's part in the table chat. It answers what people say to it, strikes deals with them, offers some
 * of its own, and speaks up about what they do to it. The model finds the words and weighs the deals. What a deal holds
 * anyone to is the {@link DealLedger}'s business, and the bot says at the end of its line what it has written down, so
 * that everyone can see what was understood.
 */
export class TableTalk {
    /** The time its limits are counted over */
    public static readonly WindowMs = 60_000;

    private readonly context: ITableTalkContext;
    private readonly handlers: ITableTalkHandlers;
    private readonly people: ReadonlySet<string>;
    private readonly limiter: SlidingWindowRateLimiter;

    private readonly tasks: ITalkTask[] = [];

    /** Stops the question the model is answering */
    private readonly abort = new AbortController();
    private isBusy = false;
    private recentlySaid: string[] = [];

    /** The deeds it has taken note of so far */
    private deedsSeen = 0;

    /** The people it has asked something or made an offer, whose answer may come without its name */
    private readonly awaited = new Set<string>();

    /** The last round it spoke up about a deed */
    private remarkedRound = -1;

    /** Whether it is in the mood to offer a deal this round */
    private mood = { roundNumber: -1, isOpen: false };

    /** The last round it offered each person a deal */
    private readonly lastOffered = new Map<string, number>();

    public constructor(context: ITableTalkContext, handlers: ITableTalkHandlers) {
        this.context = context;
        this.handlers = handlers;
        this.people = new Set(context.people);
        this.limiter = new SlidingWindowRateLimiter(TableTalk.WindowMs, context.scheduler);
    }

    /** What the bot may be called in the chat */
    public get speaker(): ISpeaker {
        return { playerId: this.context.playerId, names: callNames(this.player, this.persona.nicknames) };
    }

    /**
     * A person has said something the bot may answer: it answers in its own time, one line after another. It lets some of
     * what isn't said to it go by, as its temper has it, unless it is a question
     */
    public hear(line: IHeardLine): void {
        if (!this.canTalk || !this.people.has(line.from)) {
            return;
        }
        const isAnswer = line.mayBeReply && this.awaited.has(line.from);
        const to = isAnswer ? this.context.playerId : line.to;
        const isToMe = to === this.context.playerId;
        if (!isToMe && !line.text.includes('?') && this.context.random() >= this.persona.temper) {
            return;
        }
        const [key, limit] = isToMe ? [`from ${line.from}`, limits.toOnePerson] : ['overheard', limits.overheard];
        if (this.limiter.msUntilAllowed(key, limit) === 0) {
            this.limiter.record(key);
            if (isToMe) {
                this.awaited.delete(line.from);
            }
            this.enqueue({ line: { ...line, to, text: readableChatText(line.text) } });
        }
    }

    /** Called between moves, whenever the game has moved on: keeps its deals up to date, and speaks up about what was done */
    public onStateChanged(): void {
        if (this.abort.signal.aborted || this.game.isSimulating) {
            return;
        }
        this.ledger.noteChances();
        this.dropDealsWithLeader();

        const news = this.ledger.takeNews();
        const brokenBy = new Set<string>();
        for (const closed of news) {
            if (closed.outcome === DealOutcome.BrokenByMe) {
                this.ownUpTo(closed);
            } else if (closed.outcome === DealOutcome.BrokenByThem) {
                brokenBy.add(closed.deal.withPlayer);
                this.remark(this.describeBreach(closed));
            }
        }
        if (news.length > 0) {
            this.handlers.onDealsChanged?.();
        }
        this.noticeDeeds(brokenBy);
    }

    /** Whom the bot would offer a deal now: nobody, most of the time (it offers at most one a round, when it is in the mood) */
    public whomToOffer(): Player[] {
        const { roundNumber, currentPhase } = this.game;
        if (!this.canTalk || currentPhase !== PhaseName.Action) {
            return [];
        }
        if (this.mood.roundNumber !== roundNumber) {
            this.mood = { roundNumber, isOpen: this.context.random() < this.persona.dealAppetite };
        }
        return this.mood.isOpen ? this.player.opponents.filter((opponent) => this.mayOffer(opponent)) : [];
    }

    /** Says the proposal of a plan just made, and writes down the deal it offers: `table` is the one the plan was made for */
    public propose(proposal: NonNullable<IPlanAnswer['proposal']>, table: ITableDescription): void {
        const to = proposal.to === WHOLE_TABLE ? null : table.handles.players.get(proposal.to);
        if (!this.whomToOffer().some((player) => to === null || player === to) || !this.maySpeakUnasked) {
            return;
        }
        const written = giftsAsGifts(proposal.terms, table.handles, this.player);
        const terms = to ? this.readTerms(written, table, to, [proposal.say]) : [];
        const line = cleanChatLine(proposal.say, table, this.persona.droidName);
        if (to && this.giftMissingIn(proposal.say, written, table, to)) {
            return;
        }
        if (this.impossibleIn(written, table, to) || giftsNamedIn(proposal.say).some((gift) => !this.giftsToSpeakOf.includes(gift))) {
            return;
        }
        if (to && terms.length === 0 && (promisesSomething(proposal.say) || offersDeal(proposal.say))) {
            // a deal in words alone, which nobody could hold it to
            return;
        }
        if (terms.length > 0 && terms.every((term) => term.by === this.context.playerId)) {
            // it offers nothing for nothing
            return;
        }
        if (!to && proposal.terms.length > 0) {
            // a deal is with one person: a promise to the whole table would bind it to nothing
            return;
        }
        if (!line || this.ledger.contradictedBy(terms.filter((term) => term.by === this.context.playerId))) {
            return;
        }

        // everyone reads the chat: the one it is to must be able to tell
        const isNamed = !to || playersNamedIn(line, [{ playerId: to.id, names: callNames(to) }]).length > 0;
        if (!this.say(`${isNamed ? line : `${to.name}: ${line}`}${this.summary('Offer', terms)}`, to?.id ?? null)) {
            return;
        }
        this.limiter.record('unasked');
        this.mood.isOpen = false;
        if (to) {
            this.lastOffered.set(to.id, this.game.roundNumber);
            this.awaited.add(to.id);
        }
        if (terms.length > 0) {
            this.ledger.offer(to.id, terms);
            this.handlers.onDealsChanged?.();
        }
    }

    /** What the engine has to say to the model about the table: its threats, the gifts there are cards for, grudges and deals */
    public notes(view: BotBoardView, table: ITableDescription): ITableNotes {
        const names = this.namesAt(table);
        return {
            threats: describeThreats(view, table),
            exposed: describeExposed(view, table, findThreats(view)),
            gifts: describeGifts(this.player, this.peopleInGame, table),
            treatment: describeTreatment(this.player, this.context.deeds.deeds, (player) => names.player(player.id)),
            deals: this.describeDeals(names),
        };
    }

    /** The gifts someone has a card for: the bot, or one of the people it makes deals with */
    public get giftsToSpeakOf(): GiftKind[] {
        const within = [this.ownGifts, ...this.peopleInGame.map((person) => giftsInReach(person))];
        return Object.values(GiftKind).filter((gift) => within.some((gifts) => gifts.has(gift)));
    }

    /** The deals that stand and the offers made, in words: for whoever watches the bot */
    public get dealsInWords(): string[] {
        return [
            ...this.ledger.active.map(({ deal }) => this.summary('Deal', deal.terms).trim()),
            ...this.ledger.offers.map((offer) => this.summary('Offer', offer.terms).trim()),
        ];
    }

    public dispose(): void {
        this.tasks.length = 0;
        this.abort.abort();
    }

    private get game(): Game {
        return this.context.game;
    }

    private get persona(): IBotPersona {
        return this.context.persona;
    }

    private get ledger(): DealLedger {
        return this.context.ledger;
    }

    private get player(): Player {
        return this.game.getPlayerById(this.context.playerId);
    }

    private get peopleInGame(): Player[] {
        return this.player.opponents.filter((opponent) => this.people.has(opponent.id) && !opponent.isEliminated);
    }

    private get ownGifts(): GiftsInReach {
        return giftsInReach(this.player, { withHand: true });
    }

    private get canTalk(): boolean {
        return !this.abort.signal.aborted && !this.game.isEnded && !this.player.isEliminated && this.people.size > 0;
    }

    private get maySpeakUnasked(): boolean {
        return this.limiter.msUntilAllowed('unasked', limits.unasked) === 0;
    }

    private mayOffer(opponent: Player): boolean {
        const lastOffered = this.lastOffered.get(opponent.id);
        return this.people.has(opponent.id) &&
          !opponent.isEliminated &&
          this.noDealsWith(opponent) === null &&
          (lastOffered === undefined || lastOffered < this.game.roundNumber - 1) &&
          this.ledger.offerTo(opponent.id) === null &&
          !this.ledger.active.some(({ deal }) => deal.withPlayer === opponent.id);
    }

    /** Why the bot makes no deal with a player, for the model: null when it may */
    private noDealsWith(other: Player): string | null {
        const broken = this.ledger.brokenBy(other.id).length;
        if (broken > this.persona.grudge.brokenDealsBorne) {
            return `${other.name} has broken ${broken === 1 ? 'a deal' : `${broken} deals`} with you, so you make no more deals with them. Tell them why if they ask for one.`;
        }
        if (this.persona.betrayal === BetrayalRule.LeaderOnly && soleLeader(this.game) === other) {
            return `${other.name} leads, and you make no deals with whoever leads. Tell them so if they ask for one.`;
        }
        return null;
    }

    // ---------------------------------------------------------------- one thing after another

    private enqueue(task: ITalkTask): void {
        const waiting = this.tasks.filter(isLineTask);
        if (isLineTask(task) && waiting.length >= MAX_WAITING_LINES) {
            this.tasks.splice(this.tasks.indexOf(waiting[0]), 1);
        }
        // someone who waits for an answer comes before anything the bot has to say itself
        const firstRemark = this.tasks.findIndex((other) => !isLineTask(other));
        this.tasks.splice(isLineTask(task) && firstRemark >= 0 ? firstRemark : this.tasks.length, 0, task);
        if (!this.isBusy) {
            this.workAsync().catch((error) => this.handlers.onError(error));
        }
    }

    private async workAsync(): Promise<void> {
        this.isBusy = true;
        this.handlers.onTypingChanged?.(true);
        try {
            while (this.tasks.length > 0 && this.canTalk) {
                const task = this.tasks.shift();
                await (isLineTask(task) ? this.answerAsync(task.line) : this.remarkAsync(task.event));
            }
        } finally {
            this.isBusy = false;
            this.handlers.onTypingChanged?.(false);
        }
    }

    // ---------------------------------------------------------------- answering

    private async answerAsync(line: IHeardLine): Promise<void> {
        const speaker = this.game.getPlayerById(line.from);
        const first = await this.askAboutAsync(line, speaker);
        if (first?.result.ok !== true || !this.canTalk) {
            return;
        }
        const objection = this.objectionTo(this.settled(first.result.value, line, speaker, first.table), line, speaker, first.table);
        const second = objection ? await this.askAboutAsync(line, speaker, { objection, conversation: first.conversation }) : null;
        if (this.canTalk) {
            // without a better answer, what can stand of its first
            const { result, table } = second?.result.ok === true ? second : first;
            if (result.ok === true) {
                this.act(this.settled(result.value, line, speaker, table), line, speaker, table);
            }
        }
    }

    /** Asks the model how to answer a line: with `rejected`, for another answer than the one it has given */
    private askAboutAsync(line: IHeardLine, speaker: Player, rejected?: { objection: string; conversation: number }): Promise<IReply<INegotiationAnswer> | null> {
        return this.context.conversation.askAsync({
            compose: ({ view, table, conversation }) => {
                const handles = readAnswerHandles(this.player, table);
                const from = handleOfAddressee(speaker.id, table);
                const noDeals = this.noDealsWith(speaker);
                const mayCallOff = this.ledger.active.some(({ deal }) => deal.withPlayer === speaker.id);

                let decisions = usualDecisions;
                if (line.to !== null && line.to !== this.context.playerId) {
                    // said to someone else, about the bot: it may put a word in, but there is nothing in it for it to agree to
                    decisions = [NegotiationDecision.Talk, NegotiationDecision.Ignore];
                } else if (noDeals) {
                    decisions = decisions.filter((decision) => decision !== NegotiationDecision.Accept && decision !== NegotiationDecision.Counter);
                }

                const told = findThreats(view);
                return {
                    kind: PromptKind.Negotiation,
                    maxTokens: MAX_NEGOTIATION_TOKENS,
                    task: rejected?.conversation === conversation
                        ? secondMessageTask(speaker.name, rejected.objection)
                        : messageTask(table, { from, senderName: speaker.name, text: line.text }, this.speaking, {
                            about: [
                                ...describeThreats(view, table, unitsNamedIn(line.text, table).filter((unit) => !told.includes(unit))),
                                ...describeLeading(view, table, line.text),
                            ],
                            noDeals,
                            mayCallOff,
                            warning: rejected?.objection,
                        }),
                    schema: buildNegotiationAnswerSchema(handles, {
                        // someone out of the game still talks, but promises nothing
                        from: handles.players.includes(from) ? from : handles.self,
                        decisions: mayCallOff ? [...decisions, NegotiationDecision.CallOff] : decisions,
                    }),
                };
            },
            priority: LlmRequestPriority.ChatReply,
            temperature: TALK_TEMPERATURE,
            signal: this.abort.signal,
        });
    }

    /**
     * An answer with what a model mixes up put right. One that only talks, or asks, but writes down what both would do is an
     * offer ("I require a truce. In exchange, I shield you. Clear?"): so the other sees the terms, and their "yes" is a yes to
     * them. A plain yes to the bot's offer makes it a deal, as it was written, whatever the model makes of it.
     */
    private settled(answer: INegotiationAnswer, line: IHeardLine, speaker: Player, { handles }: ITableDescription): INegotiationAnswer {
        const takesItBack = answer.decision === NegotiationDecision.Refuse || answer.decision === NegotiationDecision.CallOff;
        if (!takesItBack && this.ledger.offerTo(speaker.id) && isPlainYes(line.text, callNames(this.player, this.persona.nicknames))) {
            return { ...answer, terms: [], decision: NegotiationDecision.Accept };
        }
        const terms = giftsAsGifts(answer.terms, handles, this.player);
        const isTalk = answer.decision === NegotiationDecision.Talk || answer.decision === NegotiationDecision.Clarify;
        const isBothWays = [speaker, this.player].every((side) => terms.some(({ by }) => handles.players.get(by) === side));
        const isOffer = isTalk && isBothWays && !this.noDealsWith(speaker);
        return { ...answer, terms, decision: isOffer ? NegotiationDecision.Counter : answer.decision };
    }

    /** How the bot sounds, for a question that may have it say something */
    public get speaking(): ISpeaking {
        return { voice: this.persona.voice, openings: this.recentlySaid.map(openingOf) };
    }

    /** What is false in an answer, for the model to put right: null when there is nothing the engine can tell is */
    private objectionTo({ decision, reply, terms }: INegotiationAnswer, line: IHeardLine, speaker: Player, table: ITableDescription): string | null {
        const card = unseenCardIn(reply, table);
        if (card) {
            return `${card} is a card of your own deck that nobody has seen, not one of theirs. Say nothing of it.`;
        }
        if (decision === NegotiationDecision.Counter && saysYesOutright(reply)) {
            return 'you say yes in it, but your decision is to counter. Accept, or say what you want instead.';
        }
        const isYesToOffer = decision === NegotiationDecision.Accept && this.ledger.offerTo(speaker.id) !== null;
        if (isYesToOffer && terms.length === 0) {
            return null;
        }
        const isDeal = decision === NegotiationDecision.Accept || decision === NegotiationDecision.Counter;
        if (isDeal && terms.length > 0 && terms.every(({ by }) => table.handles.players.get(by) === speaker) && promisesSomething(reply)) {
            return 'you promise something in it that is not among the terms. Write down your own part of the deal too.';
        }
        const isOwed = (gift: GiftKind) => this.ledger.myPromises.some(({ term, withPlayer }) => withPlayer === speaker.id && term.gift === gift);
        if (decision === NegotiationDecision.Talk && giftsPromisedIn(reply).some((gift) => this.ownGifts.has(gift) && !isOwed(gift))) {
            return 'you promise something in it, but make no deal of it, so you would not do it. Accept their offer or make them one of your own (counter), with its terms, or promise nothing.';
        }
        if (isDeal && terms.length > 0 && terms.every(({ by }) => table.handles.players.get(by) === this.player)) {
            const offered = giftsOfferedIn(line.text)[0];
            if (offered) {
                return `they offer you "${offered}" for it, and that is not among the terms. Write down their part of the deal too.`;
            }
            if (decision === NegotiationDecision.Counter && offersDeal(reply)) {
                return 'you want something for it in it, and that is not among the terms. Write down their part of the deal too.';
            }
        }
        if (decision === NegotiationDecision.Talk && saysYesOutright(reply) && !this.noDealsWith(speaker) && !this.ledger.active.some(({ deal }) => deal.withPlayer === speaker.id)) {
            return 'you say yes in it, but make no deal, so it would hold nobody to anything. If they offer you something, accept it and write down its terms. Else don\'t say that you agree.';
        }
        const bargained = isDeal || this.noDealsWith(speaker) ? null : this.bargainedInVain(reply, speaker, line);
        if (bargained) {
            return bargained;
        }
        const misnamed = isDeal ? this.giftMissingIn(reply, terms, table, speaker) : null;
        if (misnamed) {
            return misnamed;
        }
        if (isDeal && terms.length > 0 && !isYesToOffer && this.readTerms(terms, table, speaker, [line.text]).length === 0) {
            return 'its terms hold nobody to anything. An attack is on someone other than you two, what someone leaves alone is the other side\'s, and a gift says what is given. Write them down again, or only talk if there is no deal in it.';
        }
        return this.impossibleIn(this.termsToCheck(decision, terms, table, speaker), table, speaker, line);
    }

    /** A deal the bot puts to someone in a reply that writes none down, in a sentence for the model */
    private bargainedInVain(reply: string, other: Player, line: IHeardLine): string | null {
        const asked = giftsAskedForIn(reply).filter((gift) => !this.ledger.active.some(({ deal }) => (
            deal.withPlayer === other.id && deal.terms.some((term) => term.by === other.id && term.gift === gift)
        )));
        const impossible = asked.find((gift) => !giftsInReach(other).has(gift) && !this.giftsOfferedBy(other, line).includes(gift));
        if (impossible) {
            return `you ask for "${impossible}" in it, and ${other.name} has no card on the table that can give it. Ask only for what they can do.`;
        }
        return asked.length > 0 || offersDeal(reply)
            ? 'you put a deal to them in it, but write none down, so their yes would mean nothing. Make it an offer (counter), with what each of you does among the terms, or offer nothing.'
            : null;
    }

    /** A gift the bot asks for in its reply, or promises, that the deal's terms have no word of, in a sentence for the model */
    private giftMissingIn(reply: string, terms: readonly ITermAnswer[], { handles: { players } }: ITableDescription, other: Player): string | null {
        const gives = (giver: Player, gift: GiftKind) => terms.some((term) => term.kind === DealTermKind.Give && term.gift === gift && players.get(term.by) === giver);
        const asked = giftsAskedForIn(reply).find((gift) => !gives(other, gift));
        if (asked) {
            return gives(this.player, asked)
                ? `you ask ${other.name} for "${asked}" in it, but the terms have you give it to them. Say what you give and what you want for it, and write down the same.`
                : `you ask ${other.name} for "${asked}" in it, but that is not among the terms. Write it down, or don't ask for it.`;
        }
        const promised = giftsPromisedIn(reply).find((gift) => this.ownGifts.has(gift) && !gives(this.player, gift) && !gives(other, gift));
        return promised ? `you promise "${promised}" in it, but that is not among the terms. Write down all that you promise, and only that.` : null;
    }

    /** The terms of an answer the bot answers for: in a deal it accepts, what the other gives is theirs to know */
    private termsToCheck(decision: NegotiationDecision, terms: readonly ITermAnswer[], table: ITableDescription, speaker: Player): readonly ITermAnswer[] {
        switch (decision) {
            case NegotiationDecision.Accept:
                return terms.filter(({ by }) => table.handles.players.get(by) !== speaker);
            case NegotiationDecision.Counter:
                return terms;
            default:
                return [];
        }
    }

    /**
     * What in some terms can't be done with what is on the table, in a sentence for the model: a gift its giver has no card
     * for, or a kill by someone with no unit to make it. Null when all of it can. In an answer to `line`, what `other` has
     * spoken of themselves is theirs to know.
     */
    private impossibleIn(terms: readonly ITermAnswer[], { handles: { players, cards } }: ITableDescription, other: Player | null, line?: IHeardLine): string | null {
        const offered = line ? this.giftsOfferedBy(other, line) : [];
        for (const { by, kind, gift, subject } of terms) {
            const isOther = players.get(by) === other;
            if (kind === DealTermKind.Give && gift !== NO_GIFT) {
                const isInReach = isOther ? giftsInReach(other).has(gift) || offered.includes(gift) : this.ownGifts.has(gift);
                if (!isInReach) {
                    return isOther
                        ? `${other.name} has no card on the table that can give "${gift}".`
                        : `you have no card on the table or in your hand that can give "${gift}".`;
                }
            }
            const target = cards.get(subject);
            if (kind === DealTermKind.Defeat && isOther && target?.isUnit() && !line?.text.includes(target.title) && !killersOf(target).some(({ player }) => player === other)) {
                return `${other.name} has no unit that can defeat ${target.title} in one attack.`;
            }
        }
        return null;
    }

    /** What someone has offered to give in their last lines: it may well be in their hand */
    private giftsOfferedBy(speaker: Player, line: IHeardLine): GiftKind[] {
        const lines = chatLines(this.game).slice(-DEFAULT_CHAT_LINES)
            .filter((said) => said.startsWith(`${speaker.name}: `))
            .map((said) => said.slice(speaker.name.length + 2));
        return [line.text, ...lines].flatMap(giftsOfferedIn);
    }

    /** Does what the model decided about a line, as far as the bot may */
    private act(answer: INegotiationAnswer, line: IHeardLine, speaker: Player, table: ITableDescription): void {
        const me = handleOfAddressee(this.context.playerId, table);
        const to = line.to === null ? answer.to : handleOfAddressee(line.to, table);
        if (answer.decision === NegotiationDecision.Ignore || (line.to === null && to !== me && to !== WHOLE_TABLE)) {
            return;
        }

        const reply = cleanChatLine(answer.reply, table, this.persona.droidName) ?? '';
        const decision = to === me ? answer.decision : NegotiationDecision.Talk;
        if (decision === NegotiationDecision.CallOff) {
            if (this.ledger.callOff(speaker.id).length > 0) {
                this.handlers.onDealsChanged?.();
            }
            this.say(`${reply} [Our deal is off]`.trim(), speaker.id);
            return;
        }
        if (decision === NegotiationDecision.Clarify || decision === NegotiationDecision.Counter || reply.includes('?')) {
            this.awaited.add(speaker.id);
        }
        if (decision !== NegotiationDecision.Accept && decision !== NegotiationDecision.Counter) {
            this.say(reply, speaker.id);
            return;
        }

        if (this.impossibleIn(this.termsToCheck(decision, answer.terms, table, speaker), table, speaker, line)) {
            this.say(this.persona.lines.unable, speaker.id);
            return;
        }
        const isAccepted = decision === NegotiationDecision.Accept;
        const said = this.readTerms(answer.terms, table, speaker, isAccepted ? [line.text, answer.reply] : [answer.reply]);
        // "yes" to the bot's own offer: the terms are the offer's
        const terms = said.length > 0 || !isAccepted ? said : this.ledger.offerTo(speaker.id)?.terms ?? [];
        if (this.refusesAsBound(terms, speaker)) {
            return;
        }
        if (terms.length > 0) {
            if (isAccepted) {
                this.ledger.agree(speaker.id, terms);
            } else {
                this.ledger.offer(speaker.id, terms);
            }
            this.handlers.onDealsChanged?.();
        }
        // what was agreed in words alone holds nobody, and the other should know
        const isEmpty = isAccepted && terms.length === 0 && answer.terms.length > 0;
        this.say(`${reply}${isEmpty ? ' [No deal noted]' : this.summary(isAccepted ? 'Deal' : 'Offer', terms)}`.trim(), speaker.id);
    }

    /**
     * Turns a deal down, and says why, when the bot has promised someone else the opposite. What it promised the same player
     * before gives way to what the two agree now.
     */
    private refusesAsBound(terms: readonly IDealTerm[], speaker: Player): boolean {
        const mine = terms.filter((term) => term.by === this.context.playerId);
        if (this.ledger.contradictedBy(mine)?.withPlayer === speaker.id) {
            this.ledger.callOff(speaker.id);
        }
        const bound = this.ledger.contradictedBy(mine);
        if (bound) {
            this.say(this.naming(this.persona.lines.bound, bound.withPlayer), speaker.id);
        }
        return bound !== null;
    }

    /**
     * The terms of an answer that mean something: a promise by the bot or the one it talks to, about someone else's side (or a
     * gift to it), with handles read against the table the model was shown. A deal lasts as long as its words say, when one of
     * `lines` (the first that does) names the round, whatever the model made of it. A gift that can't come this round any more,
     * from a leader who is exhausted, is for the next.
     */
    private readTerms(answers: readonly ITermAnswer[], table: ITableDescription, other: Player, lines: readonly string[]): IDealTerm[] {
        const { players, cards } = table.handles;
        const named = lines.map(lastRoundNamedIn).find((round) => round !== null && round >= table.round);
        const [soonest, latest] = [DealExpiry.EndOfRound, DealExpiry.NextRound].map((expiry) => this.ledger.lastRoundOf(expiry));
        const terms: IDealTerm[] = [];
        for (const answer of answers) {
            const by = players.get(answer.by);
            const card = cards.get(answer.subject);
            // a leader may be spoken of before it is deployed
            const leader = card?.isLeader() ? { uuid: card.uuid, title: card.title, controllerId: card.controller.id, value: 0 } : null;
            const unit = card ? recordUnit(card) ?? leader : null;
            const subject = card ? card.controller : players.get(answer.subject);
            // a gift is for the other side of the deal, even when a model names the giver
            const isOwnSide = subject && by?.isFriendlyTo(subject) && !(answer.kind === DealTermKind.Give && by === subject);
            if ((by !== other && by !== this.player) || !subject || (card && !unit) || isOwnSide) {
                continue;
            }
            const isWithin = subject === other || subject === this.player;
            let { kind } = answer;
            if (kind === DealTermKind.Defeat) {
                // nobody asks another to kill their own unit: a model that says so has missed a "don't"
                kind = !unit ? DealTermKind.Attack : isWithin ? DealTermKind.NoAttack : kind;
            }
            if (kind === DealTermKind.Attack && isWithin) {
                // a threat taken for an offer: nobody promises the other to attack them, so there is no deal in it
                return [];
            }
            const gift = kind === DealTermKind.Give && answer.gift !== NO_GIFT ? answer.gift : undefined;
            if (kind === DealTermKind.Give && !gift) {
                continue;
            }
            // some gifts go to no unit
            const receiver = gift ? (by === other ? this.player : other) : subject;
            const comesLater = gift !== undefined && this.isForNextRound(by, gift);
            const isAboutUnit = gift ? receiver === subject && giftsToUnits.includes(gift) : kind !== DealTermKind.ChoosePlayer;
            terms.push({
                by: by.id,
                kind,
                player: receiver.id,
                ...(unit && isAboutUnit && { unit }),
                ...(gift && { gift }),
                afterGift: answer.afterGift,
                lastRound: comesLater ? latest : named === undefined ? this.ledger.lastRoundOf(answer.until) : Math.min(Math.max(named, soonest), latest),
            });
        }
        const isRepeated = (term: IDealTerm, at: number) => terms.slice(0, at).some((earlier) => isSameTerm(earlier, term));
        // a promise that waits needs a gift to wait for. Models also mark the gift itself, meaning what is given for it
        const gifts = terms.filter(({ kind }) => kind === DealTermKind.Give);
        const read = terms.filter((term, at) => !isRepeated(term, at)).map((term) => {
            const awaited = gifts.filter((gift) => gift.by !== term.by);
            const waits = term.kind !== DealTermKind.Give && awaited.length > 0 && (term.afterGift || awaited.some(({ afterGift }) => afterGift));
            // what waits for a gift is still to do once it has come
            return { ...term, afterGift: waits, lastRound: waits ? Math.max(term.lastRound, ...awaited.map(({ lastRound }) => lastRound)) : term.lastRound };
        });
        // a reward may come in the round after what it is for: whoever does that may do it last of all
        const toReward = read.filter(({ kind, afterGift }) => !afterGift && (kind === DealTermKind.Attack || kind === DealTermKind.Defeat || kind === DealTermKind.ChoosePlayer));
        return read.map((term) => (term.kind === DealTermKind.Give
            ? { ...term, lastRound: Math.max(term.lastRound, ...toReward.filter(({ by }) => by !== term.by).map(({ lastRound }) => lastRound + 1)) }
            : term));
    }

    /** Whether all someone has for a gift is a card that is exhausted, or they have passed */
    private isForNextRound(giver: Player, gift: GiftKind): boolean {
        const withHand = giver === this.player;
        return giftsInReach(giver, { withHand }).has(gift) && !giftsInReach(giver, { withHand, thisPhase: true }).has(gift);
    }

    // ---------------------------------------------------------------- speaking up

    private remark(event: string): void {
        if (this.canTalk && this.maySpeakUnasked) {
            this.limiter.record('unasked');
            this.enqueue({ event });
        }
    }

    private async remarkAsync(event: string): Promise<void> {
        const reply = await this.context.conversation.askAsync({
            compose: () => ({ kind: PromptKind.Remark, maxTokens: MAX_REMARK_TOKENS, task: remarkTask(event, this.speaking), schema: remarkAnswerSchema }),
            priority: LlmRequestPriority.Deal,
            temperature: TALK_TEMPERATURE,
            signal: this.abort.signal,
        });
        if (reply?.result.ok === true && this.canTalk) {
            this.say(cleanChatLine(reply.result.value.say, reply.table, this.persona.droidName) ?? '', null);
        }
    }

    /** Tells someone that it hasn't kept its word, at once and in its own words: they would be left to wonder */
    private ownUpTo({ deal, standing: { breach } }: IClosedDeal): void {
        const { broke, failed } = this.persona.lines;
        this.say(`${this.naming(breach.deed ? broke : failed, deal.withPlayer)} [Not kept: ${describeTerm(breach.term, this.tableNames)}]`, deal.withPlayer);
    }

    /** A deal someone else broke, for the model to speak of */
    private describeBreach({ deal, standing }: IClosedDeal): string {
        const names: IDealNames = { player: (id) => (id === this.context.playerId ? 'you' : this.game.getPlayerById(id).name) };
        const other = names.player(deal.withPlayer);
        const promise = `The deal was: ${describeTerm(standing.breach.term, names)}.`;
        return standing.breach.deed
            ? `${other} has broken their deal with you. ${promise}`
            : `your deal with ${other} has run out, and they never did what they promised. ${promise}`;
    }

    /** L3-37's rule: whoever takes the lead has no deal with it any more, and is told so before it makes another move */
    private dropDealsWithLeader(): void {
        if (this.persona.betrayal !== BetrayalRule.LeaderOnly) {
            return;
        }
        const leader = soleLeader(this.game);
        if (leader && this.ledger.callOff(leader.id).length > 0) {
            this.say(this.naming(this.persona.lines.dropped, leader.id), leader.id);
            this.handlers.onDealsChanged?.();
        }
    }

    /** Speaks up about a heavy blow or a gift from a person, as its temper has it, once a round at most */
    private noticeDeeds(brokenBy: ReadonlySet<string>): void {
        const { deeds } = this.context.deeds;
        const fresh = deeds.slice(Math.min(this.deedsSeen, deeds.length));
        this.deedsSeen = deeds.length;

        for (const person of this.people) {
            const toMe = fresh.filter((deed) => deed.by === person && deed.to === this.context.playerId);
            if (brokenBy.has(person) || !this.isWorthAWord(toMe) || this.remarkedRound === this.game.roundNumber) {
                continue;
            }
            if (this.context.random() < this.persona.temper) {
                this.remarkedRound = this.game.roundNumber;
                this.remark(`${this.game.getPlayerById(person).name} has ${summarizeDeeds(toMe).join('; and ')}.`);
            }
        }
    }

    private isWorthAWord(deeds: readonly IDeed[]): boolean {
        return deeds.some(({ kind }) => kind === DeedKind.Gift) ||
          deeds.filter(({ kind }) => kind === DeedKind.Remove).length > 1 ||
          deeds.reduce((total, deed) => total + harmOf(deed), 0) >= HARM_WORTH_A_WORD;
    }

    // ---------------------------------------------------------------- words

    /** Says a line, unless it has said as much or as many: returns whether it did */
    private say(text: string, to: string | null): boolean {
        if (!text || text === this.recentlySaid[0] || !this.canTalk || this.limiter.msUntilAllowed('said', limits.said) > 0) {
            return false;
        }
        this.limiter.record('said');
        this.recentlySaid = [text, ...this.recentlySaid].slice(0, MAX_RECENT_LINES);
        this.handlers.say(text, to);
        return true;
    }

    /** What the bot has written down, for the end of its line: " [Deal, to the end of round 4: K-2SO won't attack Ben's Rey]" */
    private summary(title: 'Deal' | 'Offer', terms: readonly IDealTerm[]): string {
        if (terms.length === 0) {
            return '';
        }
        const until = ({ lastRound }: IDealTerm) => `to the end of round ${lastRound}`;
        return new Set(terms.map(until)).size === 1
            ? ` [${title}, ${until(terms[0])}: ${terms.map((term) => describeTerm(term, this.tableNames)).join('; ')}]`
            : ` [${title}: ${terms.map((term) => `${describeTerm(term, this.tableNames)}, ${until(term)}`).join('; ')}]`;
    }

    /** Players by the names the table knows them by */
    private get tableNames(): IDealNames {
        return { player: (id) => this.game.getPlayerById(id).name.replace(/\s*\(bot\)$/, '') };
    }

    /** One of its persona's lines, about a player */
    private naming(line: string, playerId: string): string {
        return line.replace(/\{name\}/g, () => this.tableNames.player(playerId));
    }

    /** Players and units as the model knows them, with their handles, and the bot itself as "you" */
    private namesAt(table: ITableDescription): IDealNames {
        return {
            player: (id) => (id === this.context.playerId ? 'you' : `${handleOfAddressee(id, table)} ${this.game.getPlayerById(id).name}`),
            unit: ({ uuid, title }) => {
                const handle = [...table.handles.cards].find(([, card]) => card.uuid === uuid)?.[0];
                return handle ? `${handle} ${title}` : `${title} (gone)`;
            },
        };
    }

    private describeDeals(names: IDealNames): string[] {
        const inWords = (terms: readonly IDealTerm[]) => terms.map((term) => `${describeTerm(term, names)} (to the end of round ${term.lastRound})`).join('; ');
        const howItEnded = ({ deal, outcome }: IClosedDeal) => {
            const other = names.player(deal.withPlayer);
            switch (outcome) {
                case DealOutcome.BrokenByThem:
                    return `${other} broke a deal with you`;
                case DealOutcome.BrokenByMe:
                    return `you broke your deal with ${other}`;
                default:
                    return `you and ${other} kept a deal`;
            }
        };
        const { active } = this.ledger;
        const over = this.ledger.closed.filter(({ outcome }) => outcome !== DealOutcome.Lapsed).slice(-MAX_OLD_DEALS);
        return [
            // a model takes a deal it reads about for one that stands, unless told
            ...(active.length === 0 && over.length > 0 ? ['You have no deal with anybody now.'] : []),
            ...active.map(({ deal }) => `Standing, with ${names.player(deal.withPlayer)}: ${inWords(deal.terms)}`),
            ...this.ledger.offers.map((offer) => `You offered ${names.player(offer.to)}, who hasn't answered yet: ${inWords(offer.terms)}`),
            ...over.map((closed) => `Over since round ${closed.standing.breach?.deed?.roundNumber ?? Math.max(...closed.deal.terms.map(({ lastRound }) => lastRound))}, and binding nobody: ${howItEnded(closed)} (${closed.deal.terms.map((term) => describeTerm(term, names)).join('; ')})`),
        ];
    }
}
