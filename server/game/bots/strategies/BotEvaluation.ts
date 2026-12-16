import type { Card } from '../../core/card/Card';
import type { IDeployableLeaderCard } from '../../core/card/LeaderUnitCard';
import type { IUnitCard } from '../../core/card/propertyMixins/UnitProperties';
import type { Player } from '../../core/Player';
import { KeywordName } from '../../core/Constants';
import type { BotBoardView } from '../BotBoardView';
import { LOW_BASE_HP } from '../BotBoardView';

// Rules of thumb for weighing cards and trades (roadmap Track B, milestone B2). Values are in "points", roughly one point
// per point of base damage: in Twin Suns the most base HP at the end wins (CR 12.7.1), so base damage is the currency.

/** Base HP the player who eliminates someone heals (CR 12.6.2) */
export const ELIMINATION_HEAL = 5;

/**
 * What a unit in play is worth: mostly its power, which it can deal to a base every round it lives, then its HP and
 * keywords. A 3/3 is worth about 9 points.
 */
export function unitValue(unit: IUnitCard): number {
    let value = Math.max(0, unit.getPower()) * 2 + Math.max(0, unit.remainingHp);
    if (unit.hasShield()) {
        value += 2;
    }
    if (unit.isLeaderUnit()) {
        value += 3;
    }
    for (const keyword of [KeywordName.Sentinel, KeywordName.Overwhelm, KeywordName.Saboteur, KeywordName.Grit]) {
        if (unit.hasSomeKeyword(keyword)) {
            value += 1;
        }
    }
    value += unit.getNumericKeywordTotal(KeywordName.Raid) ?? 0;
    value += unit.getNumericKeywordTotal(KeywordName.Restore) ?? 0;
    return value;
}

/** What a leader that hasn't deployed would be worth once it does, by {@link unitValue}'s measure of its printed stats */
export function leaderUnitValue(leader: IDeployableLeaderCard): number {
    return Math.max(0, leader.getPrintedPower()) * 2 + Math.max(0, leader.getPrintedHp()) + 3;
}

/** What any visible card is worth: a unit in play by {@link unitValue}, anything else by its cost */
export function cardValue(card: Card, view: BotBoardView): number {
    if (card.isUnit() && view.isInArena(card)) {
        return unitValue(card);
    }
    if (card.isBase()) {
        return 0;
    }
    return view.costOf(card) * 2;
}

/** The power a unit attacks with: its power plus Raid */
export function attackPower(attacker: IUnitCard): number {
    return Math.max(0, attacker.getPower()) + (attacker.getNumericKeywordTotal(KeywordName.Raid) ?? 0);
}

export interface IAttackJudgement {

    /** Points the attack gains, after what the attacker would lose */
    gain: number;

    /** The attack defeats the defending unit, or destroys the base */
    defeatsTarget: boolean;

    /** The defender strikes back hard enough to defeat the attacker */
    attackerDies: boolean;
}

/**
 * How much weight damage to an opponent's base carries. The first elimination ends the game when that phase ends, most
 * base HP winning (CR 12.7.1), so: a bot that is behind goes after whoever is winning and the players ahead of it, and
 * leaves a low player alone (finishing them would end the game while it is behind); a bot that is ahead presses the
 * lowest player, to bring the end closer while it is on top.
 */
export function baseDamageWeight(opponent: Player, view: BotBoardView): number {
    if (view.isTeamGame) {
        return teamBaseDamageWeight(opponent, view);
    }
    const mine = view.baseHp(view.me);
    const theirs = view.baseHp(opponent);
    const lowest = view.opponents.reduce((low, next) => (view.baseHp(next) < view.baseHp(low) ? next : low));
    const ahead = mine > view.highestBaseHp(view.opponents);

    let weight = 1;
    if (ahead) {
        if (opponent === lowest) {
            weight += 0.5;
        }
        if (opponent === view.leadingOpponent) {
            weight += 0.2;
        }
        return weight;
    }

    if (opponent === view.leadingOpponent) {
        weight += 0.4;
    }
    if (theirs >= mine) {
        weight += view.nearEnd ? 0.5 : 0.2;
    }
    if (opponent === lowest && theirs <= LOW_BASE_HP * 2 && !view.gameEndsThisPhase) {
        weight -= 0.4;
    }
    return weight;
}

