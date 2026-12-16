import type { Card } from '../../core/card/Card';
import type { Player } from '../../core/Player';
import type { IButtonWithSourceCard } from '../../core/gameSteps/PromptInterfaces';
import { TextHelper } from '../../core/utils/TextHelper';
import { BotBoardView } from '../BotBoardView';
import type { IBotChoice } from '../BotChoices';
import { BotChoiceKind } from '../BotChoices';
import { EffectKind, EffectPolarity, playersAskedFor, readEffect } from '../strategies/BotEvaluation';
import type { ITry, ITryJudge } from '../strategies/HardStrategy';
import type { DealLedger } from './DealLedger';
import { weighPromises } from './DealLedger';
import type { IDealTerm } from './Deals';
import { DealTermKind, isUnitMeant } from './Deals';
import { giftsInEffect } from './Gifts';
import type { IBotPersona } from './Personas';
import { BetrayalRule } from './Personas';

/**
 * Track L, L4: holds a bot's moves to its deals, as its persona would. It is the engine that keeps a deal or breaks it,
 * never the model. K-2SO and L3-37 (who says so before it drops a deal) leave out every move that breaks one while another
 * is left, and do what they promised as soon as they can. IG-88 does the same until going back on its word gains enough.
 */
export class DealKeeper implements ITryJudge {
    private readonly ledger: DealLedger;
    private readonly persona: IBotPersona;
    private readonly player: Player;

    public constructor(ledger: DealLedger, persona: IBotPersona, player: Player) {
        this.ledger = ledger;
        this.persona = persona;
        this.player = player;
    }

    /** Changes whenever the bot has taken on a deal, or is rid of one */
    public get version(): number {
        return this.ledger.version;
    }

    public admissible(tries: readonly ITry[]): readonly ITry[] {
        const promises = this.ledger.myPromises;
        if (promises.length === 0) {
            return tries;
        }

        const weighed = tries.map((attempt) => ({ attempt, ...weighPromises(promises, attempt.deeds) }));
        const honest = weighed.filter(({ breaks }) => breaks === 0);
        if (honest.length === 0) {
            return tries;
        }
        // what it promised to do, it does as soon as it can
        const mostKept = Math.max(...honest.map(({ keeps }) => keeps));
        const faithful = honest.filter(({ keeps }) => keeps === mostKept).map(({ attempt }) => attempt);
        if (this.persona.betrayal !== BetrayalRule.WinsOrBigGain) {
            return faithful;
        }

        // winning the game is worth far more than any gain asked for
        const price = Math.max(...faithful.map(({ score }) => score)) + this.persona.betrayalGain;
        const paying = tries.filter(({ score }) => score >= price);
        return paying.length > 0 ? paying : faithful;
    }

    /** It looks on until it has found a move that keeps its word: passing does, if nothing else */
    public hasEnough(tries: readonly ITry[]): boolean {
        const promises = this.ledger.myPromises;
        return promises.length === 0 || tries.some((attempt) => weighPromises(promises, attempt.deeds).breaks === 0);
    }

    public rankAnswer(cardUuid: string): number {
        const card = new BotBoardView(this.player.game, this.player).visibleCard(cardUuid);
        if (!card) {
            return 0;
        }
        const about = this.ledger.myPromises.filter(({ term }) => isAbout(term, card));
        if (about.some(({ term }) => term.kind === DealTermKind.NoAttack)) {
            // a bot that may break its word wants to know what it would gain
            return this.persona.betrayal === BetrayalRule.WinsOrBigGain ? 0 : -1;
        }
        return about.some(({ term }) => term.kind !== DealTermKind.ChoosePlayer) ? 1 : 0;
    }

    /**
     * Of the answers to a prompt, those the bot's word leaves it: the player it said it would choose, or promised what the
     * prompt gives, and not a unit or a player it said it would leave alone, unless what it does to them does them good. All
     * of them when nothing else is left.
     */
    public honestAnswers(choices: IBotChoice[]): IBotChoice[] {
        const promises = this.ledger.myPromises.map(({ term }) => term);
        if (promises.length === 0) {
            return choices;
        }
        return this.promisedPlayer(choices, promises) ?? this.withoutSpared(this.withoutForcedAmbush(choices, promises), promises);
    }

