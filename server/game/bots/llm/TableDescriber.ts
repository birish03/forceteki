import type { Card } from '../../core/card/Card';
import type { IUnitCard } from '../../core/card/propertyMixins/UnitProperties';
import { CardType, ClaimCounterType, PhaseName, ZoneName } from '../../core/Constants';
import type { Player } from '../../core/Player';
import type { BotBoardView } from '../BotBoardView';
import { roundAtHand } from '../BotBoardView';
import { chatLines, gameLogLines } from '../GameLogText';

// Track L (LLM bots): the table as an LLM bot reads it, in plain text. Built only from what the bot's BotBoardView shows,
// so the model never learns what the bot itself may not: no opponent's hand, no deck order, no face-down card.

/** How much of the game's history a description carries */
export interface ITableDescriberOptions {

    /** The last lines of the game log (default {@link DEFAULT_LOG_LINES}) */
    logLines?: number;

    /** The last lines of the players' chat (default {@link DEFAULT_CHAT_LINES}) */
    chatLines?: number;
}

export const DEFAULT_LOG_LINES = 20;
export const DEFAULT_CHAT_LINES = 12;

/**
 * The short names a description gives players (`P1`…, in seat order) and cards (`U1`… for units in play, `L1`… for
 * leaders not deployed, `H1`… for the bot's hand), so an answer can name exactly one of them. They hold for one
 * description only: the next may number differently.
 */
export interface ITableHandles {
    players: ReadonlyMap<string, Player>;
    cards: ReadonlyMap<string, Card>;
}

export interface ITableDescription {
    text: string;
    handles: ITableHandles;

    /** The round a deal made now would be about (`roundAtHand`) */
    round: number;
}

/** The counters' names as players say them */
const counterNames: Record<ClaimCounterType, string> = {
    [ClaimCounterType.Initiative]: 'Initiative',
    // eslint-disable-next-line forceteki/no-raw-token-text -- the Plan counter, not the trait
    [ClaimCounterType.Plan]: 'Plan',
    [ClaimCounterType.Blast]: 'Blast',
    [ClaimCounterType.Credit]: 'Credit',
    [ClaimCounterType.Restore]: 'Restore',
};

const arenaNames: [ZoneName, string][] = [[ZoneName.GroundArena, 'Ground arena'], [ZoneName.SpaceArena, 'Space arena']];

/**
 * Describes the table to the bot whose view it is: the round and who acts, the counters, who leads, each player in seat
 * order (base, resources, hand and deck sizes, Credit tokens, leaders), every unit in play with its stats, damage, upgrades
 * and card text, the bot's own hand with what each card costs it, and the end of the game log and the chat.
 */
export function describeTable(view: BotBoardView, options: ITableDescriberOptions = {}): ITableDescription {
    const { game, me } = view;
    const players = game.getPlayers();
    const playerHandles = new Map<Player, string>(players.map((player, index) => [player, `P${index + 1}`]));
    const cards = new Map<string, Card>();
    const name = (player: Player) => `${playerHandles.get(player)} ${player.name}`;

    const lines: string[] = [];
    lines.push(...describeTurn(view, name));
    lines.push(...describeStanding(view, name));
    lines.push('');
    lines.push('PLAYERS');
    let leaderNumber = 0;
    for (const player of players) {
        lines.push(...describePlayer(view, player, name, () => {
            leaderNumber++;
            return `L${leaderNumber}`;
        }, cards));
    }

    lines.push('');
    lines.push('UNITS IN PLAY');
    let unitNumber = 0;
    for (const [arena, arenaName] of arenaNames) {
        const units = players.flatMap((player) => view.unitsOf(player).filter((unit) => unit.zoneName === arena));
        lines.push(`${arenaName}:${units.length === 0 ? ' (none)' : ''}`);
        for (const unit of units) {
            unitNumber++;
            const handle = `U${unitNumber}`;
            cards.set(handle, unit);
            lines.push(...describeUnit(handle, unit, name));
        }
    }

    lines.push('');
    lines.push('YOUR HAND (only you can see it)');
    if (me.hand.length === 0) {
        lines.push('  (empty)');
    }
    me.hand.forEach((card, index) => {
        const handle = `H${index + 1}`;
        cards.set(handle, card);
        lines.push(...describeHandCard(view, handle, card));
    });

    const log = gameLogLines(game).slice(-(options.logLines ?? DEFAULT_LOG_LINES));
    lines.push('');
    lines.push('RECENTLY (game log, oldest first)');
    lines.push(...(log.length > 0 ? log.map((line) => `  ${line}`) : ['  (nothing yet)']));

    const chat = chatLines(game).slice(-(options.chatLines ?? DEFAULT_CHAT_LINES));
    lines.push('');
    lines.push('TABLE CHAT (oldest first)');
    lines.push(...(chat.length > 0 ? chat.map((line) => `  ${line}`) : ['  (nobody has said anything)']));

    return {
        text: lines.join('\n'),
        handles: {
            players: new Map([...playerHandles].map(([player, handle]) => [handle, player])),
            cards,
        },
        round: roundAtHand(game),
    };
}

