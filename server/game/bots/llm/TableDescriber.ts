import type { Card } from '../../core/card/Card';
import type { ILeaderCard } from '../../core/card/propertyMixins/LeaderProperties';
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

    /** The numbers given so far, to go on from: by default a description starts its own */
    handles?: HandleBook;
}

export const DEFAULT_LOG_LINES = 20;
export const DEFAULT_CHAT_LINES = 12;

/**
 * Who has which number: `U4` is the same unit in every description that shares a book, and no other unit ever gets its
 * number. Without one, each description numbers the cards afresh.
 */
export class HandleBook {
    private readonly given = new Map<string, string>();
    private readonly last = new Map<string, number>();

    public handleOf(letter: string, card: Card): string {
        const key = `${letter} ${card.uuid}`;
        let handle = this.given.get(key);
        if (!handle) {
            const number = (this.last.get(letter) ?? 0) + 1;
            this.last.set(letter, number);
            handle = `${letter}${number}`;
            this.given.set(key, handle);
        }
        return handle;
    }
}

/**
 * The short names a description gives players (`P1`…, in seat order) and cards (`U1`… for units in play, `L1`… for
 * leaders not deployed, `H1`… for the bot's hand), so an answer can name exactly one of them. They hold for one
 * description only, unless the next goes on from the same {@link HandleBook}.
 */
export interface ITableHandles {
    players: ReadonlyMap<string, Player>;
    cards: ReadonlyMap<string, Card>;
}

/** What a description says of one player, leader, unit or hand card */
export interface ITableEntry {

    /** All that can change about it, on one line */
    line: string;

    /** Its card text and that of its upgrades, a line each */
    details: readonly string[];
}

export interface ITableDescription {
    text: string;
    handles: ITableHandles;

    /** The parts of the text, for telling what has changed ({@link describeChanges}) */
    parts: {

        /** The round, whose turn it is, the counters, and who leads */
        turn: readonly string[];

        /** By handle */
        entries: ReadonlyMap<string, ITableEntry>;

        /** The whole game log and chat so far, oldest first */
        log: readonly string[];
        chat: readonly string[];
    };

    /** The round a deal made now would be about (`roundAtHand`) */
    round: number;

    /**
     * The titles of the bot's own cards in its deck and among its resources that nobody at the table has seen or spoken of.
     * The description never lists them, but the model knows its deck from its guide: for checking what it says.
     */
    unseenTitles: readonly string[];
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
    const book = options.handles ?? new HandleBook();
    const entries = new Map<string, ITableEntry>();
    const enter = (handle: string, entry: ITableEntry, card?: Card) => {
        entries.set(handle, entry);
        if (card) {
            cards.set(handle, card);
        }
        return [entry.line, ...entry.details];
    };

    const turn = [...describeTurn(view, name), ...describeStanding(view, name)];
    const lines: string[] = [...turn, '', 'PLAYERS'];
    for (const player of players) {
        lines.push(...enter(playerHandles.get(player), describePlayer(view, player, name)));
        for (const leader of player.isEliminated ? [] : player.getAllDeckLeaders()) {
            if (leader.isDeployableLeader() && leader.deployed) {
                lines.push(`  leader ${fullTitle(leader)}: deployed (in play below)`);
                continue;
            }
            const handle = book.handleOf('L', leader);
            lines.push(...enter(handle, describeLeader(handle, leader), leader));
        }
    }

    lines.push('');
    lines.push('UNITS IN PLAY');
    for (const [arena, arenaName] of arenaNames) {
        const units = players.flatMap((player) => view.unitsOf(player).filter((unit) => unit.zoneName === arena));
        lines.push(`${arenaName}:${units.length === 0 ? ' (none)' : ''}`);
        for (const unit of units) {
            const handle = book.handleOf('U', unit);
            lines.push(...enter(handle, describeUnit(handle, unit, name), unit));
        }
    }

    lines.push('');
    lines.push('YOUR HAND (only you can see it)');
    if (me.hand.length === 0) {
        lines.push('  (empty)');
    }
    for (const card of me.hand) {
        const handle = book.handleOf('H', card);
        lines.push(...enter(handle, describeHandCard(view, handle, card), card));
    }

    const last = (all: readonly string[], count: number, none: string) => (all.length > 0 ? all.slice(-count).map((line) => `  ${line}`) : [`  ${none}`]);
    const log = gameLogLines(game);
    lines.push('', 'RECENTLY (game log, oldest first; what is above is how it stands after all of this)', ...last(log, options.logLines ?? DEFAULT_LOG_LINES, '(nothing yet)'));
    const chat = chatLines(game);
    lines.push('', 'TABLE CHAT (oldest first)', ...last(chat, options.chatLines ?? DEFAULT_CHAT_LINES, '(nobody has said anything)'));

    return {
        text: lines.join('\n'),
        parts: { turn, entries, log, chat },
        handles: {
            players: new Map([...playerHandles].map(([player, handle]) => [handle, player])),
            cards,
        },
        round: roundAtHand(game),
        unseenTitles: unseenTitles(me, [...cards].filter(([handle]) => !handle.startsWith('H')).map(([, card]) => card), chat),
    };
}

