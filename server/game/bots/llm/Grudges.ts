/* eslint-disable forceteki/no-raw-token-text -- prose for a language model to read, never ability text the client renders */
import type { Game } from '../../core/Game';
import type { Player } from '../../core/Player';
import { BotBoardView } from '../BotBoardView';
import type { DealLedger } from './DealLedger';
import type { IDeed } from '../Deeds';
import { DeedKind, GiftKind } from '../Deeds';
import type { IGrudgeRule } from './Personas';

// Track L, L4: what a bot makes of how each player has treated it. Grudges only move its attention from one opponent to
// another: the engine still plays every move to win.

/** What a gift is worth, in the points of BotEvaluation, for each one given (for a heal, each point) */
const giftValues: Readonly<Record<GiftKind, number>> = {
    [GiftKind.Unit]: 4,
    [GiftKind.Credit]: 3,
    [GiftKind.Shield]: 3,
    [GiftKind.Experience]: 3,
    [GiftKind.Heal]: 1,
    [GiftKind.Card]: 2,
};

/** Points of ill feeling that double how much a player counts against the others */
const POINTS_TO_DOUBLE = 40;

/** As far as feelings go: an opponent never counts for much less or more than by what they have on the board */
const MIN_WEIGHT = 0.75;
const MAX_WEIGHT = 1.6;

/** What a deed cost the bot it was done to, in points: 0 for a gift */
export function harmOf(deed: IDeed): number {
    switch (deed.kind) {
        case DeedKind.Remove:
            return deed.unit.value;
        case DeedKind.BaseDamage:
            return deed.amount;
        default:
            return 0;
    }
}

/** What a gift was worth to the bot that got it, in points */
export function kindnessOf(deed: IDeed): number {
    return deed.kind === DeedKind.Gift ? giftValues[deed.gift] * (deed.amount ?? 1) : 0;
}

/** Base HP ahead of everyone else that makes a lead: a point or two is nobody's */
const LEAD_MARGIN = 3;

/** Whoever is well ahead of everyone else in base HP, the one who would win now: null when nobody is, and in a team game */
export function soleLeader(game: Game): Player | null {
    if (game.isTeamGame) {
        return null;
    }
    const view = new BotBoardView(game, game.getPlayers()[0]);
    const [first, second] = [...view.activePlayers].sort((a, b) => view.baseHp(b) - view.baseHp(a));
    return second && view.baseHp(first) - view.baseHp(second) >= LEAD_MARGIN ? first : null;
}

/** How ill a bot thinks of another player, in points: below 0 when they have done it more good than harm */
export function feelingTowards(other: Player, me: Player, deeds: readonly IDeed[], ledger: DealLedger | null, rule: IGrudgeRule): number {
    const { game } = me;
    const faded = (round: number) => rule.fade ** Math.max(0, game.roundNumber - round);
    let feeling = 0;
    for (const deed of deeds) {
        if (deed.by === other.id && deed.to === me.id) {
            feeling += (harmOf(deed) * rule.harm - kindnessOf(deed) * rule.kindness) * faded(deed.roundNumber);
        }
    }
    for (const { standing } of ledger?.brokenBy(other.id) ?? []) {
        const round = standing.breach.deed?.roundNumber ?? standing.breach.term.lastRound;
        feeling += rule.brokenDeal * (rule.forgivesBrokenDeals ? faded(round) : 1);
    }
    return feeling > 0 && soleLeader(game) === other ? feeling * rule.againstLeader : feeling;
}

/** How much each opponent counts for a bot that feels this way about them, against 1 as usual, by player id */
export function grudgeWeights(me: Player, deeds: readonly IDeed[], ledger: DealLedger | null, rule: IGrudgeRule): Map<string, number> {
    return new Map(me.opponents.map((opponent) => {
        const weight = 1 + feelingTowards(opponent, me, deeds, ledger, rule) / POINTS_TO_DOUBLE;
        return [opponent.id, Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, weight))];
    }));
}

/** The rounds a description goes back: this one and the last */
const ROUNDS_TOLD = 2;

/**
 * What each opponent has lately done to the bot and for it, a line each, in words: "P3 Ben: defeated your Rey and Yoda with
 * Single Reactor Ignition (this round)". Empty when nobody has done anything.
 */
export function describeTreatment(me: Player, deeds: readonly IDeed[], name: (player: Player) => string): string[] {
    const { game } = me;
    const when = (round: number) => (round === game.roundNumber ? 'this round' : 'last round');
    return me.opponents.map((opponent) => {
        const done = deeds.filter((deed) => deed.by === opponent.id && deed.to === me.id && deed.roundNumber > game.roundNumber - ROUNDS_TOLD);
        const parts: string[] = [];
        for (const round of [game.roundNumber, game.roundNumber - 1]) {
            const ofRound = done.filter((deed) => deed.roundNumber === round);
            parts.push(...summarizeDeeds(ofRound).map((text) => `${text} (${when(round)})`));
        }
        return parts.length > 0 ? `${name(opponent)}: ${parts.join('; ')}` : null;
    }).filter((line) => line !== null);
}

/** Deeds done to the bot, in words, those of one card together: "removed your Rey and Yoda with Single Reactor Ignition" */
export function summarizeDeeds(deeds: readonly IDeed[]): string[] {
    const parts: string[] = [];
    const removals = new Map<string, IDeed[]>();
    for (const deed of deeds.filter(({ kind }) => kind === DeedKind.Remove)) {
        const key = `${deed.actionNumber}|${deed.via ?? ''}`;
        removals.set(key, [...removals.get(key) ?? [], deed]);
    }
    for (const group of removals.values()) {
        const { via } = group[0];
        parts.push(`removed your ${list(group.map((deed) => deed.unit.title))}${via ? ` with ${via}` : ''}`);
    }

    const baseDamage = deeds.filter(({ kind }) => kind === DeedKind.BaseDamage).reduce((total, deed) => total + deed.amount, 0);
    if (baseDamage > 0) {
        parts.push(`dealt ${baseDamage} damage to your base`);
    }

    for (const deed of deeds.filter(({ kind }) => kind === DeedKind.Gift)) {
        parts.push(describeGift(deed));
    }
    return parts;
}

function describeGift(deed: IDeed): string {
    const { amount = 1, unit, via } = deed;
    const withCard = via ? ` with ${via}` : '';
    const onto = unit ? `your ${unit.title}` : 'you';
    switch (deed.gift) {
        case GiftKind.Heal:
            return `healed ${amount} damage from ${unit ? onto : 'your base'}${withCard}`;
        case GiftKind.Card:
            return `gave you ${counted(amount, 'card draw')}${withCard}`;
        case GiftKind.Unit:
            return `gave you ${counted(amount, 'token unit')}${withCard}`;
        case GiftKind.Credit:
            return `gave you ${counted(amount, 'Credit')}${withCard}`;
        case GiftKind.Shield:
            return `gave ${onto} ${counted(amount, 'Shield')}${withCard}`;
        case GiftKind.Experience:
            return `gave ${onto} ${counted(amount, 'Experience token')}${withCard}`;
    }
}

function counted(amount: number, thing: string): string {
    if (amount !== 1) {
        return `${amount} ${thing}s`;
    }
    return `${(/^[aeiou]/i).test(thing) ? 'an' : 'a'} ${thing}`;
}

export function list(items: readonly string[]): string {
    return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0] ?? '';
}
