import type { Card } from '../core/card/Card';
import { EventName, GameNotification, TokenCardName, TokenUnitName, TokenUpgradeName, ZoneName } from '../core/Constants';
import type { Game } from '../core/Game';
import type { Player } from '../core/Player';
import { DefeatSourceType } from '../IDamageOrDefeatSource';
import { unitValue } from './strategies/BotEvaluation';

// Track L (LLM bots), L4: what the players have done to each other and for each other, read from the game's own events.
// An LLM bot's deals are kept or broken by it (llm/DealLedger.ts), and its grudges come from it (llm/Grudges.ts). All of it is public: anyone at
// the table sees who attacks whom, whose card removes a unit, and who is given what.

export enum DeedKind {

    /** `by` attacked `to`: their base, or the unit in {@link IDeed.unit} */
    Attack = 'attack',

    /** `by` had one of `to`'s units leave their side: defeated, captured, taken over, or returned to a hand */
    Remove = 'remove',

    /** `by` dealt `amount` damage to `to`'s base */
    BaseDamage = 'baseDamage',

    /** `by`'s card gave `to` something ({@link IDeed.gift}) */
    Gift = 'gift',

    /** `by`'s card had them choose one or more players ({@link IDeed.chosen}) */
    Choice = 'choice',
}

/** What one player can give another */
export enum GiftKind {

    /** A token unit, such as Count Dooku's Battle Droid */
    Unit = 'unit',
    Credit = 'credit',
    Shield = 'shield',
    Experience = 'experience',

    /** Damage healed, from a base or a unit */
    Heal = 'heal',

    /** A card drawn */
    Card = 'card',
}

/** A unit as a deed or a deal remembers it, once it may be gone */
export interface IUnitRecord {
    uuid: string;
    title: string;

    /** Whose side it was on, by player id */
    controllerId: string;

    /** What it was worth then, in the points of BotEvaluation, but for any damage on it: a unit about to fall has no HP left */
    value: number;

    /** A token unit, one of any number alike */
    isToken?: boolean;
}

/** One thing a player did to or for another. Nobody does deeds to themselves, but for a {@link DeedKind.Choice}. */
export interface IDeed {

    /** The game's number for the event, which an undo takes back ({@link Game.lastEventId}) */
    eventId: number;
    roundNumber: number;
    actionNumber: number;
    kind: DeedKind;

    /** Player ids */
    by: string;
    to: string;

    /** The unit attacked, removed, or given something */
    unit?: IUnitRecord;

    /** Damage dealt or healed, or how many were given */
    amount?: number;
    gift?: GiftKind;

    /** The players chosen, by id */
    chosen?: string[];

    /** Of a removal: it came of an action of `by`'s own, not of something of theirs that went off in someone else's */
    inOwnAction?: boolean;

    /** The card that did it, by title */
    via?: string;
}

const tokenGifts: Readonly<Record<string, GiftKind>> = {
    [TokenCardName.Credit]: GiftKind.Credit,
    [TokenUpgradeName.Shield]: GiftKind.Shield,
    [TokenUpgradeName.Experience]: GiftKind.Experience,
    [TokenUpgradeName.Advantage]: GiftKind.Experience,
    ...Object.fromEntries(Object.values(TokenUnitName).map((name) => [name, GiftKind.Unit])),
};

/** The events by which a unit leaves its controller's side */
const removals = [EventName.OnCardDefeated, EventName.OnCardCaptured, EventName.OnTakeControl, EventName.OnCardReturnedToHand];

/** Events an effect causes, whose context says which player the effect's player chose, if any */
const effectEvents = [
    ...removals, EventName.OnDamageDealt, EventName.OnDamageHealed, EventName.OnTokensCreated, EventName.OnCardsDrawn,
    EventName.OnIndirectDamageDealtToPlayer, EventName.OnCardsDiscardedFromHand, EventName.OnEntireHandDiscarded,
    EventName.OnDiscardFromDeck, EventName.OnUpgradeAttached, EventName.OnCardRevealed, EventName.OnLookAtCard,
    EventName.OnExhaustResources, EventName.OnReadyResources,
];

/** A unit in an arena as it is now */
export function recordUnit(card: Card): IUnitRecord | null {
    const inArena = card.zoneName === ZoneName.GroundArena || card.zoneName === ZoneName.SpaceArena;
    if (!card.isUnit() || !inArena) {
        return null;
    }
    const value = unitValue(card) + card.getHp() - Math.max(0, card.remainingHp);
    return { uuid: card.uuid, title: card.title, controllerId: card.controller.id, value, ...(card.isTokenUnit() && { isToken: true }) };
}

/** Which of a game's deeds to hear of */
export enum DeedSource {

    /** What really happens */
    Game = 'game',

    /** What happens while a bot tries a move out ({@link Game.simulate}) */
    Simulation = 'simulation',
}

