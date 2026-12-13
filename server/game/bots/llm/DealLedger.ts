import { GameNotification, PhaseName } from '../../core/Constants';
import type { Game } from '../../core/Game';
import type { Player } from '../../core/Player';
import { BotBoardView, isActionWindowOpen } from '../BotBoardView';
import { judgeAttack } from '../strategies/BotEvaluation';
import type { IDealStanding, IDealTerm } from './Deals';
import { DealExpiry, DealTermKind, isAttempt, isContradiction, isSameTerm, isUnitMeant, judgeDeal, settleTerm, TermState } from './Deals';
import type { DeedLog, IDeed } from '../Deeds';

/** A deal between a bot and one other player */
export interface IDeal {
    id: number;

    /** The other player, by id */
    withPlayer: string;
    terms: readonly IDealTerm[];

    /** The game as it was agreed ({@link Game.lastEventId}): what was done before it neither keeps nor breaks it */
    sinceEventId: number;

    /** The number of the action that was being played out as it was agreed, if one was ({@link IDealMoment.underWay}) */
    underWay: number | null;

    /** The round it was agreed in */
    roundNumber: number;
}

/** A deal the bot has offered someone, until they answer or the round is over */
export interface IDealOffer {
    to: string;
    terms: readonly IDealTerm[];
    lastRound: number;
}

/** How a deal has come out */
export enum DealOutcome {
    Kept = 'kept',

    /** The bot broke it */
    BrokenByMe = 'brokenByMe',

    /** The other player broke it */
    BrokenByThem = 'brokenByThem',

    /** It ran out, or was called off, without anyone having gone back on their word */
    Lapsed = 'lapsed',
}

/** A deal that is over, with how it stood at the end */
export interface IClosedDeal {
    deal: IDeal;
    standing: IDealStanding;
    outcome: DealOutcome;
}

interface IDealRecord {
    deal: IDeal;

    /** When it was called off ({@link Game.lastEventId}): nothing done after that keeps or breaks it. Null while it holds. */
    calledOffAt: number | null;

    /** When a player first had the chance to do what a term promises ({@link IDealMoment.hadChance}), by event id */
    chances: Map<IDealTerm, number>;

    /** Its outcome as last told ({@link DealLedger.takeNews}) */
    told: DealOutcome | null;
}

/**
 * Track L, L4: the deals one bot has made and offered, and how they stand. They are judged from the players' deeds each
 * time they are asked about, so that an undo puts a deal back as it was. The deals themselves stay: what was said at the
 * table has been said.
 */
export class DealLedger {
    private readonly game: Game;
    private readonly playerId: string;
    private readonly deeds: DeedLog;
    private readonly records: IDealRecord[] = [];
    private readonly _offers = new Map<string, IDealOffer>();
    private _version = 0;

    private readonly onRolledBack = () => {
        // the game's events are numbered afresh from here: what is done now counts, whenever the deal was agreed
        const { lastEventId } = this.game;
        for (const record of this.records) {
            if (lastEventId < record.deal.sinceEventId) {
                // that action is taken back, or is being done again
                record.deal.underWay = null;
            }
            record.deal.sinceEventId = Math.min(record.deal.sinceEventId, lastEventId);
            record.calledOffAt = record.calledOffAt === null ? null : Math.min(record.calledOffAt, lastEventId);
            for (const [term, eventId] of record.chances) {
                if (eventId > lastEventId) {
                    record.chances.delete(term);
                }
            }
        }
    };

    public constructor(game: Game, playerId: string, deeds: DeedLog) {
        this.game = game;
        this.playerId = playerId;
        this.deeds = deeds;
        game.on(GameNotification.RolledBack, this.onRolledBack);
    }

    public dispose(): void {
        this.game.removeListener(GameNotification.RolledBack, this.onRolledBack);
    }

    /** Goes up whenever a deal is agreed or called off: what the bot had made up its mind to do may now break its word */
    public get version(): number {
        return this._version;
    }

