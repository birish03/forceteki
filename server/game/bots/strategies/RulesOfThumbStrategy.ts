import type { IBaseCard } from '../../core/card/BaseCard';
import type { Card } from '../../core/card/Card';
import type { IUnitCard } from '../../core/card/propertyMixins/UnitProperties';
import { ZoneName } from '../../core/Constants';
import { CreditPaymentText } from '../../core/cost/CostInterfaces';
import type { Player } from '../../core/Player';
import { DisplayCardSelectionState, PromptType, StatefulPromptType } from '../../core/gameSteps/PromptInterfaces';
import { BotBoardView } from '../BotBoardView';
import type { IBotChoice } from '../BotChoices';
import { BotChoiceKind, plannedDistributionChoice } from '../BotChoices';
import type { IEffectReading } from './BotEvaluation';
import {
    asksToConfirmNoEffect,
    baseDamageValue,
    baseDamageWeight,
    cardValue,
    EffectKind,
    EffectPolarity,
    eliminationValue,
    harmsOwnBase,
    judgeAttack,
    keepValue,
    playersAskedFor,
    readEffect,
    resourcePreference,
    threatValue,
    unitValue,
} from './BotEvaluation';
import { BotStrategyName } from './BotStrategyName';
import type { IBotDecisionContext, IBotStrategy } from './IBotStrategy';
import { RandomStrategy } from './RandomStrategy';
import { isPlayedEarly, killPoints, RESOURCE_SHIFT, resourceShift } from '../cardSense/CardProfiles';
import type { IDeckPlan } from '../cardSense/DeckPlan';
import { deckPlanOf, isPlannedEarlyPlay, plannedKeepValue } from '../cardSense/DeckPlans';

/** What Normal reads beyond the board (Track B, B6: the cards' profiles, cardSense/CardProfiles.ts, and the decks' plans, DeckPlanData.ts) */
export interface IRulesOfThumbOptions {

    /** To resource sooner the cards less worth keeping, and to attack the units most worth defeating */
    cardProfiles?: boolean;

    /** To count only the cards to play early as plays for the first turns, when it decides on its mulligan */
    profileMulligan?: boolean;

    /**
     * To read its deck's plan, if its deck has one: the cards to keep and to resource first come before the profiles and the
     * cost when it resources, and its mulligan counts the plan's cards to play early
     */
    deckPlans?: boolean;
}

/** What the bot set out to do with the card it clicked in its action window */
export enum IntentKind {
    Attack = 'attack',
    Play = 'play',
    Deploy = 'deploy',
    Ability = 'ability',
}

export interface IIntent {
    kind: IntentKind;
    card: Card;
}

/** A choice and how the bot rates it: in its action window, an action and what it sets out to do with it */
export interface IScoredChoice {
    choice: IBotChoice;
    score: number;
    intent?: IIntent;
}

/** Whether a choice in an action window claims a counter, which ends the player's round (CR 12.5.3) */
export function claimsCounter(choice: IBotChoice): boolean {
    return choice.kind === BotChoiceKind.Button && String(choice.command.args[0]).startsWith('claim');
}

// How the bot ranks its moves in an action window. Each move's own value (in points, see BotEvaluation) is added to
// its band, so the bands set the order: trades that defeat a unit first (before it can attack), then deploying a leader
// (free), then the dearest card it can afford, then attacks on bases, then abilities, and a counter only when nothing
// else is worth doing, since taking one ends the bot's round (CR 12.5.3).
const TRADE_SCORE = 100;
const DEPLOY_SCORE = 90;
const PLAY_SCORE = 50;
const ATTACK_BASE_SCORE = 45;
const ABILITY_SCORE = 25;
const CLAIM_SCORE = 10;

/** Answers to one prompt (other than the action window) after which the bot hands over to the random fallback */
const ANSWERS_BEFORE_FALLBACK = 10;

/** Times the bot may pick the same card in its action window in one round before it gives up on that card */
const PICKS_PER_CARD_PER_ROUND = 3;

/**
 * Track B, milestone B2: plays by rules of thumb. It plays the best card it can afford, attacks when the trade is
 * favourable, takes a counter when nothing better is left, and chooses targets by value. On top of that, Twin Suns
 * judgement: it finishes off a low player when the heal leaves it on top (the game ends when that phase ends), goes after
 * whoever is winning, and defends when it has the lowest base near the end.
 *
 * It only ever picks one of the legal answers it is given, and reads the game through {@link BotBoardView}, so it never
 * sees hidden information. Anything it has no rule for is answered by {@link RandomStrategy}.
 */