function unseenTitles(me: Player, onTable: readonly Card[], chat: readonly string[]): string[] {
    const hidden = [...me.drawDeck, ...me.resources].map((card) => card.title);
    const seen = new Set([...onTable, ...me.game.getPlayers().flatMap((player) => player.discard), ...me.hand].map((card) => card.title));
    const upgrades = onTable.flatMap((card) => (card.isUnit() ? card.upgrades.map((upgrade) => upgrade.title) : []));
    // a bot may share its name with one of its cards
    const said = [...chat, ...me.game.getPlayers().map((player) => player.name)].join('\n').toLowerCase();
    return [...new Set(hidden)].filter((title) => !seen.has(title) && !upgrades.includes(title) && !said.includes(title.toLowerCase()));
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

    if (phase === PhaseName.Regroup) {
        lines.push('Before the next action phase every exhausted card readies, and everyone may resource a card.');
    }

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

function describePlayer(view: BotBoardView, player: Player, name: (player: Player) => string): ITableEntry {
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
    const baseText = rulesText(base);
    return {
        line: `${who}${team}: ${facts.join(' · ')}`,
        details: baseText && !player.isEliminated ? [`  base text: ${baseText}`] : [],
    };
}

function describeLeader(handle: string, leader: ILeaderCard): ITableEntry {
    const state = leader.exhausted ? 'exhausted' : 'ready';
    const deploy = leader.isDeployableLeader() && !leader.canStillDeploy ? ', can no longer deploy' : '';
    return { line: `  ${handle} leader ${fullTitle(leader)} (${state}${deploy})`, details: [`      ${rulesText(leader)}`] };
}

/** A unit's power and the HP it has left, in words: a model takes the 2 of "2/3" for its HP */
export function describeStats(unit: IUnitCard): string {
    return `${unit.getPower()} power, ${unit.remainingHp} HP left${unit.damage > 0 ? ` (${unit.damage} damage)` : ''}`;
}

function describeUnit(handle: string, unit: IUnitCard, name: (player: Player) => string): ITableEntry {
    const facts: string[] = [describeStats(unit)];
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

    if (unit.owner !== unit.controller) {
        facts.push(`taken from ${name(unit.owner)}`);
    }

    const details: string[] = [];

    const text = rulesText(unit);
    if (text) {
        details.push(`      ${text}`);
    }
    for (const upgrade of unit.upgrades) {
        const upgradeText = upgrade.isTokenUpgrade() ? '' : rulesText(upgrade);
        if (upgradeText) {
            details.push(`      upgrade ${fullTitle(upgrade)}: ${upgradeText}`);
        }
    }
    return { line: `  ${handle} ${name(unit.controller)}'s ${fullTitle(unit)} — ${facts.join(' · ')}`, details };
}

function describeHandCard(view: BotBoardView, handle: string, card: Card): ITableEntry {
    const printedCost = view.costOf(card);
    const cost = view.effectiveCost(card);
    const costText = cost === printedCost ? `costs ${cost}` : `costs you ${cost} (${printedCost} + aspect penalty)`;
    const stats = card.isUnit() ? `, ${card.getPrintedPower()} power, ${card.getPrintedHp()} HP` : '';
    const arena = card.isUnit() && card.defaultArena === ZoneName.SpaceArena ? 'space' : 'ground';
    const kind = card.isUnit() ? `${arena} unit${stats}` : card.isEvent() ? 'event' : card.isUpgrade() ? 'upgrade' : card.type;
    const text = rulesText(card);
    return { line: `  ${handle} ${fullTitle(card)} — ${kind}, ${costText}`, details: text ? [`      ${text}`] : [] };
}

/**
 * What has changed at the table since an earlier description, for a model that has read that one: what happened, then each
 * player, unit and card as it is now where that is different. Both must share a {@link HandleBook}, and no undo may lie
 * between them. Empty when nothing has changed.
 */
export function describeChanges(before: ITableDescription, after: ITableDescription): string {
    const { entries } = after.parts;
    const changed = [...entries].flatMap(([handle, entry]) => {
        const known = before.parts.entries.get(handle);
        const details = entry.details.filter((detail) => !known?.details.includes(detail));
        const isNew = !known && handle.startsWith('H') ? ' (new in your hand)' : '';
        return known?.line === entry.line && details.length === 0 ? [] : [`${entry.line}${isNew}`, ...details];
    });
    const gone = [...before.handles.cards].filter(([handle]) => !entries.has(handle)).map(([handle, card]) => {
        switch (handle.charAt(0)) {
            case 'H':
                return `  ${handle} ${card.title} has left your hand.`;
            case 'L':
                return `  ${handle} ${card.title} is no longer beside its base${card.isUnit() ? ': it has deployed' : ''}.`;
            default:
                return `  ${handle} ${card.title} is no longer in play.`;
        }
    });
    const section = (title: string, lines: readonly string[]) => (lines.length > 0 ? [[title, ...lines].join('\n')] : []);
    return [
        ...section('SINCE THEN (game log, oldest first)', after.parts.log.slice(before.parts.log.length).map((line) => `  ${line}`)),
        ...section('CHANGED: THE TABLE NOW, AFTER ALL OF THAT', [...after.parts.turn.filter((line) => !before.parts.turn.includes(line)), ...changed, ...gone]),
        ...section('NEW IN THE CHAT', after.parts.chat.slice(before.parts.chat.length).map((line) => `  ${line}`)),
    ].join('\n\n');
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