    /** An Ambush has to attack once it is triggered: it is passed up while all it could attack are to be left alone */
    private withoutForcedAmbush(choices: IBotChoice[], promises: readonly IDealTerm[]): IBotChoice[] {
        const view = new BotBoardView(this.player.game, this.player);
        const spared = promises.filter((term) => term.kind === DealTermKind.NoAttack);
        const buttons = (this.player.currentPrompt().buttons ?? []) as IButtonWithSourceCard[];
        const forced = buttons.filter(({ text, label, sourceCard }) => {
            const unit = (label ?? text).startsWith(TextHelper.Ambush) && sourceCard ? view.visibleCard(sourceCard.uuid) : null;
            const targets = unit?.isUnit() ? view.likelyAttackTargets(unit).filter((target) => target.isUnit()) : [];
            return targets.length > 0 && targets.every((target) => spared.some((term) => isAbout(term, target)));
        });
        const rest = choices.filter((choice) => !forced.some(({ arg }) => arg === choice.command.args[0]));
        return rest.some((choice) => !choice.isCancel) ? rest : choices;
    }

    /**
     * At a prompt that chooses players, the buttons of those its word is about: it promised to choose them, or what the prompt
     * gives. Once they are selected, what is left is whom to choose beside them, if it asks for more. Null at any other prompt.
     */
    private promisedPlayer(choices: IBotChoice[], promises: readonly IDealTerm[]): IBotChoice[] | null {
        const buttonsOf = (player: Player) => choices.filter((choice) => choice.kind === BotChoiceKind.Button && (choice.label === player.name || choice.label.endsWith(`: ${player.name}`)));
        const players = this.player.game.getPlayers();
        if (players.filter((player) => buttonsOf(player).length > 0).length < 2) {
            return null;
        }
        const text = this.player.currentPrompt().menuTitle ?? '';
        const gifts = giftsInEffect(text);
        const isMeant = ({ kind, gift }: IDealTerm) => kind === DealTermKind.ChoosePlayer || (kind === DealTermKind.Give && gifts.includes(gift));
        const buttons = players.filter((player) => promises.some((term) => term.player === player.id && isMeant(term))).flatMap(buttonsOf);
        if (buttons.length === 0) {
            return null;
        }
        const isFull = choices.filter(({ selected }) => selected).length >= (playersAskedFor(text) ?? Number.POSITIVE_INFINITY);
        const waiting = buttons.filter(({ selected }) => !selected);
        if (waiting.length > 0 && !isFull) {
            return waiting;
        }
        // a click on one that is selected would take it back
        const rest = choices.filter((choice) => (isFull ? choice.isDone : !buttons.includes(choice)));
        return rest.length > 0 ? rest : null;
    }

    private withoutSpared(choices: IBotChoice[], promises: readonly IDealTerm[]): IBotChoice[] {
        const { polarity, kind } = readEffect(this.player.currentPrompt().menuTitle ?? '');
        if (polarity === EffectPolarity.Beneficial && kind !== EffectKind.Attack) {
            return choices;
        }
        const view = new BotBoardView(this.player.game, this.player);
        const spared = promises.filter((term) => term.kind === DealTermKind.NoAttack);
        const rest = choices.filter((choice) => {
            const card = choice.cardUuid ? view.visibleCard(choice.cardUuid) : null;
            return !card || !spared.some((term) => isAbout(term, card));
        });
        return rest.some((choice) => !choice.isCancel) ? rest : choices;
    }
}

/** Whether a term is about a card: the unit it names, or any unit or the base of the player it names */
function isAbout(term: IDealTerm, card: Card): boolean {
    if (term.unit) {
        return isUnitMeant(term.unit, card);
    }
    return card.controller.id === term.player && (card.isUnit() || card.isBase());
}