export class RulesOfThumbStrategy implements IBotStrategy {
    public readonly name = BotStrategyName.RulesOfThumb;

    private readonly options: Readonly<IRulesOfThumbOptions>;

    private readonly fallback = new RandomStrategy();

    /** The round these per-round memories belong to */
    private memoryRound = -1;

    /** Cards whose action the bot backed out of this round, so it doesn't try them again */
    private readonly avoided = new Set<string>();
    private readonly picksThisRound = new Map<string, number>();

    private intent: IIntent | null = null;

    public constructor(options: IRulesOfThumbOptions = {}) {
        this.options = { ...options };
    }

    /** Its deck's plan, if it reads the plans and its deck has one */
    private deckPlan(view: BotBoardView): IDeckPlan | undefined {
        return this.options.deckPlans ? deckPlanOf(view.me) : undefined;
    }

    /**
     * How much it would rather resource a card than keep it: by its cost and the game's stage, and by its deck's plan or its
     * profile if it reads them
     */
    private resourcePreferenceOf(card: Card, view: BotBoardView): number {
        const plan = this.deckPlan(view);
        const planned = plan ? plannedKeepValue(plan, card) : undefined;
        if (planned) {
            return resourcePreference(card, view) + RESOURCE_SHIFT[planned];
        }
        return resourcePreference(card, view) + (this.options.cardProfiles ? resourceShift(card) : 0);
    }

    public choose(choices: IBotChoice[], context: IBotDecisionContext): IBotChoice {
        this.refreshMemory(context.game.roundNumber);

        const view = new BotBoardView(context.game, context.player);
        const prompt = context.player.currentPrompt();
        const isActionWindow = prompt.promptType === PromptType.ActionWindow;
        if (!isActionWindow && context.answersToThisPrompt >= ANSWERS_BEFORE_FALLBACK) {
            return this.fallback.choose(choices, context);
        }

        const choice = isActionWindow
            ? this.chooseAction(choices, view)
            : this.answerPrompt(choices, view, context);
        return choice ?? this.fallback.choose(choices, context);
    }

    private answerPrompt(choices: IBotChoice[], view: BotBoardView, context: IBotDecisionContext): IBotChoice | null {
        const prompt = view.me.currentPrompt();
        const text = prompt.menuTitle ?? '';

        if (prompt.distributeAmongTargets) {
            return this.chooseDistribution(view) ?? choices.find((choice) => choice.kind === BotChoiceKind.Distribution) ?? null;
        }
        if (prompt.promptType === PromptType.Resource) {
            return this.chooseResources(choices, view, text);
        }
        if (prompt.promptType === PromptType.Initiative) {
            return choices.find((choice) => choice.label === 'Yourself') ?? null;
        }
        if (choices.some((choice) => choice.label === 'Keep') && choices.some((choice) => choice.label === 'Mulligan')) {
            return this.chooseMulligan(choices, view);
        }
        if (asksToConfirmNoEffect(text)) {
            return this.backOut(choices) ?? null;
        }

        const withoutCredits = choices.find((choice) => choice.label === CreditPaymentText.WithoutCredits);
        if (withoutCredits) {
            // resources ready again next round; Credits are for what they can't pay
            return withoutCredits;
        }

        const attacker = this.attackerOfPrompt(view, text);
        if (attacker) {
            return this.chooseAttackTarget(choices, attacker, view);
        }
        if (prompt.promptType === PromptType.ActionSelection) {
            return this.chooseActionSelection(choices);
        }
        if (prompt.promptType === PromptType.OptionalTrigger) {
            return choices.find((choice) => choice.label === 'Trigger') ?? null;
        }
        if (prompt.selectNumber) {
            const numbers = choices.filter((choice) => choice.kind === BotChoiceKind.Number);
            return numbers[prompt.promptTitle === CreditPaymentText.AmountTitle ? 0 : numbers.length - 1] ?? null;
        }
        if (choices.some((choice) => choice.kind === BotChoiceKind.Card || choice.kind === BotChoiceKind.DisplayCard)) {
            return this.chooseCards(choices, view, text);
        }
        if (choices.some((choice) => choice.selected !== undefined && this.playerOfButton(choice.label, view))) {
            return this.togglePlayers(choices, view, text);
        }
        if ((/^choose (an opponent|a player)/i).test(text)) {
            return this.choosePlayer(choices, view, text);
        }
        if (choices.some((choice) => choice.kind === BotChoiceKind.PerCardButton || choice.kind === BotChoiceKind.ListOption)) {
            return null;
        }

        // other menus (which trigger first, a modal choice, yes or no): the first answer that doesn't back out or decline
        return choices.find((choice) => choice.kind === BotChoiceKind.Button && !this.isBackOut(choice) && !this.isDecline(choice)) ??
          choices.find((choice) => !this.isBackOut(choice)) ??
          null;
    }