    /** The last round a term agreed now holds in: one agreed between two action phases is about the next */
    public lastRoundOf(expiry: DealExpiry): number {
        const { roundNumber, currentPhase } = this.game;
        const current = currentPhase === PhaseName.Regroup ? roundNumber + 1 : Math.max(1, roundNumber);
        return expiry === DealExpiry.NextRound ? current + 1 : current;
    }

    /** Writes down a deal. One that says again what stands already is no new deal, and is left as it is */
    public agree(withPlayer: string, terms: readonly IDealTerm[]): IDeal {
        // once a gift in it has come, the same again is for another gift
        const standing = terms.length > 0 && this.active.find((other) => other.deal.withPlayer === withPlayer &&
          other.standing.terms.every(({ state }) => state === TermState.Open || state === TermState.Waiting) &&
          terms.every((term) => other.deal.terms.some((known) => isSameTerm(term, known))));
        if (standing) {
            this._offers.delete(withPlayer);
            return standing.deal;
        }

        const deal: IDeal = {
            id: this.records.length + 1,
            withPlayer,
            terms,
            sinceEventId: this.game.lastEventId,
            underWay: this.game.currentPhase === PhaseName.Action && !isActionWindowOpen(this.game) ? this.game.actionNumber : null,
            roundNumber: this.game.roundNumber,
        };
        this.records.push({ deal, calledOffAt: null, chances: new Map(), told: null });
        this._offers.delete(withPlayer);
        this._version++;
        return deal;
    }

    /** Offers someone a deal, in place of any offer before it */
    public offer(to: string, terms: readonly IDealTerm[]): IDealOffer {
        const offer = { to, terms, lastRound: this.lastRoundOf(DealExpiry.EndOfRound) };
        this._offers.set(to, offer);
        return offer;
    }

    /** The offer a player hasn't answered yet, while it stands */
    public offerTo(playerId: string): IDealOffer | null {
        const offer = this._offers.get(playerId);
        return offer && offer.lastRound > this.lastRoundOver ? offer : null;
    }

    public withdrawOffer(playerId: string): void {
        this._offers.delete(playerId);
    }

    /** The offers nobody has answered yet */
    public get offers(): IDealOffer[] {
        return [...this._offers.keys()].map((playerId) => this.offerTo(playerId)).filter((offer) => offer != null);
    }

    /** Ends the deals with a player from now on, without either side having gone back on their word. Returns those it ended. */
    public callOff(withPlayer: string): IDeal[] {
        const ended = this.active.filter(({ deal }) => deal.withPlayer === withPlayer).map(({ deal }) => deal);
        for (const record of this.records) {
            if (ended.includes(record.deal)) {
                record.calledOffAt = this.game.lastEventId;
            }
        }
        if (ended.length > 0) {
            this._version++;
        }
        return ended;
    }

    /** The deals that still bind someone, oldest first */
    public get active(): { deal: IDeal; standing: IDealStanding }[] {
        return this.records
            .filter((record) => record.calledOffAt === null)
            .map((record) => ({ deal: record.deal, standing: this.judge(record) }))
            .filter(({ standing }) => !standing.isOver);
    }

    /** What the bot has promised and is held to now */
    public get myPromises(): { term: IDealTerm; withPlayer: string; tried: boolean }[] {
        return this.active.flatMap(({ deal, standing }) => standing.terms
            .filter(({ term, state }) => term.by === this.playerId && state === TermState.Open)
            .map(({ term, tried }) => ({ term, withPlayer: deal.withPlayer, tried })));
    }

    /** The deals that are over, oldest first */
    public get closed(): IClosedDeal[] {
        return this.records.map((record) => {
            const standing = this.judge(record);
            const outcome = this.outcomeOf(record, standing);
            return outcome && { deal: record.deal, standing, outcome };
        }).filter((closed) => closed != null);
    }

    /** The deals a player has broken with the bot */
    public brokenBy(playerId: string): IClosedDeal[] {
        return this.closed.filter(({ deal, outcome }) => deal.withPlayer === playerId && outcome === DealOutcome.BrokenByThem);
    }

    /** Whether the bot has promised something that rules a term out, and whom */
    public contradictedBy(terms: readonly IDealTerm[]): { withPlayer: string; term: IDealTerm } | null {
        return this.myPromises.find((promise) => terms.some((term) => isContradiction(promise.term, term))) ?? null;
    }

