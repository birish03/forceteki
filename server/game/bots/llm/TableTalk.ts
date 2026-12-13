
import type { IScheduler } from '../../../utils/IScheduler';
import type { ILlmClient } from '../../../utils/llm/LlmClient';
import { LlmRequestPriority } from '../../../utils/llm/LlmClient';
import { SlidingWindowRateLimiter } from '../../../utils/SlidingWindowRateLimiter';
import type { IUnitCard } from '../../core/card/propertyMixins/UnitProperties';
import { PhaseName } from '../../core/Constants';
import type { Game } from '../../core/Game';
import type { Player } from '../../core/Player';
import { BotBoardView } from '../BotBoardView';
import type { RandomSource } from '../BotChoices';
import { readableChatText } from '../GameLogText';
import type { ISpeaker } from './ChatLines';
import { callNames, cleanChatLine, handleOfAddressee, lastRoundNamedIn, playersNamedIn } from './ChatLines';
import type { DealLedger, IClosedDeal } from './DealLedger';
import { DealOutcome } from './DealLedger';
import type { IDealNames, IDealTerm } from './Deals';
import { DealExpiry, DealTermKind, describeTerm, isSameTerm } from './Deals';
import type { DeedLog, IDeed } from '../Deeds';
import { DeedKind, GiftKind, recordUnit } from '../Deeds';
import { describeTreatment, harmOf, soleLeader, summarizeDeeds } from './Grudges';
import type { IBotPersona } from './Personas';
import { BetrayalRule } from './Personas';
import type { INegotiationAnswer, IPlanAnswer, ITableNotes, ITermAnswer } from './Prompts';
import {
    buildNegotiationAnswerSchema,
    buildNegotiationMessages,
    buildRemarkMessages,
    NegotiationDecision,
    NO_GIFT,
    PromptKind,
    readAnswerHandles,
    remarkAnswerSchema,
    systemPromptFor,
    usualDecisions,
    WHOLE_TABLE,
} from './Prompts';
import type { ITableDescription } from './TableDescriber';
import { describeTable } from './TableDescriber';
import { describeThreats, unitsNamedIn } from './Threats';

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
    client: ILlmClient;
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

/** Livelier than its plans */
const TALK_TEMPERATURE = 0.7;

/** Points lost to one player in one go that are worth a word: two middling units, or one big one */
const HARM_WORTH_A_WORD = 14;