/**
 * 2v2 Twin Suns (RULES.md T9, T10): a team is out once both its bases are defeated, and whoever defeats a base heals 5.
 * There is no race for base HP, so the bot goes after the enemy base closest to falling. A defeated base takes no damage.
 */
function teamBaseDamageWeight(opponent: Player, view: BotBoardView): number {
    if (!view.hasStandingBase(opponent)) {
        return 0;
    }
    return view.baseHp(opponent) <= view.lowestStandingBaseHp(view.opponents) ? 1.5 : 1;
}

/**
 * What eliminating `victim` is worth to the bot (Twin Suns, CR 12.6.2 and 12.7.1): it heals 5 and the game ends when
 * the phase ends, most base HP winning. Good when that leaves the bot on top, bad when it would hand the win to
 * someone well ahead. In 2v2, what defeating the victim's base is worth: the win if it is the last enemy base standing,
 * otherwise half the way there and a heal of 5.
 */
export function eliminationValue(victim: Player, view: BotBoardView): number {
    if (view.isTeamGame) {
        const othersStanding = view.opponents.filter((opponent) => opponent !== victim && view.hasStandingBase(opponent));
        return othersStanding.length === 0 ? 100 : 30;
    }
    const rivals = view.opponents.filter((opponent) => opponent !== victim);
    if (rivals.length === 0) {
        return 100;
    }
    const mine = view.baseHp(view.me) + ELIMINATION_HEAL;
    const bestRival = view.highestBaseHp(rivals);
    if (view.gameEndsThisPhase || mine >= bestRival) {
        return 40;
    }
    // close behind: the heal may still be enough, and someone will finish them anyway
    return mine + ELIMINATION_HEAL >= bestRival ? 10 : -15;
}

/** What dealing `damage` to an opponent's base is worth, including eliminating them */
export function baseDamageValue(opponent: Player, damage: number, view: BotBoardView): number {
    const remaining = view.baseHp(opponent);
    const value = Math.min(damage, remaining) * baseDamageWeight(opponent, view);
    return damage >= remaining ? value + eliminationValue(opponent, view) : value;
}

/**
 * Weighs an attack by `attacker` on `target` (an enemy unit or an opponent's base): what it destroys against what it
 * loses. Damage that doesn't defeat a unit still counts a little, since damage stays on units.
 */
export function judgeAttack(attacker: IUnitCard, target: Card, view: BotBoardView): IAttackJudgement {
    const power = attackPower(attacker);

    if (target.isBase()) {
        const opponent = target.controller;
        return {
            gain: view.me.isFriendlyTo(opponent) ? -100 : baseDamageValue(opponent, power, view),
            defeatsTarget: power >= view.baseHp(opponent),
            attackerDies: false,
        };
    }
    if (!target.isUnit()) {
        return { gain: 0, defeatsTarget: false, attackerDies: false };
    }

    const shieldBlocks = target.hasShield() && !attacker.hasSomeKeyword(KeywordName.Saboteur);
    const defeatsTarget = !shieldBlocks && power >= target.remainingHp;
    const strikeBack = Math.max(0, target.getPower());
    const attackerDies = !attacker.hasShield() && strikeBack > 0 && strikeBack >= attacker.remainingHp;

    let gain: number;
    if (defeatsTarget) {
        gain = threatValue(target, view);
        if (attacker.hasSomeKeyword(KeywordName.Overwhelm)) {
            gain += baseDamageValue(target.controller, power - target.remainingHp, view);
        }
    } else {
        gain = shieldBlocks ? 2 : Math.min(power, target.remainingHp) * 0.5;
    }
    if (attackerDies) {
        gain -= unitValue(attacker);
    }
    return { gain, defeatsTarget, attackerDies };
}

/**
 * What defeating an enemy unit is worth: its value, and more when the end is near and the bot has the lowest base,
 * because then every enemy unit that can attack is a threat to the bot's own base (don't be the lowest base when the
 * game is about to end).
 */
export function threatValue(unit: IUnitCard, view: BotBoardView): number {
    const value = unitValue(unit);
    if (view.nearEnd && view.amLowest) {
        return value + Math.max(0, unit.getPower()) * 1.5;
    }
    return value;
}

/** Whether an effect helps or hurts the cards it is used on */
export enum EffectPolarity {
    Harmful = 'harmful',
    Beneficial = 'beneficial',
    Unknown = 'unknown',
}