    /** A copy with the same memory of this round (what it set out to do, what it gave up on), to play on in a simulation */
    public fork(): RulesOfThumbStrategy {
        const copy = new RulesOfThumbStrategy(this.options);
        copy.memoryRound = this.memoryRound;
        this.avoided.forEach((uuid) => copy.avoided.add(uuid));
        this.picksThisRound.forEach((picks, uuid) => copy.picksThisRound.set(uuid, picks));
        copy.intent = this.intent;
        return copy;
    }

    /**
     * The actions in the bot's action window, best first, as this strategy rates them (the first is the one it would
     * choose). The Hard bot tries them in this order.
     */
    public rankActions(choices: IBotChoice[], view: BotBoardView): IScoredChoice[] {
        this.refreshMemory(view.game.roundNumber);
        const scored = choices.map((choice) => this.scoreActionChoice(choice, view));
        // best first; equal scores keep the order of the choices, as choosing the first best one does
        return scored
            .map((entry, index) => ({ entry, index }))
            .sort((a, b) => b.entry.score - a.entry.score || a.index - b.index)
            .map(({ entry }) => entry);
    }

    /**
     * Takes up an action as if this strategy had chosen it, so that it answers the action's follow-up prompts as meant
     * (the Hard bot chooses the action, and has this strategy carry it out)
     */
    public commitAction(action: IScoredChoice): void {
        this.intent = action.intent ?? null;
        if (action.choice.cardUuid) {
            const picks = (this.picksThisRound.get(action.choice.cardUuid) ?? 0) + 1;
            this.picksThisRound.set(action.choice.cardUuid, picks);
            if (picks >= PICKS_PER_CARD_PER_ROUND) {
                this.avoided.add(action.choice.cardUuid);
            }
        }
    }

    /** Its memories last a round */
    private refreshMemory(roundNumber: number): void {
        if (roundNumber !== this.memoryRound) {
            this.memoryRound = roundNumber;
            this.avoided.clear();
            this.picksThisRound.clear();
        }
    }

    // ---------------------------------------------------------------- the action window

    private chooseAction(choices: IBotChoice[], view: BotBoardView): IBotChoice | null {
        const best = this.rankActions(choices, view)[0];
        if (!best) {
            return null;
        }
        this.commitAction(best);
        return best.choice;
    }

    private scoreActionChoice(choice: IBotChoice, view: BotBoardView): IScoredChoice {
        if (choice.kind === BotChoiceKind.Button) {
            const arg = String(choice.command.args[0]);
            if (claimsCounter(choice)) {
                return { choice, score: CLAIM_SCORE + this.counterValue(arg, view) };
            }
            return { choice, score: arg === 'pass' ? 0 : -1 };
        }

        const card = choice.cardUuid ? view.visibleCard(choice.cardUuid) : null;
        if (!card || this.avoided.has(card.uuid)) {
            return { choice, score: -1000 };
        }

        const mine = card.controller === view.me;
        if (card.zoneName === ZoneName.Hand || card.zoneName === ZoneName.Discard || card.zoneName === ZoneName.Resource) {
            // playing it (from the discard pile or resources, e.g. Smuggle, it usually costs more)
            const fromElsewhere = card.zoneName === ZoneName.Hand ? 0 : -2;
            return { choice, score: PLAY_SCORE + this.playValue(card, view) + fromElsewhere, intent: { kind: IntentKind.Play, card } };
        }

        const ability: IScoredChoice = { choice, score: this.abilityScore(card), intent: { kind: IntentKind.Ability, card } };
        if (mine && card.isUnit() && view.isInArena(card)) {
            if (card.exhausted) {
                return ability;
            }
            const { gain, target } = this.bestAttack(card, view.likelyAttackTargets(card), view);
            const intent = { kind: IntentKind.Attack, card };
            if (!target || gain <= 0) {
                // nothing worth attacking; it may have an action ability instead, worth less than a counter
                return { ...ability, score: Math.min(ability.score, CLAIM_SCORE - 5) };
            }
            const judgement = judgeAttack(card, target, view);
            if (target.isUnit() && judgement.defeatsTarget && !judgement.attackerDies) {
                return { choice, score: TRADE_SCORE + gain, intent };
            }
            return { choice, score: ATTACK_BASE_SCORE + gain, intent };
        }

        if (mine && card.isLeader() && !card.isUnit()) {
            const deployable = card.isDeployableLeader() && view.me.resources.length >= view.costOf(card);
            return deployable ? { choice, score: DEPLOY_SCORE, intent: { kind: IntentKind.Deploy, card } } : ability;
        }

        // a base's epic action, or another ability
        return ability;
    }

