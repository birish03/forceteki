import type { IScheduler } from '../../../utils/IScheduler';
import type { ILlmClient } from '../../../utils/llm/LlmClient';
import type { IStanceSource } from '../strategies/DiplomatStrategy';
import type { IBotDecisionContext } from '../strategies/IBotStrategy';
import { Diplomat } from './Diplomat';
import type { IBotPersona } from './Personas';
import type { IStance } from './Stance';

/** How often a Diplomat plans in self-play */
export enum SelfPlayPlanning {

    /** Before its first action of each round, so that its later actions play by a plan some actions old, as in a lobby */
    Round = 'round',

    /** Before every action */
    Action = 'action',

    /** Never: it plays as Hard, but for the grudges its persona holds */
    Never = 'never',
}

/** What a Diplomat asked its model in one self-play game */
export interface ISelfPlayPlanningStats {
    plans: number;
    planningMs: number;

    /** Why each question that got no plan didn't */
    failures: string[];

    /** Each plan as it was made, oldest first */
    stances: IStance[];
}

/**
 * Where a Diplomat's plans come from in self-play. Its game plays faster than any model answers, so unlike in a lobby the
 * game waits for each plan ({@link prepareAsync}).
 */
export class SelfPlayDiplomat implements IStanceSource {
    public readonly persona: IBotPersona;
    public readonly stats: ISelfPlayPlanningStats = { plans: 0, planningMs: 0, failures: [], stances: [] };

    private readonly client: ILlmClient | null;
    private readonly scheduler: IScheduler;
    private readonly planning: SelfPlayPlanning;
    private diplomat?: Diplomat;
    private lastPlannedRound = -1;

    /** `client` may be null for one that never plans */
    public constructor(persona: IBotPersona, client: ILlmClient | null, scheduler: IScheduler, planning: SelfPlayPlanning) {
        this.persona = persona;
        this.client = client;
        this.scheduler = scheduler;
        this.planning = planning;
    }

    public get stance(): IStance | null {
        return this.diplomat?.stance ?? null;
    }

    public get grudges(): ReadonlyMap<string, number> {
        return this.diplomat?.grudges ?? new Map();
    }

    public async prepareAsync({ game, player }: IBotDecisionContext): Promise<void> {
        this.diplomat ??= new Diplomat(game, player.id, this.persona, this.client, this.scheduler, {
            onError: (error) => {
                throw error;
            },
        });
        if (this.planning === SelfPlayPlanning.Never || (this.planning === SelfPlayPlanning.Round && this.lastPlannedRound === game.roundNumber)) {
            return;
        }

        this.lastPlannedRound = game.roundNumber;
        const started = this.scheduler.now();
        const stance = await this.diplomat.planAsync();
        this.stats.planningMs += this.scheduler.now() - started;
        this.stats.plans++;
        const { lastFailure } = this.diplomat;
        if (lastFailure) {
            this.stats.failures.push(`${lastFailure.failure}: ${lastFailure.detail}`);
        } else {
            this.stats.stances.push(stance);
        }
    }
}
