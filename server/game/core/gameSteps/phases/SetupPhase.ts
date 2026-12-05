import { Helpers } from '../../utils/Helpers';
import type { Game } from '../../Game';
import { Phase, PhaseInitializeMode } from './Phase';
import { SimpleStep } from '../SimpleStep';
import { ResourcePrompt } from '../prompts/ResourcePrompt';
import { MulliganPrompt } from '../prompts/MulliganPrompt';
import { AlertType, ClaimCounterType, PhaseName, SnapshotType } from '../../Constants';
import { PromptType } from '../PromptInterfaces';
import type { SnapshotManager } from '../../snapshot/SnapshotManager';
import { SnapshotTimepoint } from '../../snapshot/SnapshotInterfaces';
import type { IStep } from '../IStep';
import { TriggerHandlingMode } from '../../event/EventWindow';
import { DrawSystem } from '../../../gameSystems/DrawSystem';
import type { Player } from '../../Player';
import { ShuffleDeckSystem } from '../../../gameSystems/ShuffleDeckSystem';

export class SetupPhase extends Phase {
    public constructor(game: Game, snapshotManager: SnapshotManager, initializeMode: PhaseInitializeMode = PhaseInitializeMode.Normal) {
        super(game, PhaseName.Setup, snapshotManager);

        const setupStep: IStep[] = [];
        if (initializeMode !== PhaseInitializeMode.RollbackToWithinPhase) {
            setupStep.push(
                new SimpleStep(game, () => this.announceHouseRules(), 'announceHouseRules'),
                new SimpleStep(game, () => this.chooseFirstPlayer(), 'chooseFirstPlayer'),
                new SimpleStep(game, () => this.drawStartingHands(), 'drawStartingHands'),
                new SimpleStep(game, () => this.takeSnapshot(SnapshotTimepoint.Mulligan), 'takeSnapshotBeforeMulligan'),
            );
        }

        const mulliganStep: IStep[] = [];
        if (initializeMode !== PhaseInitializeMode.RollbackToWithinPhase || snapshotManager.currentSnapshottedTimepointType === SnapshotTimepoint.Mulligan) {
            mulliganStep.push(
                // the player with the initiative decides first; their opponent may wait to see what they chose
                new MulliganPrompt(game, { initiativePlayerChoosesFirst: true }),
                new SimpleStep(game, () => this.takeSnapshot(SnapshotTimepoint.SetupResource), 'takeSnapshotBeforeResource'),
            );
        }

        this.initialise(
            [
                ...setupStep,
                ...mulliganStep,
                // the rules give the setup's resource step no order, so both players choose at once, both on the clock
                new ResourcePrompt(game, 2, { resetActionTimerOnComplete: true })
            ],
            initializeMode
        );
    }

    private takeSnapshot(timepoint: SnapshotTimepoint.Mulligan | SnapshotTimepoint.SetupResource) {
        this.snapshotManager.moveToNextTimepoint(timepoint);
        this.game.getPlayers().forEach((player) => {
            this.snapshotManager.takeSnapshot({
                type: SnapshotType.Action,
                playerId: player.id
            });
        });
    }

    /** Tells everyone at the table the house rules the lobby's host added, if any */
    private announceHouseRules() {
        const rules: string[] = [];
        if (this.game.houseRules.extraBaseHp > 0) {
            rules.push(`every base has ${this.game.houseRules.extraBaseHp} extra HP`);
        }
        const extraCounters = [
            this.game.claimCounterTypes.includes(ClaimCounterType.Credit) ? 'Credit' : null,
            // eslint-disable-next-line forceteki/no-raw-token-text -- "Restore" refers to the house rules' Restore counter, not the Restore keyword
            this.game.claimCounterTypes.includes(ClaimCounterType.Restore) ? 'Restore' : null,
        ].filter((counter) => counter !== null);
        if (extraCounters.length > 0) {
            rules.push(`the ${extraCounters.join(' and ')} ${extraCounters.length > 1 ? 'counters' : 'counter'} can be claimed too`);
        }
        if (rules.length > 0) {
            this.game.addAlert(AlertType.Notification, `House rules: ${rules.join('; ')}`);
        }
    }

    private chooseFirstPlayer() {
        let firstPlayer: Player;
        let activePromptTitle;

        if (this.game.preselectedFirstPlayerId) {
            // Loser of previous game gets to choose
            firstPlayer = this.game.getPlayerById(this.game.preselectedFirstPlayerId);
            activePromptTitle = 'You lost the previous game. Choose the player to start with initiative:';
        } else {
            // Random selection (coin flip)
            firstPlayer = Helpers.randomItem(this.game.getPlayers(), this.game.randomGenerator);
            activePromptTitle = 'You won the flip. Choose the player to start with initiative:';
        }

        // Any player may be given the initiative: with one other player the choice is 'Opponent'; with several, each is
        // offered by name, clockwise. In 2v2 Twin Suns that includes the teammate.
        const otherPlayers = this.game.getPlayersInTurnOrder(firstPlayer).slice(1);
        const otherPlayerChoices = otherPlayers.length === 1 ? ['Opponent'] : otherPlayers.map((player) => player.name);

        this.game.promptWithHandlerMenu(firstPlayer, {
            promptType: PromptType.Initiative,
            activePromptTitle,
            source: 'choose initiative player',
            choices: ['Yourself', ...otherPlayerChoices],
            resetActionTimerOnComplete: true,
            handlers: [
                () => {
                    this.game.initiativePlayer = firstPlayer;
                },
                ...otherPlayers.map((player) => () => {
                    this.game.initiativePlayer = player;
                })
            ]
        });
    }

    private drawStartingHands() {
        for (const player of this.game.getPlayers()) {
            this.game.addMessage('{0} is shuffling their deck', player);
            new ShuffleDeckSystem({ target: player })
                .resolve(
                    player,
                    this.game.getFrameworkContext(player),
                    TriggerHandlingMode.ResolvesTriggers
                );

            this.game.addMessage('{0} draws {1} cards in their starting hand', player, player.getStartingHandSize());
            new DrawSystem({ amount: player.getStartingHandSize() })
                .resolve(
                    player,
                    this.game.getFrameworkContext(player),
                    TriggerHandlingMode.ResolvesTriggers
                );
        }
    }
}