    /** Using a card's action ability: worth doing unless every one of them costs the bot its own base HP */
    private abilityScore(card: Card): number {
        const titles = card.getActionAbilities()
            .map((ability) => ability.getTitle() ?? '')
            .filter((title) => !(/^deploy\b/i).test(title));
        return titles.length > 0 && titles.every((title) => harmsOwnBase(title)) ? -1000 : ABILITY_SCORE;
    }

    /** How good a card from hand is to play now: the dearer the better, upgrades only with a friendly unit to go on (in 2v2, its teammate's too) */
    private playValue(card: Card, view: BotBoardView): number {
        let value = view.costOf(card) * 3;
        if (card.isUnit()) {
            value += 2;
        }
        if (card.isUpgrade() && view.me.getFriendlyArenaUnits().length === 0) {
            value -= 45;
        }
        return value;
    }

    /**
     * What taking a counter is worth (Twin Suns, CR 12.5.2): Blast is 1 damage to every opponent's base, so worth more
     * with more opponents and near the end (and it can eliminate someone); the initiative is acting first next round;
     * the plan improves the hand. Two more are house rules (RULES.md): a Credit token, which pays 1 of a later cost, and
     * Restore, which heals 1 damage from the bot's own base. Once the game ends this phase, only Blast and Restore still
     * matter, since base HP decides the winner.
     */
    private counterValue(arg: string, view: BotBoardView): number {
        const opponents = view.opponents;
        switch (arg) {
            case 'claimBlast': {
                // in 2v2 a defeated base takes no damage
                const standing = opponents.filter((player) => view.hasStandingBase(player));
                let value = standing.length * (view.nearEnd ? 1.5 : 1);
                for (const opponent of standing.filter((player) => view.baseHp(player) <= 1)) {
                    value += eliminationValue(opponent, view) / 2;
                }
                return value;
            }
            case 'claimInitiative':
                if (view.gameEndsThisPhase) {
                    return 0;
                }
                return view.me.hasInitiative() ? 1.5 : 2.5;
            case 'claimPlan':
            case 'claimCredit':
                return view.gameEndsThisPhase ? 0 : 1.5;
            case 'claimRestore': {
                // nothing to heal, or (in 2v2) a defeated base, which can't be healed
                if (view.me.base.damage === 0 || !view.hasStandingBase(view.me)) {
                    return 0;
                }
                // most when its base is the lowest near the end: 1 HP may keep it in the game, or decide who wins
                return view.nearEnd ? (view.amLowest ? 3.5 : 2) : 1;
            }
            default:
                return 0;
        }
    }

    /** What an attack on `target` gains (`judgeAttack`); reading the profiles, also by how keen anyone should be to defeat it */
    private attackGain(attacker: IUnitCard, target: Card, view: BotBoardView): number {
        const judgement = judgeAttack(attacker, target, view);
        return judgement.gain + (this.options.cardProfiles && judgement.defeatsTarget && target.isUnit() ? killPoints(target) : 0);
    }

    /** The best target among `targets` for an attack by `attacker`, and what attacking it gains */
    private bestAttack(attacker: IUnitCard, targets: Card[], view: BotBoardView): { gain: number; target: Card | null } {
        let best: { gain: number; target: Card | null } = { gain: Number.NEGATIVE_INFINITY, target: null };
        for (const target of targets) {
            const gain = this.attackGain(attacker, target, view);
            if (gain > best.gain) {
                best = { gain, target };
            }
        }
        return best;
    }

    // ---------------------------------------------------------------- prompts after an action

    /**
     * The unit attacking, when the prompt asks for its target. The prompt doesn't say which unit that is (the engine
     * keeps it to itself), so it is the unit the bot itself chose to attack with.
     */
    private attackerOfPrompt(view: BotBoardView, text: string): IUnitCard | null {
        const highlighted = view.me.promptState.attackTargetingHighlightAttacker;
        if (highlighted?.isUnit()) {
            return highlighted;
        }
        // a unit it chose that has left play since (defeated, say) attacks nothing: this prompt is for some other attack
        const card = this.intent?.kind === IntentKind.Attack ? this.intent.card : null;
        return card?.isUnit() && view.isInArena(card) && (/\btarget for attack\b/i).test(text) ? card : null;
    }

