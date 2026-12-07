import { Contract } from '../../core/utils/Contract';
import { BotStrategyName } from './BotStrategyName';
import { HardStrategy } from './HardStrategy';
import type { IBotStrategy } from './IBotStrategy';
import { RandomStrategy } from './RandomStrategy';
import { RulesOfThumbStrategy } from './RulesOfThumbStrategy';

/** Whether `name` names a bot strategy */
export function isBotStrategyName(name: string): name is BotStrategyName {
    return (Object.values(BotStrategyName) as string[]).includes(name);
}

/** A new strategy for one seat. Each seat gets its own, since a strategy may remember things about its own game. */
export function createBotStrategy(name: BotStrategyName): IBotStrategy {
    switch (name) {
        case BotStrategyName.Random:
            return new RandomStrategy();
        case BotStrategyName.RulesOfThumb:
            return new RulesOfThumbStrategy();
        case BotStrategyName.Hard:
            return new HardStrategy();
        default:
            Contract.fail(`Unknown bot strategy '${name}'`);
    }
}