/**
 * The card's rules text as printed, for the side it is on now, on one line (empty for a vanilla unit). Separate printed
 * lines (abilities, keywords, the options of a "Choose one") stay apart with " / ".
 */
export function rulesText(card: Card): string {
    const printed = card.printedText;
    let parts: (string | undefined)[];
    switch (card.type) {
        case CardType.Leader:
            parts = [printed.text, printed.epicAction, printed.deployBox && `Deployed as a unit: ${printed.deployBox}`];
            break;
        case CardType.NonTokenLeaderUnit:
        case CardType.TokenLeaderUnit:
            parts = [printed.deployBox];
            break;
        case CardType.LeaderUpgrade:
        case CardType.NonLeaderUnitUpgrade:
            parts = [printed.pilotText ?? printed.deployBox ?? printed.text];
            break;
        default:
            parts = [printed.text, printed.epicAction];
    }
    return parts.filter((part) => !!part).map(printedLines)
        .join(' ')
        .trim();
}

/** Printed text on one line, without the card data's markup: `<uq>` is the unique symbol, `<bullet>` wraps a list */
function printedLines(text: string): string {
    return text
        .replace(/<uq>(\s*\(unique\))?/g, 'unique')
        .replace(/<\/?[a-z]+>/g, '')
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter((line) => line.length > 0)
        .join(' / ')
        .replace(/: \/ /g, ': ');
}

function describeTurn(view: BotBoardView, name: (player: Player) => string): string[] {
    const { game } = view;
    const lines: string[] = [];
    const phase = game.currentPhase ?? 'setup';
    lines.push(`Round ${game.roundNumber}, ${phase} phase.${view.isTeamGame ? ' 2v2: teams of two.' : ' Free for all.'}`);

    const order = game.getRemainingPlayersInPlayerOrder();
    if (order.length > 0) {
        const initiative = game.initiativePlayer;
        lines.push(`Player order this round: ${order.map(name).join(' → ')}${initiative ? ` (${name(initiative)} has the initiative)` : ''}.`);
    }

    if (phase === PhaseName.Action && game.actionPhaseActivePlayer) {
        const acting = game.actionPhaseActivePlayer;
        lines.push(`Acting now: ${acting === view.me ? 'you' : name(acting)}.`);
        const passed = view.activePlayers.filter((player) => player.passedActionPhase);
        if (passed.length > 0) {
            lines.push(`Passed for the rest of this phase: ${passed.map(name).join(', ')}.`);
        }
    }

    if (game.claimCounterTypes.length > 0) {
        const counters = game.claimCounterTypes.map((counter) => {
            const claimer = game.getCounterClaimer(counter);
            return `${counterNames[counter]} (${claimer ? `claimed by ${name(claimer)}` : 'open'})`;
        });
        lines.push(`Counters this round: ${counters.join(', ')}.`);
    }

    if (view.gameEndsThisPhase) {
        lines.push('A player has been eliminated: the game ends when this phase ends, and the most base HP wins.');
    }
    return lines;
}

/**
 * Who leads, worked out for the model: every model of the L2 bake-off misread it from the players' own lines, taking the
 * biggest board for the lead. Nothing in a team game, which isn't won on base HP.
 */
function describeStanding(view: BotBoardView, name: (player: Player) => string): string[] {
    const standing = [...view.activePlayers].sort((a, b) => view.baseHp(b) - view.baseHp(a));
    if (view.isTeamGame || standing.length < 2) {
        return [];
    }

    const who = (player: Player) => (player === view.me ? 'you' : name(player));
    const leaders = standing.filter((player) => view.baseHp(player) === view.baseHp(standing[0]));
    if (leaders.length === standing.length) {
        return [`Standing: every base is level at ${view.baseHp(standing[0])} HP, so nobody leads.`];
    }
    const result = leaders.length === 1 ? `${who(leaders[0])} would win` : `${leaders.map(who).join(' and ')} would share the win`;
    return [`Standing, most base HP first: ${standing.map((player) => `${who(player)} ${view.baseHp(player)}`).join(', ')}. If the game ended now, ${result}.`];
}