    private chooseAttackTarget(choices: IBotChoice[], attacker: IUnitCard, view: BotBoardView): IBotChoice | null {
        const targets = choices
            .filter((choice) => choice.kind === BotChoiceKind.Card)
            .map((choice) => ({ choice, card: view.visibleCard(choice.cardUuid) }))
            .filter((entry) => entry.card);
        let best: IScoredChoice | null = null;
        for (const { choice, card } of targets) {
            const score = view.isFriendly(card) ? -100 : this.attackGain(attacker, card, view);
            if (!best || score > best.score) {
                best = { choice, score };
            }
        }
        if (best && best.score < 0 && this.intent?.kind === IntentKind.Attack) {
            return this.backOut(choices) ?? best.choice;
        }
        return best?.choice ?? null;
    }

    private chooseActionSelection(choices: IBotChoice[]): IBotChoice | null {
        const buttons = choices.filter((choice) => choice.kind === BotChoiceKind.Button && !this.isBackOut(choice));
        const harmless = buttons.filter((choice) => !harmsOwnBase(choice.label));
        const options = harmless.length > 0 ? harmless : buttons;
        const deploy = options.find((choice) => (/^deploy/i).test(choice.label));
        if (deploy) {
            return deploy;
        }
        switch (this.intent?.kind) {
            case IntentKind.Attack:
                return options.find((choice) => choice.label === 'Attack') ?? options[0] ?? null;
            case IntentKind.Play:
                return options.find((choice) => (/^play\b/i).test(choice.label) && !(/\bwith\b/i).test(choice.label)) ?? options[0] ?? null;
            default:
                return options.find((choice) => choice.label !== 'Attack') ?? options[0] ?? null;
        }
    }

    /**
     * Picks cards for an ability by what its text does to them: something harmful goes on the enemy card it hurts most,
     * something helpful on the bot's own best card. Several cards may be picked one at a time; it finishes (Done, Pass)
     * once nothing left is worth picking.
     */
    private chooseCards(choices: IBotChoice[], view: BotBoardView, text: string): IBotChoice | null {
        const effect = this.effectOfPrompt(text);
        const selected = new Set([
            ...(view.me.promptState.selectedCards ?? []).map((card) => card.uuid),
            ...(view.me.currentPrompt().displayCards ?? [])
                .filter((displayCard) => displayCard.selectionState === DisplayCardSelectionState.Selected)
                .map((displayCard) => displayCard.cardUuid),
        ]);

        let best: IScoredChoice | null = null;
        for (const choice of choices) {
            if ((choice.kind !== BotChoiceKind.Card && choice.kind !== BotChoiceKind.DisplayCard) || selected.has(choice.cardUuid)) {
                continue;
            }
            const card = view.visibleCard(choice.cardUuid);
            if (!card) {
                continue;
            }
            const score = this.scoreCardForEffect(card, effect, view);
            if (!best || score > best.score) {
                best = { choice, score };
            }
        }

        if (best && best.score > 0) {
            if (effect.kind === EffectKind.Attack) {
                // remember the unit it attacks with, for choosing its target next
                this.intent = { kind: IntentKind.Attack, card: view.visibleCard(best.choice.cardUuid) };
            }
            return best.choice;
        }
        const finish = choices.find((choice) => choice.isDone) ?? choices.find((choice) => this.isDecline(choice));
        if (finish) {
            return finish;
        }
        if (best && this.intent && (selected.size === 0)) {
            // only bad picks: back out of the action that led here, if possible
            const back = this.backOut(choices);
            if (back) {
                return back;
            }
        }
        return best?.choice ?? null;
    }

    /** What the prompt's ability does, with the card being played taken into account (an upgrade can hurt the unit it goes on) */
    private effectOfPrompt(text: string): IEffectReading {
        const effect = readEffect(text);
        const played = this.intent?.kind === IntentKind.Play ? this.intent.card : null;
        if (played?.isUpgrade() && (/^attach/i).test(text)) {
            const stats = (played.printedUpgradePower ?? 0) + (played.printedUpgradeHp ?? 0);
            return stats < 0 ? { polarity: EffectPolarity.Harmful, kind: EffectKind.Defeat, amount: null } : effect;
        }
        return effect;
    }

