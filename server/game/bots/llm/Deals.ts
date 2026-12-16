import type { Card } from '../../core/card/Card';
import type { IDeed, IUnitRecord } from '../Deeds';
import { DeedKind, GiftKind, recordUnit } from '../Deeds';

// Track L (LLM bots), L4: what a deal is, and whether its terms are kept. A deal is table talk: the rules hold nobody to
// it. What happens is judged from the players' deeds (../Deeds.ts) alone, so an undo takes a breach back with the deed, and a
// bot can ask of a move it only tries out in a simulation whether it would break its word.

/** What one term of a deal promises */
export enum DealTermKind {

    /** `by` will not attack the subject, a player (their base and units) or one unit, nor remove a unit of it with a card */
    NoAttack = 'noAttack',

    /** `by` will attack the subject: a player or one unit */
    Attack = 'attack',

    /** `by` will defeat the subject, one unit, or at least attack it */
    Defeat = 'defeat',

    /** `by` will give the subject something ({@link GiftKind}) */
    Give = 'give',

    /** When `by` has an effect that chooses a player, they choose the subject */
    ChoosePlayer = 'choosePlayer',
}

/** How long a term holds */
export enum DealExpiry {
    EndOfPhase = 'endOfPhase',
    EndOfRound = 'endOfRound',
    NextRound = 'nextRound',
}

/** One promise of a deal */
export interface IDealTerm {

    /** Who promises, by player id */
    by: string;
    kind: DealTermKind;

    /** The player it is about, by id: for a term about a unit, the one who controlled it when it was agreed */
    player: string;

    /** The unit it is about, if it is about one */
    unit?: IUnitRecord;

    /** For {@link DealTermKind.Give}: what */
    gift?: GiftKind;

    /** It binds only once the other side has given what they promised ("if I shield you, will you…?") */
    afterGift: boolean;

    /** It holds up to the end of this round's action phase */
    lastRound: number;
}

/** How one term of a deal stands */
export enum TermState {

    /** It binds nobody yet: the other side's gift hasn't come */
    Waiting = 'waiting',
    Open = 'open',
    Kept = 'kept',
    Broken = 'broken',

    /** It is over without being kept or broken: nothing came of it, or the other side broke the deal first */
    Lapsed = 'lapsed',
}

/** A deal's terms as they stand */
export interface IDealStanding {

    /** In the order of the deal's terms */
    terms: ITermStanding[];

    /** Who broke it, by player id, and with what: null while nobody has */
    breach: { by: string; term: IDealTerm; deed: IDeed | null } | null;

    /** Nothing in it binds anyone any more */
    isOver: boolean;
}

export interface ITermStanding {
    term: IDealTerm;
    state: TermState;

    /** For a unit to defeat: whether it has been attacked as promised, though it lives */
    tried: boolean;
}

/** What judging a deal needs to know of the game */
export interface IDealMoment {

    /** The last round whose action phase is over */
    lastRoundOver: number;

    /**
     * Whether `by` has had the chance to do what a term promises (to attack, or to defeat). Without one, a promise not
     * kept in time is nobody's fault.
     */
    hadChance: (term: IDealTerm) => boolean;

    /** The action that was under way when the deal was struck, by number: what came of it is no attack on anyone */
    underWay: number | null;
}

/** Whether a deed is an attack on the term's subject, or removes the unit it is about (or, of a player, any unit) */
function strikesAt(deed: IDeed, term: IDealTerm): boolean {
    if (deed.kind !== DeedKind.Attack && deed.kind !== DeedKind.Remove) {
        return false;
    }
    return term.unit ? isSameUnit(deed.unit, term.unit) : deed.to === term.player;
}

/** Whether two records are of one unit. Nobody tells a player's Battle Droids apart: a word about one is about them all. */
function isSameUnit(one: IUnitRecord | undefined, other: IUnitRecord | undefined): boolean {
    return one?.uuid === other?.uuid || (!!one?.isToken && !!other?.isToken && one.title === other.title && one.controllerId === other.controllerId);
}

/** Whether a card in play is the unit a term is about */
export function isUnitMeant(unit: IUnitRecord, card: Card): boolean {
    return card.uuid === unit.uuid || isSameUnit(unit, recordUnit(card) ?? undefined);
}