function describePlayer(
    view: BotBoardView,
    player: Player,
    name: (player: Player) => string,
    nextLeaderHandle: () => string,
    cards: Map<string, Card>
): string[] {
    const isMe = player === view.me;
    const facts: string[] = [];
    const base = player.base;
    if (player.isEliminated) {
        facts.push('ELIMINATED');
    } else if (player.baseDefeated) {
        facts.push(`base ${base.title} DEFEATED (still plays)`);
    } else {
        facts.push(`base ${base.title} ${view.baseHp(player)}/${base.getHp()} HP`);
    }
    if (!player.isEliminated) {
        facts.push(`resources ${player.readyResourceCount} ready of ${player.resources.length}`);
        facts.push(`hand ${player.hand.length} cards`);
        facts.push(`deck ${player.deckZone.count}`);
        facts.push(`discard ${player.discard.length}`);
        if (player.creditTokenCount > 0) {
            facts.push(`${player.creditTokenCount} Credit token${player.creditTokenCount === 1 ? '' : 's'}`);
        }
    }

    const who = isMe ? `${name(player)} (YOU)` : name(player);
    const team = view.isTeamGame
        ? ` [team: ${player.team.map((teammate) => (teammate === view.me ? 'you' : name(teammate))).join(' + ')}]`
        : '';
    const lines = [`${who}${team}: ${facts.join(' · ')}`];

    const baseText = rulesText(base);
    if (baseText && !player.isEliminated) {
        lines.push(`  base text: ${baseText}`);
    }

    if (!player.isEliminated) {
        for (const leader of player.getAllDeckLeaders()) {
            if (leader.isDeployableLeader() && leader.deployed) {
                lines.push(`  leader ${fullTitle(leader)}: deployed (in play below)`);
                continue;
            }
            const handle = nextLeaderHandle();
            cards.set(handle, leader);
            const state = leader.exhausted ? 'exhausted' : 'ready';
            const deploy = leader.isDeployableLeader() && !leader.canStillDeploy ? ', can no longer deploy' : '';
            lines.push(`  ${handle} leader ${fullTitle(leader)} (${state}${deploy}): ${rulesText(leader)}`);
        }
    }
    return lines;
}

function describeUnit(handle: string, unit: IUnitCard, name: (player: Player) => string): string[] {
    const facts: string[] = [`${unit.getPower()}/${unit.getHp()}`];
    if (unit.damage > 0) {
        facts.push(`${unit.damage} damage (${unit.remainingHp} HP left)`);
    }
    facts.push(unit.exhausted ? 'exhausted' : 'ready');
    if (unit.isLeaderUnit()) {
        facts.push('leader unit');
    }
    if (unit.isTokenUnit()) {
        facts.push('token');
    }

    const keywords = keywordList(unit);
    if (keywords) {
        facts.push(keywords);
    }

    const upgrades = unit.upgrades.map((upgrade) => (upgrade.isTokenUpgrade() ? upgrade.title : fullTitle(upgrade)));
    if (upgrades.length > 0) {
        facts.push(`upgrades: ${countedList(upgrades)}`);
    }

    const captured = unit.capturedUnits?.length ?? 0;
    if (captured > 0) {
        facts.push(`guarding ${captured} captured unit${captured === 1 ? '' : 's'}`);
    }

    const controller = unit.controller;
    const owner = unit.owner !== controller ? `, owned by ${name(unit.owner)}` : '';
    const lines = [`  ${handle} ${name(controller)}'s ${fullTitle(unit)}${owner} — ${facts.join(' · ')}`];

    const text = rulesText(unit);
    if (text) {
        lines.push(`      ${text}`);
    }
    for (const upgrade of unit.upgrades) {
        const upgradeText = upgrade.isTokenUpgrade() ? '' : rulesText(upgrade);
        if (upgradeText) {
            lines.push(`      upgrade ${fullTitle(upgrade)}: ${upgradeText}`);
        }
    }
    return lines;
}

function describeHandCard(view: BotBoardView, handle: string, card: Card): string[] {
    const printedCost = view.costOf(card);
    const cost = view.effectiveCost(card);
    const costText = cost === printedCost ? `costs ${cost}` : `costs you ${cost} (${printedCost} + aspect penalty)`;
    const stats = card.isUnit() ? ` ${card.getPrintedPower()}/${card.getPrintedHp()}` : '';
    const arena = card.isUnit() && card.defaultArena === ZoneName.SpaceArena ? 'space' : 'ground';
    const kind = card.isUnit() ? `${arena} unit${stats}` : card.isEvent() ? 'event' : card.isUpgrade() ? 'upgrade' : card.type;
    const text = rulesText(card);
    return [`  ${handle} ${fullTitle(card)} — ${kind}, ${costText}${text ? `: ${text}` : ''}`];
}

function fullTitle(card: Card): string {
    return card.subtitle ? `${card.title}, ${card.subtitle}` : card.title;
}

/** The unit's keywords now, as players write them: "Sentinel, Raid 2" */
function keywordList(unit: IUnitCard): string {
    const seen = new Set<string>();
    for (const keyword of unit.keywords) {
        if (keyword.isBlank) {
            continue;
        }
        const keywordName = keyword.name.charAt(0).toUpperCase() + keyword.name.slice(1);
        seen.add(keyword.hasNumericValue() ? `${keywordName} ${keyword.value}` : keywordName);
    }
    return [...seen].join(', ');
}

/** "Shield, Experience ×2" */
function countedList(items: string[]): string {
    const counts = new Map<string, number>();
    for (const item of items) {
        counts.set(item, (counts.get(item) ?? 0) + 1);
    }
    return [...counts].map(([item, count]) => (count > 1 ? `${item} ×${count}` : item)).join(', ');
}