/** What kind of effect a prompt describes, for weighing each card it could be used on */
export enum EffectKind {
    Damage = 'damage',
    Defeat = 'defeat',
    Exhaust = 'exhaust',
    Heal = 'heal',
    Ready = 'ready',
    Boost = 'boost',
    Discard = 'discard',
    Play = 'play',
    Attack = 'attack',

    /** "A friendly unit deals damage to an enemy unit": the bot's own unit is the source, an enemy unit the target */
    Fight = 'fight',
    Other = 'other',
}

interface IEffectWords {
    pattern: RegExp;
    polarity: EffectPolarity;
    kind: EffectKind;
}

// read from the start of an ability's text: whichever of these comes first says what the ability does to its target
const EFFECT_WORDS: IEffectWords[] = [
    { pattern: /\battack with\b/i, polarity: EffectPolarity.Beneficial, kind: EffectKind.Attack },
    // "a friendly unit deals damage ...": the chosen unit is where the damage comes from, not where it goes (the same
    // text is often shown again to choose the unit it is dealt to)
    { pattern: /\bfriendly unit\b(?=[^]*\bdeals\b)/i, polarity: EffectPolarity.Unknown, kind: EffectKind.Fight },
    { pattern: /\bweakness\b/i, polarity: EffectPolarity.Harmful, kind: EffectKind.Defeat },
    { pattern: /(?<=\bgive\b[^.]*)\b(sentinel|advantage)\b/i, polarity: EffectPolarity.Beneficial, kind: EffectKind.Boost },
    { pattern: /\bdraws?\b/i, polarity: EffectPolarity.Beneficial, kind: EffectKind.Other },
    // "while that unit is defending, the attacker gets +4/+0": a drawback for the unit chosen
    { pattern: /\bwhile (that|it|this|the chosen) unit is defending\b/i, polarity: EffectPolarity.Harmful, kind: EffectKind.Other },
    { pattern: /\bheal/i, polarity: EffectPolarity.Beneficial, kind: EffectKind.Heal },
    { pattern: /\bshield/i, polarity: EffectPolarity.Beneficial, kind: EffectKind.Boost },
    { pattern: /\bexperience/i, polarity: EffectPolarity.Beneficial, kind: EffectKind.Boost },
    { pattern: /\bready\b/i, polarity: EffectPolarity.Beneficial, kind: EffectKind.Ready },
    { pattern: /\+\d+\/\+\d+|\bgets? \+|\bgains?\b/i, polarity: EffectPolarity.Beneficial, kind: EffectKind.Boost },
    { pattern: /\battach\b/i, polarity: EffectPolarity.Beneficial, kind: EffectKind.Boost },
    // playing a card, not "in play" or "enters play"
    { pattern: /(?<!\b(in|into|enters?|entered|leaves?|left|from) )\bplay\b/i, polarity: EffectPolarity.Beneficial, kind: EffectKind.Play },
    { pattern: /\bdeal\b|\bdamage\b/i, polarity: EffectPolarity.Harmful, kind: EffectKind.Damage },
    { pattern: /\bdefeat|\bcapture|\btake control|\breturn\b[^.]*\bto (its|their) owner'?s hand/i, polarity: EffectPolarity.Harmful, kind: EffectKind.Defeat },
    { pattern: /\bexhaust/i, polarity: EffectPolarity.Harmful, kind: EffectKind.Exhaust },
    { pattern: /\bdiscard|\bbottom of|\bresource\b/i, polarity: EffectPolarity.Harmful, kind: EffectKind.Discard },
    { pattern: /-\d+\/-\d+|\bgets? -\d|\bloses?\b|can't (attack|ready)/i, polarity: EffectPolarity.Harmful, kind: EffectKind.Defeat },
];

export interface IEffectReading {
    polarity: EffectPolarity;
    kind: EffectKind;

    /** The amount the text names ("Deal 3 damage", "Heal 2 damage"), if any */
    amount: number | null;
}

/** Reads what an ability's text does to the card it is used on, from the words a player sees in the prompt */
export function readEffect(text: string): IEffectReading {
    let earliest: IEffectWords | null = null;
    let earliestIndex = Number.POSITIVE_INFINITY;
    for (const words of EFFECT_WORDS) {
        const index = text.search(words.pattern);
        if (index >= 0 && index < earliestIndex) {
            earliest = words;
            earliestIndex = index;
        }
    }
    const amountMatch = (/(\d+) (damage|indirect damage)/i).exec(text);
    return {
        polarity: earliest?.polarity ?? EffectPolarity.Unknown,
        kind: earliest?.kind ?? EffectKind.Other,
        amount: amountMatch ? Number(amountMatch[1]) : null,
    };
}

/** How many players a prompt asks for ("Choose 2 players. They each draw a card"): null when it names no number */
export function playersAskedFor(text: string): number | null {
    const count = (/\bchoose (\d+) players\b/i).exec(text);
    return count ? Number(count[1]) : null;
}

/**
 * Whether a prompt is the game asking a player to confirm an ability or event it says will have no effect ("Use it
 * anyway", "Play anyway"): a bot always backs out there, as using it would only spend the card or its cost
 */
export function asksToConfirmNoEffect(text: string): boolean {
    return (/will have no effect/i).test(text);
}

/** Whether an ability's text has its own player damage their own base, which in Twin Suns is points lost (e.g. Satine Kryze's leader ability) */
export function harmsOwnBase(text: string): boolean {
    return (/\bdeal\b[^.]*\bdamage to your base\b/i).test(text);
}

/** When in a game a player is, by how many resources they have, for choosing what to resource */
export enum GameStage {

    /** The setup and the first two rounds: up to 3 resources */
    Early = 'early',

    /** 4 to 6 resources */
    Mid = 'mid',

    /** 7 resources or more */
    Late = 'late',
}

export function gameStageOf(resources: number): GameStage {
    if (resources <= 3) {
        return GameStage.Early;
    }
    return resources <= 6 ? GameStage.Mid : GameStage.Late;
}

/** A card this dear is a resource early on: it can't be played for several rounds */
const BIG_CARD_COST = 6;

/** With this many units of its own in play, the bot can spare units for resources and keeps its events and upgrades for them */
const MANY_UNITS = 3;

/** With this few units of its own in play, the bot keeps its units to put on the board */
const FEW_UNITS = 1;

/**
 * How much the bot would rather resource a card from its hand than keep it, the way a player chooses (TRACK-B-BOTS.md,
 * "How a player resources"): the higher, the sooner it goes.
 * - Early, the cards it can't play for several rounds (cost 6 or more); failing those, events and upgrades. Units are
 *   what the first rounds need.
 * - Mid game, with many units in play, units, keeping the events and upgrades those units can use; with few or none,
 *   events and upgrades, keeping units to put on the board. Either way, sooner what is still out of reach.
 * - Late, the little cards, keeping the big units; but with no units in play, what it couldn't play in the coming
 *   round, so that it has something to play rather than nothing.
 */
export function resourcePreference(card: Card, view: BotBoardView): number {
    const cost = view.effectiveCost(card);
    const resources = view.me.resources.length;
    const isUnit = card.isUnit();
    const unitsInPlay = view.unitsOf(view.me).length;

    switch (gameStageOf(resources)) {
        case GameStage.Early:
            if (cost >= BIG_CARD_COST) {
                return 100 + cost;
            }
            return (isUnit ? 20 : 60) + cost;
        case GameStage.Mid: {
            const outOfReach = Math.max(0, cost - (resources + 2));
            let spare = true;
            if (unitsInPlay >= MANY_UNITS) {
                spare = isUnit;
            } else if (unitsInPlay <= FEW_UNITS) {
                spare = !isUnit;
            }
            return (spare ? 60 : 20) + 10 * outOfReach;
        }
        case GameStage.Late:
            // the card resourced now is not there to pay with: next round there is one more resource than now
            if (unitsInPlay === 0 && cost > resources + 1) {
                return 100 + cost;
            }
            return (isUnit ? 50 : 45) - cost;
    }
}

/** How much the bot would like to keep a card in its hand rather than resource or discard it: more for what it can play soon */
export function keepValue(card: Card, view: BotBoardView): number {
    const cost = view.costOf(card);
    const effectiveCost = view.effectiveCost(card);
    const resources = view.me.resources.length;
    if (effectiveCost <= resources + 1) {
        return 10 + cost;
    }
    // too dear for now: the further out of reach, the more it is worth as a resource instead
    return 8 - (effectiveCost - resources);
}