/** Whether a deed is an honest try at keeping a term, though the unit to defeat may live */
export function isAttempt(term: IDealTerm, deed: IDeed): boolean {
    return term.kind === DealTermKind.Defeat && deed.kind === DeedKind.Attack && deed.by === term.by && strikesAt(deed, term);
}

/** Whether a deed keeps or breaks a term: null when it has nothing to do with it */
export function settleTerm(term: IDealTerm, deed: IDeed): TermState.Kept | TermState.Broken | null {
    if (deed.by !== term.by) {
        return null;
    }
    switch (term.kind) {
        case DealTermKind.NoAttack:
            return strikesAt(deed, term) && (deed.kind === DeedKind.Attack || deed.inOwnAction) ? TermState.Broken : null;
        case DealTermKind.Attack:
            return strikesAt(deed, term) ? TermState.Kept : null;
        case DealTermKind.Defeat:
            return deed.kind === DeedKind.Remove && strikesAt(deed, term) ? TermState.Kept : null;
        case DealTermKind.Give:
            // whichever of their units gets it: what was said may have meant another than was understood
            return deed.kind === DeedKind.Gift && deed.gift === term.gift && deed.to === term.player ? TermState.Kept : null;
        case DealTermKind.ChoosePlayer:
            if (deed.kind !== DeedKind.Choice) {
                return null;
            }
            return deed.chosen.includes(term.player) ? TermState.Kept : TermState.Broken;
    }
}

/**
 * How a deal stands after `deeds` (those since it was agreed, oldest first). Whoever breaks it first ends it: the other
 * side owes nothing more.
 */
export function judgeDeal(terms: readonly IDealTerm[], deeds: readonly IDeed[], moment: IDealMoment): IDealStanding {
    const standings: ITermStanding[] = terms.map((term) => ({
        term,
        state: term.afterGift && terms.some((other) => other.by !== term.by && other.kind === DealTermKind.Give) ? TermState.Waiting : TermState.Open,
        tried: false,
    }));
    const unsettled = () => standings.filter(({ state }) => state === TermState.Open || state === TermState.Waiting);
    const lapseAll = () => unsettled().forEach((standing) => (standing.state = TermState.Lapsed));
    let breach: IDealStanding['breach'] = null;

    for (const deed of deeds) {
        for (const standing of unsettled()) {
            const { term } = standing;
            if (standing.state === TermState.Waiting || deed.roundNumber > term.lastRound) {
                continue;
            }
            const settled = settleTerm(term, deed);
            if (settled === TermState.Broken && term.kind === DealTermKind.NoAttack && deed.actionNumber === moment.underWay) {
                continue;
            }
            if (settled === TermState.Broken) {
                standing.state = TermState.Broken;
                breach = { by: term.by, term, deed };
                break;
            }
            if (settled === TermState.Kept) {
                standing.state = TermState.Kept;
                if (term.kind === DealTermKind.Give) {
                    unsettled().filter((other) => other.state === TermState.Waiting && other.term.by !== term.by)
                        .forEach((other) => (other.state = TermState.Open));
                }
            } else if (isAttempt(term, deed)) {
                standing.tried = true;
            } else if (deed.kind === DeedKind.Remove && term.unit && !term.unit.isToken && deed.unit?.uuid === term.unit.uuid) {
                // someone else has removed it
                standing.state = term.kind === DealTermKind.NoAttack || standing.tried ? TermState.Kept : TermState.Lapsed;
            }
        }
        if (breach) {
            lapseAll();
            break;
        }
    }

    // what has run out, gifts last: whether one is owed depends on what it was promised for
    const isGift = ({ term }: ITermStanding) => term.kind === DealTermKind.Give;
    const runOut = unsettled().filter(({ term }) => moment.lastRoundOver >= term.lastRound);
    for (const standing of [...runOut.filter((one) => !isGift(one)), ...runOut.filter(isGift)]) {
        const { term } = standing;
        if (standing.state === TermState.Waiting) {
            standing.state = TermState.Lapsed;
        } else if (term.kind === DealTermKind.NoAttack || standing.tried) {
            standing.state = TermState.Kept;
        } else if (term.kind === DealTermKind.ChoosePlayer) {
            standing.state = TermState.Lapsed;
        } else {
            const isOwed = isGift(standing)
                ? promisedFor(term, standings).some((other) => other.term.kind === DealTermKind.NoAttack || other.state === TermState.Kept)
                : !breach && moment.hadChance(term);
            standing.state = isOwed ? TermState.Broken : TermState.Lapsed;
            if (isOwed) {
                breach ??= { by: term.by, term, deed: null };
            }
        }
    }
    if (breach) {
        lapseAll();
    }
    // nothing came of what it was promised for: nobody need wait for it
    unsettled().filter((standing) => isGift(standing) && promisedFor(standing.term, standings).length > 0 &&
      promisedFor(standing.term, standings).every(({ state }) => state === TermState.Lapsed))
        .forEach((standing) => (standing.state = TermState.Lapsed));

    return { terms: standings, breach, isOver: unsettled().length === 0 };
}

