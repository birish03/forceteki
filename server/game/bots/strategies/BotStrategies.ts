import { Contract } from '../../core/utils/Contract';
import { BotStrategyName } from './BotStrategyName';
import type { IDiplomatStrategyOptions, IStanceSource } from './DiplomatStrategy';
import { DiplomatStrategy } from './DiplomatStrategy';
import { HardStrategy } from './HardStrategy';
import type { IBotStrategy } from './IBotStrategy';
import { RandomStrategy } from './RandomStrategy';
import { RulesOfThumbStrategy } from './RulesOfThumbStrategy';

/** Whether `name` names a bot strategy */
export function isBotStrategyName(name: string): name is BotStrategyName {
    return (Object.values(BotStrategyName) as string[]).includes(name);
}

/**
 * A new strategy for one seat. Each seat gets its own, since a strategy may remember things about its own game.
 * `options` sets how a Hard or Diplomat bot thinks (the other strategies take none), and `stanceSource` is where a
 * Diplomat's plans come from: without one it plays as Hard.
 */
export function createBotStrategy(name: BotStrategyName, options?: IDiplomatStrategyOptions, stanceSource: IStanceSource | null = null): IBotStrategy {
    switch (name) {
        case BotStrategyName.Random:
            return new RandomStrategy();
        case BotStrategyName.RulesOfThumb:
            return new RulesOfThumbStrategy();
        case BotStrategyName.Hard:
            return new HardStrategy(options);
        case BotStrategyName.Diplomat:
            return new DiplomatStrategy(stanceSource, options);
        default:
            Contract.fail(`Unknown bot strategy '${name}'`);
    }
}