/** Calls `onDeed` with each deed as it happens, until the function it returns is called */
export function observeDeeds(game: Game, source: DeedSource, onDeed: (deed: IDeed) => void): () => void {
    const inSimulation = source === DeedSource.Simulation;
    const listeners: [string, (event: any) => void][] = [];
    const listen = (name: string, onEvent: (event: any) => void) => {
        const listener = (event: any) => {
            if (game.isSimulating === inSimulation) {
                onEvent(event);
            }
        };
        game.on(name, listener);
        listeners.push([name, listener]);
    };
    const report = (event: any, kind: DeedKind, by: Player | undefined, to: Player | undefined, rest: Partial<IDeed> = {}) => {
        if (by == null || to == null || (by === to && kind !== DeedKind.Choice)) {
            return;
        }
        onDeed({
            eventId: event.eventId,
            roundNumber: game.roundNumber,
            actionNumber: game.actionNumber,
            kind,
            by: by.id,
            to: to.id,
            via: event.context?.source?.title,
            ...rest,
        });
    };

    listen(EventName.OnAttackDeclared, (event) => {
        for (const target of event.attack.getAllTargets() as Card[]) {
            report(event, DeedKind.Attack, event.attack.attackingPlayer, target.controller, {
                via: event.attack.attacker.title,
                unit: recordUnit(target) ?? undefined,
            });
        }
    });

    // who lost the unit, and what it was worth, can only be read before it goes
    const beforeRemoval = new WeakMap<object, { controller: Player; unit: IUnitRecord }>();
    for (const name of removals) {
        listen(`${name}:preResolve`, (event) => {
            const unit = event.card && recordUnit(event.card);
            if (unit) {
                beforeRemoval.set(event, { controller: event.card.controller, unit });
            }
        });
        listen(name, (event) => {
            const before = beforeRemoval.get(event);
            if (!before) {
                return;
            }
            let by: Player | undefined = event.context?.player;
            let via: string | undefined = event.context?.source?.title;
            if (name === EventName.OnCardDefeated) {
                const source = typeof event.defeatSource === 'object' ? event.defeatSource : undefined;
                if (source?.type === DefeatSourceType.Attack && event.isDefeatedWhileAttacking) {
                    // it fell in its own attack, to the unit it attacked: nobody went after it
                    return;
                }
                by = source?.player;
                via = source?.attack?.attacker?.title ?? source?.card?.title;
            } else if (name === EventName.OnTakeControl) {
                // a player's own card may hand a unit of theirs to someone, who did not take it
                by ??= event.newController;
            }
            report(event, DeedKind.Remove, by, before.controller, { unit: before.unit, via, inOwnAction: by != null && game.actionPhaseActivePlayer === by });
        });
    }

    listen(EventName.OnDamageDealt, (event) => {
        if (event.card?.isBase() && event.damageDealt > 0) {
            const source = event.damageSource;
            report(event, DeedKind.BaseDamage, source?.player ?? event.context?.player, event.card.controller, {
                amount: event.damageDealt,
                via: source?.attack?.attacker?.title ?? source?.card?.title ?? event.context?.source?.title,
            });
        }
    });

    listen(EventName.OnDamageHealed, (event) => {
        if (event.damageHealed > 0) {
            report(event, DeedKind.Gift, event.context?.player, event.card.controller, {
                gift: GiftKind.Heal,
                amount: event.damageHealed,
                unit: recordUnit(event.card) ?? undefined,
            });
        }
    });
    listen(EventName.OnCardsDrawn, (event) => {
        report(event, DeedKind.Gift, event.context?.player, event.player, { gift: GiftKind.Card, amount: event.amount });
    });
    listen(EventName.OnTokensCreated, (event) => {
        const gift = tokenGifts[event.tokenType];
        if (!gift) {
            // Weakness is no gift
            return;
        }
        const units: Card[] = event.cards ?? [];
        const tokens = event.generatedTokens?.length ?? 1;
        if (units.length === 0) {
            report(event, DeedKind.Gift, event.context?.player, event.player, { gift, amount: tokens });
        }
        for (const unit of units) {
            // nearly every effect gives each unit as many
            report(event, DeedKind.Gift, event.context?.player, unit.controller, { gift, amount: Math.max(1, Math.round(tokens / units.length)), unit: recordUnit(unit) ?? undefined });
        }
    });

    // an effect may cause several events, each with a context of its own: the choice it was made with counts once
    let lastChoice = '';
    listen(GameNotification.RolledBack, () => (lastChoice = ''));
    const players = new Set<unknown>(game.getPlayers());
    for (const name of effectEvents) {
        listen(name, (event) => {
            const { context } = event;
            if (!context?.player || !context.targets) {
                return;
            }
            const chosen = Object.values(context.targets).flat()
                .filter((target): target is Player => players.has(target));
            const choice = [game.actionNumber, context.source?.uuid, ...chosen.map((player) => player.id)].join('|');
            if (chosen.length > 0 && choice !== lastChoice) {
                lastChoice = choice;
                report(event, DeedKind.Choice, context.player, chosen[0], { chosen: chosen.map((player) => player.id) });
            }
        });
    }

    return () => listeners.forEach(([name, listener]) => game.removeListener(name, listener));
}

/**
 * Every deed in a game so far, oldest first. Nothing a bot only tried out in a simulation is in it, and an undo takes
 * back the deeds it undoes.
 */
export class DeedLog {
    private readonly game: Game;
    private readonly _deeds: IDeed[] = [];
    private readonly stopObserving: () => void;
    private readonly onRolledBack = () => this.takeBack();

    public constructor(game: Game) {
        this.game = game;
        this.stopObserving = observeDeeds(game, DeedSource.Game, (deed) => this._deeds.push(deed));
        game.on(GameNotification.RolledBack, this.onRolledBack);
    }

    public get deeds(): readonly IDeed[] {
        return this._deeds;
    }

    public dispose(): void {
        this.stopObserving();
        this.game.removeListener(GameNotification.RolledBack, this.onRolledBack);
    }

    /** After a simulation the game is back at the same event, so there is nothing to take back */
    private takeBack(): void {
        const firstUndone = this._deeds.findIndex((deed) => deed.eventId > this.game.lastEventId);
        if (firstUndone >= 0) {
            this._deeds.length = firstUndone;
        }
    }
}
