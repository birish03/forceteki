import type { IBotMoveEffect, IBotPicks } from '../game/bots/BotMoveWatch';
import { parsePartialSettings } from './PartialSettings';

// Twin Suns fork, roadmap phase 6 (clarity): the slow mode the host of a private Twin Suns lobby turns on, so that the
// people at the table can follow what the bots do. The bots wait longer before each click, and longer still after one
// that dealt damage or defeated something; and each client may show what a bot clicked (its picks), the damage dealt
// and what the action changed (numbers and marks), and what resolved in one click one step at a time (in order). It is
// a beta: each part is a switch the host can try on its own, until it settles into one switch.

/** The range of each number the host may set, inclusive */
export const SlowModeLimits = {

    /** How long a bot waits before each click */
    waitMs: { min: 0, max: 5000 },

    /** How much longer a bot waits after a click that dealt damage or defeated a card */
    pauseAfterDamageMs: { min: 0, max: 5000 },
} as const;

/** The slow mode's switches, as the host sets them */
const slowModeSwitches = ['enabled', 'botPicks', 'numbers', 'inOrder'] as const;

/** How long the client shows each step of what resolved in one click, with in order on; a bot waits for the steps */
export const InOrderStepMs = 600;

/** A lobby's slow mode, as its lobby state's `settings.slowMode` tells its players */
export interface ISlowModeSettings {
    enabled: boolean;

    /** How long a bot waits before each click */
    waitMs: number;

    /** How much longer a bot waits after a click that dealt damage or defeated a card */
    pauseAfterDamageMs: number;

    /** Everyone sees the cards a bot clicks while it takes its action: what it uses, attacks with, attacks and targets */
    botPicks: boolean;

    /** Damage floats up from what it hit, a defeated unit fades out, and what an action changed keeps a mark until the next */
    numbers: boolean;

    /** What resolved in one click shows one step at a time (damage and defeats, as they resolved) */
    inOrder: boolean;
}

/** A change to a lobby's slow mode, as the `updateSetting` command sends it: each field is optional */
export type SlowModeChange = Partial<ISlowModeSettings>;

/** What a lobby's slow mode is until its host changes it: off, with the beta's suggested values once turned on */
export function defaultSlowModeSettings(): ISlowModeSettings {
    return {
        enabled: false,
        waitMs: 1000,
        pauseAfterDamageMs: 750,
        botPicks: true,
        numbers: true,
        inOrder: true,
    };
}

/** An `updateSetting` value for the slow mode, or null if it is not one: an object with only known fields, each in range */
export function parseSlowModeChange(value: unknown): SlowModeChange | null {
    return parsePartialSettings<ISlowModeSettings>(value, slowModeSwitches, SlowModeLimits);
}

/**
 * How much longer than its usual wait a bot waits after a click, with the slow mode on: after one that dealt damage or
 * defeated a card, the pause after damage, and with in order on, as long again as the steps the client shows it in.
 */
export function slowModeExtraWaitMs(slowMode: ISlowModeSettings, effect: IBotMoveEffect): number {
    if (effect.damageSteps === 0) {
        return 0;
    }
    const steps = slowMode.inOrder ? (effect.damageSteps - 1) * InOrderStepMs : 0;
    return slowMode.pauseAfterDamageMs + steps;
}

/** What each client is told of the slow mode, in its game state's `clarity` */
export interface ISlowModeClientSettings {
    botPicks: boolean;
    numbers: boolean;
    inOrder: boolean;

    /** How long each step shows, with in order on */
    inOrderStepMs: number;
}

/** What a Twin Suns game's clients are told to show what happens at the table, in their game state as `clarity` */
export interface IClarityState {

    /** The game's action number: one more for each action a player takes */
    actionNumber: number;

    /** The slow mode, while its host has it on */
    slowMode: ISlowModeClientSettings | null;

    /** What the bot taking an action has clicked in it so far, while the slow mode shows bots' picks */
    botPicks: IBotPicks | null;
}

/** The `clarity` of a Twin Suns game's state: the slow mode (null when off) and the bot's picks it shows */
export function buildClarityState(actionNumber: number, slowMode: ISlowModeSettings | null, botPicks: IBotPicks | null): IClarityState {
    return {
        actionNumber,
        slowMode: slowMode
            ? { botPicks: slowMode.botPicks, numbers: slowMode.numbers, inOrder: slowMode.inOrder, inOrderStepMs: InOrderStepMs }
            : null,
        botPicks: slowMode?.botPicks ? botPicks : null,
    };
}