/** The closed deals a bot is reminded of */
const MAX_OLD_DEALS = 4;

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
    private lastSaid: string | null = null;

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
            const event = this.describeBreach(closed);
            if (event) {
                brokenBy.add(closed.deal.withPlayer);
                this.remark(event);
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
        const terms = to ? this.readTerms(proposal.terms, table, to, [proposal.say]) : [];
        const line = cleanChatLine(proposal.say, table, this.persona.droidName);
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

    /** What the engine has to say to the model about the table: its threats (and the units a line names), grudges and deals */
    public notes(view: BotBoardView, table: ITableDescription, named: readonly IUnitCard[] = []): ITableNotes {
        const names = this.namesAt(table);
        return {
            threats: describeThreats(view, table, named),
            treatment: describeTreatment(this.player, this.context.deeds.deeds, (player) => names.player(player.id)),
            deals: this.describeDeals(names),
        };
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
        const view = new BotBoardView(this.game, this.player);
        const table = describeTable(view);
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

        const result = await this.context.client.completeJsonAsync({
            messages: buildNegotiationMessages(systemPromptFor(this.player, this.persona), table, { from, senderName: speaker.name, text: line.text }, {
                notes: this.notes(view, table, unitsNamedIn(line.text, table)),
                noDeals,
                mayCallOff,
            }),
            schemaName: PromptKind.Negotiation,
            schema: buildNegotiationAnswerSchema(handles, {
                // someone out of the game still talks, but promises nothing
                from: handles.players.includes(from) ? from : handles.self,
                decisions: mayCallOff ? [...decisions, NegotiationDecision.CallOff] : decisions,
            }),
            priority: LlmRequestPriority.ChatReply,
            maxTokens: MAX_NEGOTIATION_TOKENS,
            temperature: TALK_TEMPERATURE,
            signal: this.abort.signal,
        });
        if (result.ok === true && this.canTalk) {
            this.act(result.value, line, speaker, table);
        }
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
        this.say(`${reply}${this.summary(isAccepted ? 'Deal' : 'Offer', terms)}`.trim(), speaker.id);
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
            this.say(this.persona.lines.bound.replace(/\{name\}/g, () => this.game.getPlayerById(bound.withPlayer).name), speaker.id);
        }
        return bound !== null;
    }

    /**
     * The terms of an answer that mean something: a promise by the bot or the one it talks to, about someone else's side (or a
     * gift to it), with handles read against the table the model was shown. A deal lasts as long as its words say, when one of
     * `lines` (the first that does) names the round, whatever the model made of it.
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
            if ((by !== other && by !== this.player) || !subject || (card && !unit) || by.isFriendlyTo(subject)) {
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
            // a gift in a deal is for the other side of it, whosever unit a model names, and some gifts go to no unit
            const receiver = gift ? (by === other ? this.player : other) : subject;
            const isAboutUnit = gift ? receiver === subject && giftsToUnits.includes(gift) : kind !== DealTermKind.ChoosePlayer;
            terms.push({
                by: by.id,
                kind,
                player: receiver.id,
                ...(unit && isAboutUnit && { unit }),
                ...(gift && { gift }),
                afterGift: answer.afterGift,
                lastRound: named === undefined ? this.ledger.lastRoundOf(answer.until) : Math.min(Math.max(named, soonest), latest),
            });
        }
        const isRepeated = (term: IDealTerm, at: number) => terms.slice(0, at).some((earlier) => isSameTerm(earlier, term));
        // a promise that waits needs a gift to wait for. Models also mark the gift itself, meaning what is given for it
        const gifts = terms.filter(({ kind }) => kind === DealTermKind.Give);
        const read = terms.filter((term, at) => !isRepeated(term, at)).map((term) => {
            const awaited = gifts.filter((gift) => gift.by !== term.by);
            const waits = term.kind !== DealTermKind.Give && awaited.length > 0 && (term.afterGift || awaited.some(({ afterGift }) => afterGift));
            return { ...term, afterGift: waits };
        });
        // a reward may come in the round after what it is for: whoever does that may do it last of all
        const toReward = read.filter(({ kind, afterGift }) => !afterGift && (kind === DealTermKind.Attack || kind === DealTermKind.Defeat || kind === DealTermKind.ChoosePlayer));
        return read.map((term) => (term.kind === DealTermKind.Give
            ? { ...term, lastRound: Math.max(term.lastRound, ...toReward.filter(({ by }) => by !== term.by).map(({ lastRound }) => lastRound + 1)) }
            : term));
    }

    // ---------------------------------------------------------------- speaking up

    private remark(event: string): void {
        if (this.canTalk && this.maySpeakUnasked) {
            this.limiter.record('unasked');
            this.enqueue({ event });
        }
    }

    private async remarkAsync(event: string): Promise<void> {
        const view = new BotBoardView(this.game, this.player);
        const table = describeTable(view);
        const result = await this.context.client.completeJsonAsync({
            messages: buildRemarkMessages(systemPromptFor(this.player, this.persona), table, event, this.notes(view, table)),
            schemaName: PromptKind.Remark,
            schema: remarkAnswerSchema,
            priority: LlmRequestPriority.Deal,
            maxTokens: MAX_REMARK_TOKENS,
            temperature: TALK_TEMPERATURE,
            signal: this.abort.signal,
        });
        if (result.ok === true && this.canTalk) {
            this.say(cleanChatLine(result.value.say, table, this.persona.droidName) ?? '', null);
        }
    }

    /** A deal someone broke, the bot or the other, for the model to speak of: null when it came out well */
    private describeBreach({ deal, standing, outcome }: IClosedDeal): string | null {
        if (outcome !== DealOutcome.BrokenByThem && outcome !== DealOutcome.BrokenByMe) {
            return null;
        }
        const names: IDealNames = { player: (id) => (id === this.context.playerId ? 'you' : this.game.getPlayerById(id).name) };
        const other = names.player(deal.withPlayer);
        const promise = `The deal was: ${describeTerm(standing.breach.term, names)}.`;
        if (outcome === DealOutcome.BrokenByMe) {
            return `you have broken your deal with ${other}. ${promise}`;
        }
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
            this.say(this.persona.lines.dropped.replace(/\{name\}/g, () => leader.name), leader.id);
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
        if (!text || text === this.lastSaid || !this.canTalk || this.limiter.msUntilAllowed('said', limits.said) > 0) {
            return false;
        }
        this.limiter.record('said');
        this.lastSaid = text;
        this.handlers.say(text, to);
        return true;
    }

    /** What the bot has written down, for the end of its line: " [Deal, to the end of round 4: K-2SO won't attack Ben's Rey]" */
    private summary(title: 'Deal' | 'Offer', terms: readonly IDealTerm[]): string {
        if (terms.length === 0) {
            return '';
        }
        const names: IDealNames = { player: (id) => this.game.getPlayerById(id).name.replace(/\s*\(bot\)$/, '') };
        const until = ({ lastRound }: IDealTerm) => `to the end of round ${lastRound}`;
        return new Set(terms.map(until)).size === 1
            ? ` [${title}, ${until(terms[0])}: ${terms.map((term) => describeTerm(term, names)).join('; ')}]`
            : ` [${title}: ${terms.map((term) => `${describeTerm(term, names)}, ${until(term)}`).join('; ')}]`;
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