    /**
     * How much the bot wants `card` picked for this effect: positive when it helps the bot, negative when it hurts it. In
     * 2v2 its teammate's cards in play are on its side too.
     */
    private scoreCardForEffect(card: Card, effect: IEffectReading, view: BotBoardView): number {
        const mine = view.isFriendly(card) || (card.owner === view.me && !view.isInArena(card) && !card.isBase());
        const sign = mine ? 1 : -1;

        if (effect.kind === EffectKind.Fight) {
            // its own unit deals the damage (the stronger the better), an enemy unit takes it
            if (!card.isUnit() || !view.isInArena(card)) {
                return -1;
            }
            return mine ? Math.max(0, card.getPower()) * 2 + 0.5 : threatValue(card, view) * 0.5 + 0.5;
        }

        if (effect.kind === EffectKind.Attack) {
            // choosing one of its units to attack with (a unit still in hand, e.g. one to play first, has no attack to judge
            // yet). Only its own: a player attacks only with units they control (RULES.md T5)
            if (card.controller !== view.me || !card.isUnit() || !view.isInArena(card)) {
                return -1;
            }
            return Math.max(0.1, this.bestAttack(card, view.likelyAttackTargets(card), view).gain);
        }

        if (card.isBase()) {
            if (effect.polarity === EffectPolarity.Harmful) {
                return mine ? -10 : baseDamageValue(card.controller, effect.amount ?? 1, view);
            }
            if (effect.polarity === EffectPolarity.Beneficial) {
                return mine ? Math.min(effect.amount ?? card.damage, card.damage) * 1.2 : -5;
            }
            return mine ? 1 : 0.5;
        }

        if (!view.isInArena(card)) {
            // a card in a hand, deck or discard pile
            if (effect.polarity === EffectPolarity.Harmful) {
                return mine ? -keepValue(card, view) : cardValue(card, view);
            }
            return mine ? Math.max(0.1, keepValue(card, view)) : (effect.polarity === EffectPolarity.Unknown ? cardValue(card, view) : -1);
        }

        if (!card.isUnit()) {
            // an upgrade in play
            const value = Math.max(1, view.costOf(card));
            return effect.polarity === EffectPolarity.Harmful ? -sign * value : sign * value;
        }

        if (effect.polarity === EffectPolarity.Harmful) {
            return -sign * this.harmTo(card, effect, view);
        }
        if (effect.polarity === EffectPolarity.Beneficial) {
            return sign * this.helpTo(card, effect);
        }
        // not sure what it does: the bot's own units come first, then the most valuable
        return mine ? unitValue(card) * 0.5 + 1 : unitValue(card) * 0.3;
    }

    private harmTo(unit: IUnitCard, effect: IEffectReading, view: BotBoardView): number {
        switch (effect.kind) {
            case EffectKind.Damage: {
                const damage = effect.amount ?? 1;
                if (unit.hasShield()) {
                    return 1.5;
                }
                return damage >= unit.remainingHp ? threatValue(unit, view) + 1 : damage * 0.5;
            }
            case EffectKind.Exhaust:
                return unit.exhausted ? 0.2 : Math.max(0, unit.getPower()) * 1.5 + 0.5;
            default:
                return threatValue(unit, view);
        }
    }

    private helpTo(unit: IUnitCard, effect: IEffectReading): number {
        switch (effect.kind) {
            case EffectKind.Heal:
                return unit.damage > 0 ? Math.min(effect.amount ?? unit.damage, unit.damage) + 1 : 0.1;
            case EffectKind.Ready:
                return unit.exhausted ? Math.max(0, unit.getPower()) * 2 + 1 : 0.1;
            default:
                return unitValue(unit) * 0.3 + (unit.exhausted ? 0.5 : 1.5);
        }
    }

    /** A prompt whose buttons name players ("Choose an opponent for ..."): hurt whoever is winning, help the weakest */
    private choosePlayer(choices: IBotChoice[], view: BotBoardView, text: string): IBotChoice | null {
        const quoted = (/'(.*)'/s).exec(text)?.[1] ?? text;
        const effect = readEffect(quoted);
        let best: IScoredChoice | null = null;
        for (const choice of choices) {
            const player = this.playerOfButton(choice.label, view);
            if (!player || this.isBackOut(choice)) {
                continue;
            }
            const score = this.scorePlayerForEffect(player, effect, view);
            if (!best || score > best.score) {
                best = { choice, score };
            }
        }
        return best?.choice ?? null;
    }

