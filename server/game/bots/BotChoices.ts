import type { Player } from '../core/Player';
import { GameCommand } from '../../gamenode/SocketCommands';
import { DisplayCardSelectionState } from '../core/gameSteps/PromptInterfaces';
import type { IButton, IDistributeAmongTargetsPromptData } from '../core/gameSteps/PromptInterfaces';

/** What kind of answer a choice gives to the bot's current prompt */
export enum BotChoiceKind {
    Button = 'button',
    Card = 'card',
    DisplayCard = 'displayCard',
    PerCardButton = 'perCardButton',
    ListOption = 'listOption',
    Number = 'number',
    Distribution = 'distribution',
}

/**
 * A message the bot sends to the game, exactly as a player's browser sends it on the `game` socket event: the command
 * and its arguments (forceteki-client sends the same arrays; see `sendGameMessage` there and the control captures in
 * test/stateCaptures/controls). A bot can therefore only do what a player could.
 */
export interface IBotCommand {
    command: GameCommand;
    args: unknown[];
}

/** One legal answer to the bot's current prompt */
export interface IBotChoice {
    kind: BotChoiceKind;

    /** For logs and for strategies: a button's text, a card's title, an option */
    label: string;
    command: IBotCommand;

    /** The card this choice clicks, if any (a card on the board or in a card display) */
    cardUuid?: string;

    /** A button that backs out of what the bot is doing (Cancel), which a strategy should only use when stuck */
    isCancel?: boolean;

    /** A button that finishes a multi-step choice (Done) */
    isDone?: boolean;

    /** In a menu whose choices are toggled before Done (e.g. "Choose 2 players"), whether this choice is selected */
    selected?: boolean;
}

/** A random number from 0 (inclusive) to 1, for choices that need one (how to split a distribution) */
export type RandomSource = () => number;

/**
 * Every legal answer to `player`'s current prompt, read from the same prompt state a player's browser is sent. Empty
 * when the player has nothing to do (they are waiting for someone else).
 */
export function listBotChoices(player: Player, random: RandomSource): IBotChoice[] {
    const prompt = player.currentPrompt();
    const promptUuid = prompt.promptUuid;
    const choices: IBotChoice[] = [];
    const buttons = (prompt.buttons ?? []) as (IButton & { uuid?: string; passArg?: string })[];
    // a menu whose choices are toggled, then submitted with Done (whose arg is its index there, not 'done')
    const isToggleMenu = buttons.some((button) => button.selected !== undefined);

    for (const button of buttons) {
        const command = (button.command ?? GameCommand.MenuButton) as GameCommand;
        // a distribution's Done button is sent with the split in place of its arg (the client fills it in), which the
        // distribution choice below does
        if (button.disabled || command === GameCommand.StatefulPromptResults) {
            continue;
        }
        const arg = String(button.arg ?? '').toLowerCase();
        choices.push({
            kind: BotChoiceKind.Button,
            label: String(button.text),
            command: { command, args: [button.arg, button.uuid ?? promptUuid] },
            isCancel: arg === 'cancel',
            isDone: arg === 'done' || (isToggleMenu && button.text === 'Done'),
            ...(button.selected !== undefined && { selected: button.selected }),
        });
        if (button.passArg) {
            choices.push({
                kind: BotChoiceKind.Button,
                label: `${button.text} (pass)`,
                command: { command, args: [button.passArg, button.uuid ?? promptUuid] },
            });
        }
    }

    // a distribution is answered as a whole (below); its targets are not clicked one by one
    if (!prompt.distributeAmongTargets) {
        for (const card of player.promptState.selectableCards) {
            choices.push({
                kind: BotChoiceKind.Card,
                label: card.title,
                command: { command: GameCommand.CardClicked, args: [card.uuid] },
                cardUuid: card.uuid,
            });
        }
    }

    const perCardButtons = prompt.perCardButtons ?? [];
    for (const displayCard of prompt.displayCards ?? []) {
        if (perCardButtons.length > 0) {
            for (const button of perCardButtons) {
                if (!button.disabled) {
                    choices.push({
                        kind: BotChoiceKind.PerCardButton,
                        label: `${button.text}: ${displayCard.internalName}`,
                        command: { command: GameCommand.PerCardMenuButton, args: [button.arg, displayCard.cardUuid, promptUuid] },
                        cardUuid: displayCard.cardUuid,
                    });
                }
            }
        } else if (displayCard.selectionState === DisplayCardSelectionState.Selectable || displayCard.selectionState === DisplayCardSelectionState.Selected) {
            choices.push({
                kind: BotChoiceKind.DisplayCard,
                label: displayCard.internalName,
                command: { command: GameCommand.MenuButton, args: [displayCard.cardUuid, promptUuid] },
                cardUuid: displayCard.cardUuid,
            });
        }
    }

    for (const option of prompt.dropdownListOptions ?? []) {
        choices.push({
            kind: BotChoiceKind.ListOption,
            label: option,
            command: { command: GameCommand.MenuButton, args: [option, promptUuid] },
        });
    }

    if (prompt.selectNumber) {
        for (let value = prompt.selectNumber.min; value <= prompt.selectNumber.max; value++) {
            choices.push({
                kind: BotChoiceKind.Number,
                label: String(value),
                command: { command: GameCommand.MenuButton, args: [value, promptUuid] },
            });
        }
    }

    if (prompt.distributeAmongTargets) {
        choices.push(randomDistribution(player, prompt.distributeAmongTargets, promptUuid, random));
    }

    return choices;
}

