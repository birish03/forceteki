import type { IStance, IStanceWeights } from '../llm/Stance';
import { DEFAULT_STANCE_WEIGHTS, stanceBias } from '../llm/Stance';
import type { IBotBias } from './BotBias';
import { BotStrategyName } from './BotStrategyName';
import type { IHardStrategyOptions } from './HardStrategy';
import { HardStrategy } from './HardStrategy';
import type { IBotChoice } from '../BotChoices';
import type { IBotDecisionContext, IBotThinking } from './IBotStrategy';

/** Where an LLM bot's plan comes from */
export interface IStanceSource {

    /** The plan to play by now: null while there is none, or the last is out of date */
    readonly stance: IStance | null;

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
 * Track L: the moving side of an LLM bot. It is Hard, with its board score leaning towards the plan its model last made.
 * It never waits for the model: it plays by whatever plan there is, and exactly as Hard without one.
 */
export class DiplomatStrategy extends HardStrategy {
    public override readonly name: BotStrategyName = BotStrategyName.Diplomat;

    private readonly source: IStanceSource | null;
    private readonly stanceWeights: Readonly<IStanceWeights>;

    public constructor(source: IStanceSource | null, options: IDiplomatStrategyOptions = {}) {
        super(options);
        this.source = source;
        this.stanceWeights = { ...DEFAULT_STANCE_WEIGHTS, ...options.stanceWeights };
    }

    public override async chooseAsync(choices: IBotChoice[], context: IBotDecisionContext, thinking: IBotThinking): Promise<IBotChoice | null> {
        if (this.source?.prepareAsync && this.isActionWindow(context)) {
            await this.source.prepareAsync(context);
        }
        return super.chooseAsync(choices, context, thinking);
    }

    protected override biasFor(_context: IBotDecisionContext): IBotBias | null {
        const stance = this.source?.stance;
        return stance ? stanceBias(stance, this.stanceWeights) : null;
    }
}
