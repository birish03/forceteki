/* eslint-disable forceteki/no-raw-token-text -- prose for a language model to read, never ability text the client renders */
import type { IUnitCard } from '../../core/card/propertyMixins/UnitProperties';
import { PhaseName } from '../../core/Constants';
import type { Player } from '../../core/Player';
import { BotBoardView } from '../BotBoardView';
import { attackPower, judgeAttack, unitValue } from '../strategies/BotEvaluation';
import { list } from './Grudges';
import type { ITableDescription } from './TableDescriber';
import { describeStats } from './TableDescriber';

// Track L, L4: which units at the table are dangerous, and who could do something about them, worked out by the engine for
// the model to talk about. Models add up a board badly: what a unit could do, and whether an attack would defeat it, is
// the engine's to say.

/** As many as a description lists */
const MAX_THREATS = 3;

/** What a unit must be worth to count as a threat (a 4/4 is worth 12) */
const THREAT_VALUE = 12;

/** Who can defeat a unit in one attack with what they have on the table */
export interface IKiller {
    player: Player;
    unit: IUnitCard;

    /** It falls itself, to the unit it attacks */
    dies: boolean;

    /** It could attack now: it isn't exhausted */
    isReady: boolean;
}

/**
 * The units that could defeat `target` in one attack, from the numbers on the table: attack power, HP, Shields, arenas and
 * Sentinels, not what an ability may add
 */
export function killersOf(target: IUnitCard): IKiller[] {
    return target.game.getPlayers()
        .filter((player) => !player.isEliminated && player !== target.controller && !player.isFriendlyTo(target.controller))
        .flatMap((player) => {
            // only what everyone at the table sees goes into it, whoever's view it is
            const view = new BotBoardView(target.game, player);
            return view.unitsOf(player)
                .filter((unit) => view.likelyAttackTargets(unit).includes(target))
                .map((unit) => ({ player, unit, judgement: judgeAttack(unit, target, view) }))
                .filter(({ judgement }) => judgement.defeatsTarget)
                .map(({ unit, judgement }) => ({ player, unit, dies: judgement.attackerDies, isReady: !unit.exhausted }));
        });
}

/** The opponents' most dangerous units, worst first */
export function findThreats(view: BotBoardView): IUnitCard[] {
    return view.enemyUnits()
        .filter((unit) => unitValue(unit) >= THREAT_VALUE)
        .sort((a, b) => unitValue(b) - unitValue(a))
        .slice(0, MAX_THREATS);
}

/** The units whose name, or a word of it, is in a chat line, in the order they stand on the table */
export function unitsNamedIn(text: string, table: ITableDescription): IUnitCard[] {
    const words = new Set(wordsOf(text));
    return [...table.handles.cards.values()].filter((card): card is IUnitCard => {
        return card.isUnit() && card.isInPlay() && wordsOf(card.title).some((word) => word.length >= 3 && !smallWords.has(word) && words.has(word));
    });
}

const smallWords = new Set(['the', 'and', 'for', 'one', 'with', 'from']);

function wordsOf(text: string): string[] {
    return text.toLowerCase().split(/[^a-z0-9]+/)
        .filter((word) => word.length > 0);
}

/**
 * Each of some units, by default the threats, in a line or two: what makes it big, what it does to the bot's base, and who
 * can defeat it in one attack ("only you can"). Empty when there is none.
 */
export function describeThreats(view: BotBoardView, table: ITableDescription, units: readonly IUnitCard[] = findThreats(view)): string[] {
    const handleOf = new Map([...table.handles.cards].map(([handle, card]) => [card, handle]));
    const playerHandleOf = new Map([...table.handles.players].map(([handle, player]) => [player, handle]));
    const playerName = (player: Player) => (player === view.me ? 'you' : `${playerHandleOf.get(player)} ${player.name}`);
    const unitName = (unit: IUnitCard) => `${handleOf.get(unit)} ${unit.title}`;

    return units.map((unit) => {
        const isMine = unit.controller === view.me;
        const facts = [`${unitName(unit)}, ${isMine ? 'yours' : `of ${playerName(unit.controller)}`}, ${describeStats(unit)}`];
        if (unit.upgrades.length > 0) {
            facts.push(`built up with ${list(unit.upgrades.map((upgrade) => upgrade.title))}`);
        }
        if (!isMine && !view.isFriendly(unit)) {
            facts.push(`hits your base for ${attackPower(unit)}${unit.exhausted ? ' once it readies' : ''}`);
        }

        const killers = killersOf(unit);
        const kill = (killer: IKiller) => {
            const notes = [
                ...(killer.dies ? ['falling itself unless it has a Shield'] : []),
                ...(killer.isReady ? [] : ['exhausted now']),
            ];
            return `${unitName(killer.unit)}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}`;
        };
        const who = [...new Set(killers.map(({ player }) => player))]
            .map((player) => `${player === view.me ? 'you' : playerName(player)} with ${killers.filter((killer) => killer.player === player).map(kill)
                .join(' or ')}`);
        if (unit.hasShield()) {
            facts.push('its Shield takes the first hit');
        }
        if (who.length === 0) {
            facts.push('nobody can defeat it in one attack now');
        } else {
            facts.push(`can be defeated in one attack by ${who.length === 1 ? 'only ' : ''}${who.join(', or ')}`);
        }
        return `${facts.join('; ')}.`;
    });
}

/**
 * The units that someone's ready unit could defeat now, a line each, then that no other is in danger: for a bot that speaks
 * of one. Those of `besides` are left out, as {@link describeThreats} has told of them, and so are tokens.
 */
export function describeExposed(view: BotBoardView, table: ITableDescription, besides: readonly IUnitCard[] = []): string[] {
    const handleOf = new Map([...table.handles.cards].map(([handle, card]) => [card, handle]));
    const playerHandleOf = new Map([...table.handles.players].map(([handle, player]) => [player, handle]));
    const owner = (player: Player) => (player === view.me ? 'your' : `${playerHandleOf.get(player)} ${player.name}'s`);
    const unitName = (unit: IUnitCard) => `${owner(unit.controller)} ${handleOf.get(unit)} ${unit.title}`;

    // between two rounds it is the next one that counts
    const allReadySoon = view.game.currentPhase === PhaseName.Regroup;
    const units = view.activePlayers.flatMap((player) => view.unitsOf(player)).filter((unit) => !besides.includes(unit) && !unit.isTokenUnit());
    const exposed = units.flatMap((unit) => {
        const killers = killersOf(unit).filter(({ isReady }) => isReady || allReadySoon);
        return killers.length > 0 ? [`${unitName(unit)} could fall to ${killers.map((killer) => unitName(killer.unit)).join(' or ')}.`] : [];
    });
    const others = [...besides, ...exposed].length > 0 ? 'No other unit' : 'No unit';
    return [...exposed, `${others} but a token can be defeated by an attack now.`];
}