/**
 * A legal way to split a distribution prompt's amount (damage, healing, tokens) among its targets, chosen at random: the
 * whole amount unless less is allowed, spread over up to `maxTargets` of the selectable cards. Indirect damage puts no
 * more on a unit than its remaining HP (the rest goes to other targets, such as a base).
 */
function randomDistribution(player: Player, prompt: IDistributeAmongTargetsPromptData, promptUuid: string, random: RandomSource): IBotChoice {
    const pool = [...player.promptState.selectableCards];
    const maxTargets = Math.min(prompt.maxTargets ?? pool.length, pool.length);
    const capacity = (card: (typeof pool)[number]) => (prompt.isIndirectDamage && card.isUnit() ? card.remainingHp : Number.POSITIVE_INFINITY);
    const takeTarget = () => pool.splice(Math.floor(random() * pool.length), 1)[0];

    const chosenTargets: typeof pool = [];
    while (chosenTargets.length < maxTargets && pool.length > 0 && (chosenTargets.length === 0 || random() < 0.5)) {
        chosenTargets.push(takeTarget());
    }

    const amounts = new Map<string, number>();
    const total = prompt.canDistributeLess ? Math.floor(random() * (prompt.amount + 1)) : prompt.amount;
    let placed = 0;
    while (placed < total) {
        const open = chosenTargets.filter((target) => (amounts.get(target.uuid) ?? 0) < capacity(target));
        if (open.length === 0 && chosenTargets.length < maxTargets && pool.length > 0) {
            chosenTargets.push(takeTarget());
            continue;
        }
        if (open.length === 0) {
            break;
        }
        const target = open[Math.floor(random() * open.length)];
        amounts.set(target.uuid, (amounts.get(target.uuid) ?? 0) + 1);
        placed++;
    }

    return distributionChoice(prompt, promptUuid, amounts);
}

function distributionChoice(prompt: IDistributeAmongTargetsPromptData, promptUuid: string, amounts: Map<string, number>): IBotChoice {
    const valueDistribution = [...amounts].map(([uuid, amount]) => ({ uuid, amount }));
    const placed = valueDistribution.reduce((total, entry) => total + entry.amount, 0);
    return {
        kind: BotChoiceKind.Distribution,
        label: `distribute ${placed} among ${valueDistribution.length}`,
        command: { command: GameCommand.StatefulPromptResults, args: [{ type: prompt.type, valueDistribution }, promptUuid] },
    };
}

/**
 * The answer to `player`'s distribution prompt that splits it as a strategy planned (`amounts`: how much on each card,
 * by uuid), or null if that split isn't legal: a card that isn't a target, more targets than allowed, the wrong total,
 * or indirect damage over a unit's HP. A strategy that plans its own split still only sends a legal answer.
 */
export function plannedDistributionChoice(player: Player, amounts: Map<string, number>): IBotChoice | null {
    const prompt = player.currentPrompt();
    const distribution = prompt.distributeAmongTargets;
    if (!distribution) {
        return null;
    }

    const targets = new Map(player.promptState.selectableCards.map((card) => [card.uuid, card]));
    const placed = new Map([...amounts].filter(([, amount]) => amount > 0));
    const total = [...placed.values()].reduce((sum, amount) => sum + amount, 0);

    const legal =
        [...placed.keys()].every((uuid) => targets.has(uuid)) &&
        placed.size <= (distribution.maxTargets ?? targets.size) &&
        (distribution.canDistributeLess ? total <= distribution.amount : total === distribution.amount) &&
        (placed.size > 0 || distribution.canChooseNoTargets) &&
        (!distribution.isIndirectDamage || [...placed].every(([uuid, amount]) => {
            const card = targets.get(uuid);
            return !card.isUnit() || amount <= card.remainingHp;
        }));

    return legal ? distributionChoice(distribution, prompt.promptUuid, placed) : null;
}