    /**
     * A menu of players to select before Done ("Choose 2 players. They each draw a card", "Choose any number of players"):
     * the players the effect does most for (or, for a harmful one, to), as many as it asks for, or with no number every
     * one it is worth choosing. One click at a time: it deselects a player it doesn't want, selects the next one it does,
     * and then clicks Done.
     */
    private togglePlayers(choices: IBotChoice[], view: BotBoardView, text: string): IBotChoice | null {
        const effect = readEffect((/'(.*)'/s).exec(text)?.[1] ?? text);
        const ranked = choices
            .filter((choice) => choice.selected !== undefined)
            .map((choice) => ({ choice, player: this.playerOfButton(choice.label, view) }))
            .filter(({ player }) => player != null)
            .map(({ choice, player }) => ({ choice, score: this.scorePlayerForEffect(player, effect, view) }))
            .sort((first, second) => second.score - first.score);

        const count = playersAskedFor(text);
        const wanted = new Set((count !== null ? ranked.slice(0, count) : ranked.filter(({ score }) => score > 0))
            .map(({ choice }) => choice));

        return ranked.find(({ choice }) => choice.selected && !wanted.has(choice))?.choice ??
          ranked.find(({ choice }) => !choice.selected && wanted.has(choice))?.choice ??
          choices.find((choice) => choice.isDone) ??
          null;
    }

    /** The player a button names: "You", "Yourself", "bot2", "Opponent: bot2", "Opponent discards: bot2", ... */
    private playerOfButton(label: string, view: BotBoardView): Player | null {
        if ((/^you\b|\byourself\b/i).test(label)) {
            return view.me;
        }
        return view.playerNamed(label) ?? view.playerNamed(label.split(': ').pop()
            .trim());
    }

    private scorePlayerForEffect(player: Player, effect: IEffectReading, view: BotBoardView): number {
        // the bot, or in 2v2 its teammate
        if (view.me.isFriendlyTo(player)) {
            return effect.polarity === EffectPolarity.Harmful ? -10 : 10;
        }
        const weight = baseDamageWeight(player, view) + view.readyPower(player) / 20;
        return effect.polarity === EffectPolarity.Beneficial ? -weight : weight;
    }

    // ---------------------------------------------------------------- setup and regroup

    /**
     * Keeps a hand with two plays for the first turns: two cards it can pay for by then (and, reading the profiles, would play
     * then), or reading its deck's plan, two of its cards to play early or of its cheap cards not to resource first
     */
    private chooseMulligan(choices: IBotChoice[], view: BotBoardView): IBotChoice | null {
        const plan = this.deckPlan(view);
        const earlyPlays = view.me.hand.filter((card) => (plan
            ? isPlannedEarlyPlay(plan, card, view.effectiveCost(card))
            : view.effectiveCost(card) <= 3 && (!this.options.profileMulligan || isPlayedEarly(card)))).length;
        return choices.find((choice) => choice.label === (earlyPlays >= 2 ? 'Keep' : 'Mulligan')) ?? null;
    }

    /**
     * Resources the cards it least wants to keep (off-aspect or far out of reach). In setup it resources what it must;
     * in regroup, one card while it is short of resources or has cards to spare.
     */
    private chooseResources(choices: IBotChoice[], view: BotBoardView, text: string): IBotChoice | null {
        const exact = (/select (\d+) cards? to resource/i).exec(text);
        const range = (/between (\d+) and (\d+)/i).exec(text);
        const resources = view.me.resources.length;
        const handSize = view.me.hand.length;
        const shouldResource = resources < 6 || (resources < 9 && handSize >= 3) || handSize >= 5;

        let wanted: number;
        if (exact) {
            wanted = Number(exact[1]);
        } else if (range) {
            wanted = shouldResource ? Number(range[2]) : Number(range[1]);
        } else {
            wanted = shouldResource ? 1 : 0;
        }

        const selected = new Set((view.me.promptState.selectedCards ?? []).map((card) => card.uuid));
        if (selected.size < wanted) {
            const candidates = choices
                .filter((choice) => choice.kind === BotChoiceKind.Card && !selected.has(choice.cardUuid))
                .map((choice) => ({ choice, card: view.visibleCard(choice.cardUuid) }))
                .filter((entry) => entry.card)
                .sort((a, b) => this.resourcePreferenceOf(b.card, view) - this.resourcePreferenceOf(a.card, view));
            if (candidates.length > 0) {
                return candidates[0].choice;
            }
        }
        return choices.find((choice) => choice.isDone) ?? null;
    }

    // ---------------------------------------------------------------- distributions

