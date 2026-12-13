import type { DealKeeper } from '../llm/DealKeeper';
import type { IStance, IStanceWeights } from '../llm/Stance';
import { DEFAULT_STANCE_WEIGHTS, stanceBias } from '../llm/Stance';
import type { IBotBias } from './BotBias';
import { BotStrategyName } from './BotStrategyName';
import type { IHardStrategyOptions, ITryJudge } from './HardStrategy';
import { HardStrategy } from './HardStrategy';
import type { IBotChoice } from '../BotChoices';
import type { IBotDecisionContext, IBotThinking } from './IBotStrategy';

/** Where an LLM bot's plan comes from */
export interface IStanceSource {

    /** The plan to play by now: null while there is none, or the last is out of date */
    readonly stance: IStance | null;

    /** How much each opponent counts for how they have treated the bot (L4), against 1 as usual, by player id */
    readonly grudges?: ReadonlyMap<string, number>;

    /** Holds the bot to its deals (L4): null when it makes none */
    readonly dealKeeper?: DealKeeper | null;

    /**
     * Self-play only, where the other players don't leave the model time to think: called before each of the bot's
     * actions, which waits for it. In a lobby no move ever waits for the model, so its source has none.
     */
    prepareAsync?(context: IBotDecisionContext): Promise<void>;
}

export interface IDiplomatStrategyOptions extends IHardStrategyOptions {

    /** How far the plan leans its choices (the parts that differ from {@link DEFAULT_STANCE_WEIGHTS}) */
    stanceWeights?: Partial<IStanceWeights>;
}

/**
 * Track L: the moving side of an LLM bot. It is Hard, with its board score leaning towards the plan its model last made and
 * away from those who have treated it well, and its moves held to its deals ({@link DealKeeper}). It never waits for the
 * model: it plays by whatever plan there is, and exactly as Hard without a plan, a grudge or a deal.
 */
export class DiplomatStrategy extends HardStrategy {
    public override readonly name: BotStrategyName = BotStrategyName.Diplomat;

    private readonly source: IStanceSource | null;
    private readonly stanceWeights: Readonly<IStanceWeights>;

    /** The {@link DealKeeper.version} it chose its action by, and that action's number */
    private planned = { version: -1, actionNumber: -1 };

    public constructor(source: IStanceSource | null, options: IDiplomatStrategyOptions = {}) {
        super(options);
        this.source = source;
        this.stanceWeights = { ...DEFAULT_STANCE_WEIGHTS, ...options.stanceWeights };
    }

    public override async chooseAsync(choices: IBotChoice[], context: IBotDecisionContext, thinking: IBotThinking): Promise<IBotChoice | null> {
        if (this.source?.prepareAsync && this.isActionWindow(context)) {
            await this.source.prepareAsync(context);
        }
        const choice = await super.chooseAsync(choices, context, thinking);
        this.notePlan(context);
        return choice;
    }

    public override choose(choices: IBotChoice[], context: IBotDecisionContext): IBotChoice {
        const choice = super.choose(choices, context);
        this.notePlan(context);
        return choice;
    }

    private notePlan(context: IBotDecisionContext): void {
        if (this.isActionWindow(context)) {
            this.planned = { version: this.source?.dealKeeper?.version ?? -1, actionNumber: context.game.actionNumber };
        }
    }

    protected override biasFor(_context: IBotDecisionContext): IBotBias | null {
        const stance = this.source?.stance;
        const bias = stance ? stanceBias(stance, this.stanceWeights) : null;
        const grudges = this.source?.grudges;
        if (!grudges || [...grudges.values()].every((weight) => weight === 1)) {
            return bias;
        }
        return {
            unitBonuses: bias?.unitBonuses ?? new Map(),
            handCardBonuses: bias?.handCardBonuses ?? new Map(),
            playerWeights: new Map([...grudges].map(([playerId, weight]) => [playerId, weight * (bias?.playerWeights.get(playerId) ?? 1)])),
        };
    }

    protected override judgeFor(_context: IBotDecisionContext): ITryJudge | null {
        return this.source?.dealKeeper ?? null;
    }

    /** A deal struck since it chose its action may rule out what it meant to do with it */
    protected override answerFollowUp(choices: IBotChoice[], context: IBotDecisionContext): IBotChoice {
        const dealKeeper = this.source?.dealKeeper;
        if (dealKeeper && dealKeeper.version !== this.planned.version) {
            this.plan = [];
            this.taking = null;
        }
        return super.answerFollowUp(choices, context);
    }

    protected override unplannedAnswers(choices: IBotChoice[], context: IBotDecisionContext): IBotChoice[] {
        const dealKeeper = this.source?.dealKeeper;
        if (!dealKeeper || (this.taking && this.planned.actionNumber === context.game.actionNumber && dealKeeper.breaksDeal(this.taking))) {
            // it has made up its mind to break its word with this action
            return choices;
        }
        return dealKeeper.honestAnswers(choices);
    }
}