/** What the other side of a deal has promised for a gift, rather than because of it */
function promisedFor(gift: IDealTerm, standings: readonly ITermStanding[]): ITermStanding[] {
    return standings.filter(({ term }) => term.by !== gift.by && !term.afterGift);
}

/** Whether two terms promise the same */
export function isSameTerm(one: IDealTerm, other: IDealTerm): boolean {
    return one.by === other.by &&
      one.kind === other.kind &&
      one.player === other.player &&
      isSameUnit(one.unit, other.unit) &&
      one.gift === other.gift &&
      one.afterGift === other.afterGift &&
      one.lastRound === other.lastRound;
}

/** Whether two promises of the same player can't both be kept */
export function isContradiction(one: IDealTerm, other: IDealTerm): boolean {
    if (one.by !== other.by) {
        return false;
    }
    if (one.kind === DealTermKind.ChoosePlayer && other.kind === DealTermKind.ChoosePlayer) {
        return one.player !== other.player;
    }
    const [peace, war] = one.kind === DealTermKind.NoAttack ? [one, other] : [other, one];
    if (peace.kind !== DealTermKind.NoAttack || (war.kind !== DealTermKind.Attack && war.kind !== DealTermKind.Defeat)) {
        return false;
    }
    if (peace.unit) {
        return isSameUnit(war.unit, peace.unit);
    }
    return war.player === peace.player;
}

/** What to call players and units in a deal put in words */
export interface IDealNames {
    player(playerId: string): string;
    unit?(unit: IUnitRecord): string;
}

/** A term in words: "K-2SO won't attack Alice's Rey" */
export function describeTerm(term: IDealTerm, names: IDealNames): string {
    const by = names.player(term.by);
    const everyToken = term.kind === DealTermKind.NoAttack && term.unit?.isToken;
    const subject = term.unit
        ? `${possessive(names.player(term.player))} ${names.unit?.(term.unit) ?? `${term.unit.title}${everyToken ? 's' : ''}`}`
        : names.player(term.player);
    const condition = term.afterGift ? ', once the gift has come' : '';
    switch (term.kind) {
        case DealTermKind.NoAttack:
            return `${by} won't attack ${subject}${condition}`;
        case DealTermKind.Attack:
            return `${by} will attack ${subject}${condition}`;
        case DealTermKind.Defeat:
            return `${by} will go for the kill on ${subject}${condition}`;
        case DealTermKind.Give:
            return `${by} will ${giftPhrases[term.gift]} ${subject}${condition}`;
        case DealTermKind.ChoosePlayer:
            return `${by} will choose ${subject} when an effect picks a player${condition}`;
    }
}

const giftPhrases: Readonly<Record<GiftKind, string>> = {
    [GiftKind.Unit]: 'give a token unit to',
    [GiftKind.Credit]: 'give a Credit to',
    [GiftKind.Shield]: 'give a Shield to',
    [GiftKind.Experience]: 'give an Experience token to',
    [GiftKind.Heal]: 'heal',
    [GiftKind.Card]: 'give a card draw to',
};

function possessive(name: string): string {
    if (name === 'you') {
        return 'your';
    }
    return name.endsWith('s') ? `${name}'` : `${name}'s`;
}
