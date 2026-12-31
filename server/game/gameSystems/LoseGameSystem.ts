import type { AbilityContext } from '../core/ability/AbilityContext.js';
import { MetaEventName } from '../core/Constants.js';
import type { IPlayerTargetSystemProperties } from '../core/gameSystem/PlayerTargetSystem.js';
import { PlayerTargetSystem } from '../core/gameSystem/PlayerTargetSystem.js';
import type { Player } from '../core/Player.js';
import { formatUsesElimination } from '../core/GameFormats.js';

export interface ILoseGameProperties extends IPlayerTargetSystemProperties {
    target: Player;
}

export class LoseGameSystem<TContext extends AbilityContext = AbilityContext> extends PlayerTargetSystem<TContext, ILoseGameProperties> {
    public override readonly name = 'loseGame';
    public override readonly eventName = MetaEventName.GameLost;
    public override readonly effectDescription = 'lose the game';

    public eventHandler(event: any): void {
        const player = event.player as Player;
        // 2v2 Twin Suns: the whole team loses, so the other team wins at once (RULES.md T10, upstream ruling R50)
        if (player.game.isTeamGame) {
            player.game.endGame(player.game.getPlayers().filter((other) => player.isOpponentOf(other)), event.endGameReason);
            return;
        }
        // Twin Suns: the player is eliminated and the others play on (CR 11.3)
        if (formatUsesElimination(player.game.format)) {
            player.game.eliminatePlayerLeavingGame(player);
            return;
        }
        player.game.endGame(player.getSingleOpponent(), event.endGameReason);
    }

    public override defaultTargets(context: TContext): Player[] {
        return [context.player];
    }

    protected override addPropertiesToEvent(event, player: Player, context: TContext, additionalProperties: Partial<ILoseGameProperties> = {}): void {
        super.addPropertiesToEvent(event, player, context, additionalProperties);
        event.endGameReason = context.source.title;
    }
}