    /**
     * Splits damage, healing or tokens: damage defeats the most valuable enemy units it can and the rest goes on an
     * opponent's base; healing goes on its own damaged units, then its base; tokens on its best units. Damage it must put
     * on its own cards (indirect damage) goes on its base rather than defeat its units. Returns null if it can't make a
     * legal split, and the random split is used instead.
     */
    private chooseDistribution(view: BotBoardView): IBotChoice | null {
        const distribution = view.me.currentPrompt().distributeAmongTargets;
        const targets = [...view.me.promptState.selectableCards];
        const maxTargets = distribution.maxTargets ?? targets.length;
        const amounts = new Map<string, number>();
        let remaining = distribution.amount;

        const capacity = (card: Card) => (distribution.isIndirectDamage && card.isUnit() ? card.remainingHp : Number.POSITIVE_INFINITY);
        const place = (card: Card, amount: number) => {
            const already = amounts.get(card.uuid) ?? 0;
            if (amount <= 0 || (already === 0 && amounts.size >= maxTargets)) {
                return;
            }
            const placed = Math.min(amount, remaining, capacity(card) - already);
            if (placed > 0) {
                amounts.set(card.uuid, already + placed);
                remaining -= placed;
            }
        };

        // the bot's side: in 2v2, its teammate's cards too
        const isMine = (card: Card) => view.isFriendly(card);
        const enemyUnits = targets.filter((card): card is IUnitCard => card.isUnit() && !isMine(card));
        const myUnits = targets.filter((card): card is IUnitCard => card.isUnit() && isMine(card));
        const enemyBases = targets.filter((card) => card.isBase() && !isMine(card));
        const myBase = targets.find((card) => card.isBase() && isMine(card)) as IBaseCard | undefined;

        if (distribution.type === StatefulPromptType.DistributeDamage || distribution.type === StatefulPromptType.DistributeIndirectDamage) {
            for (const unit of enemyUnits.filter((card) => !card.hasShield()).sort((a, b) => threatValue(b, view) - threatValue(a, view))) {
                if (unit.remainingHp <= remaining) {
                    place(unit, unit.remainingHp);
                }
            }
            const bestBase = enemyBases.sort((a, b) => baseDamageValue(b.controller, remaining, view) - baseDamageValue(a.controller, remaining, view))[0];
            if (bestBase) {
                place(bestBase, remaining);
            }
            for (const unit of enemyUnits.sort((a, b) => threatValue(b, view) - threatValue(a, view))) {
                place(unit, remaining);
            }
            if (!distribution.canDistributeLess) {
                // what must still go somewhere goes on its own cards: its base first, then units that survive it
                if (myBase) {
                    place(myBase, remaining);
                }
                for (const unit of myUnits.sort((a, b) => unitValue(a) - unitValue(b))) {
                    place(unit, Math.min(remaining, unit.remainingHp - 1));
                }
                for (const unit of myUnits.sort((a, b) => unitValue(a) - unitValue(b))) {
                    place(unit, remaining);
                }
            }
        } else if (distribution.type === StatefulPromptType.DistributeHealing) {
            for (const unit of myUnits.filter((card) => card.damage > 0).sort((a, b) => unitValue(b) - unitValue(a))) {
                place(unit, unit.damage);
            }
            if (myBase) {
                place(myBase, Math.min(remaining, myBase.damage));
            }
            if (!distribution.canDistributeLess) {
                for (const card of [...myUnits, ...(myBase ? [myBase] : []), ...targets]) {
                    place(card, remaining);
                }
            }
        } else {
            // tokens (Experience, Shields): one each on its best units, the rest on the best of them
            const ranked = myUnits.sort((a, b) => unitValue(b) - unitValue(a));
            for (const unit of ranked) {
                place(unit, 1);
            }
            for (const card of [...ranked, ...targets]) {
                place(card, remaining);
            }
        }

        return plannedDistributionChoice(view.me, amounts);
    }

    // ---------------------------------------------------------------- helpers

    /** Backs out of the current action (Cancel), and remembers not to try that card again this round */
    private backOut(choices: IBotChoice[]): IBotChoice | undefined {
        const back = choices.find((choice) => this.isBackOut(choice));
        if (back && this.intent) {
            this.avoided.add(this.intent.card.uuid);
        }
        return back;
    }

    private isBackOut(choice: IBotChoice): boolean {
        return choice.isCancel || (choice.kind === BotChoiceKind.Button && choice.label === 'Cancel');
    }

    /** A button that declines to choose anything (Pass, Choose nothing, Skip) */
    private isDecline(choice: IBotChoice): boolean {
        if (choice.kind !== BotChoiceKind.Button) {
            return false;
        }
        const arg = String(choice.command.args[0]);
        return arg === 'pass' || arg === 'passAbility' || (/^(pass|choose nothing|skip)/i).test(choice.label) || choice.label.endsWith('(pass)');
    }
}