    /** Called between moves: notes whether the player about to act has the chance to do what they promised */
    public noteChances(): void {
        const acting = this.game.actionPhaseActivePlayer;
        if (this.game.currentPhase !== PhaseName.Action || !acting || this.game.isSimulating) {
            return;
        }
        for (const record of this.records) {
            if (record.calledOffAt !== null) {
                continue;
            }
            for (const { term, state } of this.judge(record).terms) {
                if (state === TermState.Open && term.by === acting.id && !record.chances.has(term) && canDo(this.game, acting, term)) {
                    record.chances.set(term, this.game.lastEventId);
                }
            }
        }
    }

    /** The deals that have come to an end since it was last asked, but for those called off */
    public takeNews(): IClosedDeal[] {
        const news: IClosedDeal[] = [];
        for (const record of this.records) {
            const standing = this.judge(record);
            const outcome = this.outcomeOf(record, standing);
            if (outcome && outcome !== record.told && record.calledOffAt === null) {
                news.push({ deal: record.deal, standing, outcome });
            }
            // an undo may have put it back in force
            record.told = outcome;
        }
        return news;
    }

    private outcomeOf(record: IDealRecord, standing: IDealStanding): DealOutcome | null {
        if (standing.breach) {
            return standing.breach.by === this.playerId ? DealOutcome.BrokenByMe : DealOutcome.BrokenByThem;
        }
        if (record.calledOffAt !== null) {
            return DealOutcome.Lapsed;
        }
        if (!standing.isOver) {
            return null;
        }
        return standing.terms.some(({ state }) => state === TermState.Kept) ? DealOutcome.Kept : DealOutcome.Lapsed;
    }

    private judge(record: IDealRecord): IDealStanding {
        const { deal, chances, calledOffAt } = record;
        const until = calledOffAt ?? Number.POSITIVE_INFINITY;
        const deeds = this.deeds.deeds.filter((deed) => deed.eventId > deal.sinceEventId && deed.eventId <= until);
        return judgeDeal(deal.terms, deeds, {
            lastRoundOver: calledOffAt === null ? this.lastRoundOver : 0,
            hadChance: (term) => chances.has(term),
            underWay: deal.underWay,
        });
    }

    private get lastRoundOver(): number {
        const { roundNumber, currentPhase } = this.game;
        return currentPhase === PhaseName.Regroup ? roundNumber : roundNumber - 1;
    }
}

/** Whether a player could do what a term promises with a unit that is ready now: attack the subject, or defeat it in one attack */
function canDo(game: Game, player: Player, term: IDealTerm): boolean {
    if (term.kind !== DealTermKind.Attack && term.kind !== DealTermKind.Defeat) {
        return false;
    }
    // only what everyone sees on the table: whose view it is makes no difference to it
    const view = new BotBoardView(game, player);
    return view.unitsOf(player)
        .filter((unit) => !unit.exhausted)
        .some((unit) => view.likelyAttackTargets(unit).some((target) => {
            const isSubject = term.unit ? isUnitMeant(term.unit, target) : target.controller.id === term.player;
            return isSubject && (term.kind === DealTermKind.Attack || judgeAttack(unit, target, view).defeatsTarget);
        }));
}

/** What a deed does to the bot's promises: {@link DealLedger.myPromises} judged against a move it tries out */
export function weighPromises(promises: readonly { term: IDealTerm; tried: boolean }[], deeds: readonly IDeed[]): { breaks: number; keeps: number } {
    let breaks = 0;
    let keeps = 0;
    for (const { term, tried } of promises) {
        const settling = deeds.map((deed) => settleTerm(term, deed)).find((state) => state !== null);
        if (settling === TermState.Broken) {
            breaks++;
        } else if (settling === TermState.Kept && term.kind !== DealTermKind.ChoosePlayer) {
            // an effect that chooses a player isn't worth looking for just to keep the promise
            keeps += 1;
        } else if (!tried && term.kind === DealTermKind.Defeat && deeds.some((deed) => isAttempt(term, deed))) {
            keeps += 0.5;
        }
    }
    return { breaks, keeps };
}
