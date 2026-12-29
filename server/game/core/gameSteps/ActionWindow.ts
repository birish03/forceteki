import { UiPrompt } from './prompts/UiPrompt.js';
import { ClaimCounterType, EffectName, EventName, SnapshotType, SubStepCheck } from '../Constants.js';
import { Contract } from '../utils/Contract.js';
import type { Game } from '../Game.js';
import type { Player } from '../Player.js';
import type { Card } from '../card/Card.js';
import type { IPlayerPromptStateProperties } from '../PlayerPromptState.js';
import type { AbilityResolver } from './AbilityResolver.js';
import type { AbilityContext } from '../ability/AbilityContext.js';
import { PromptType, type IButton } from './PromptInterfaces.js';
import type { SnapshotManager } from '../snapshot/SnapshotManager.js';
import { SnapshotTimepoint } from '../snapshot/SnapshotInterfaces.js';
import type { IPlayPermission } from '../ongoingEffect/effectImpl/PlayPermission.js';
import { PlayPermissionHelpers } from '../ongoingEffect/effectImpl/PlayPermission.js';
import { getTriggerSourceCardSummary } from './abilityWindow/TriggerWindowBase.js';

export class ActionWindow extends UiPrompt {
    public static readonly title = 'Action Window';
    public static readonly windowName = 'action';

    private readonly actionNumber: number;
    private readonly activePlayer: Player;
    private readonly snapshotManager: SnapshotManager;

    public constructor(
        game: Game,
        actionNumber: number,
        snapshotManager: SnapshotManager
    ) {
        super(game);
        this.snapshotManager = snapshotManager;
        this.actionNumber = actionNumber;

        this.activePlayer = this.game.actionPhaseActivePlayer;

        // always restart the player's action timer when their action starts, unless the action is being restarted by
        // a cost payment recovery undo (in which case the paused timer resumes when the player is prompted)
        if (!this.game.resumeActionTimerAfterRollback) {
            this.activePlayer.actionTimer.stop();
        }

        Contract.assertNotNullLike(this.activePlayer);
    }

    public override activeCondition(player: Player) {
        return player === this.activePlayer;
    }

    public override onCardClicked(player: Player, card: Card) {
        if (player !== this.activePlayer) {
            return false;
        }

        const legalActions = this.getCardLegalActions(card, this.activePlayer);
        if (legalActions.length === 0) {
            return false;
        }

        if (legalActions.length === 1) {
            const action = legalActions[0];
            const requiresConfirmation = action.isActionAbility() && action.requiresConfirmation;
            const context = action.createContext(player);
            const targetPrompts = action.targetResolvers.some((targetResolver) => targetResolver.getChoosingPlayer(context) === player);
            if (!requiresConfirmation || action.getCosts(context).some((cost) => cost.promptsPlayer) || targetPrompts) {
                this.resolveAbility(context);
                return true;
            }
        }

        this.game.promptWithActionSelection(player, {
            title: legalActions.every((action) => action.isPlayCardAbility())
                ? `Choose how to play ${card.title}`
                : `Choose an action for ${card.title}`,
            sourceCardName: card.title,
            choices: legalActions.map((action) => {
                const context = action.createContext(player);
                const gainAbilitySource = action.isCardAbility() && !action.printedAbility ? action.gainAbilitySource : null;
                const sourceCard = gainAbilitySource ?? card;
                return {
                    title: action.getTitle(context),
                    sourceCard: getTriggerSourceCardSummary(sourceCard),
                    hasLegalEffects: action.hasAnyLegalEffects(context, SubStepCheck.All),
                    gained: sourceCard !== card,
                    handler: () => this.resolveAbility(action.createContext(player))
                };
            })
        });

        return true;
    }

    private resolveAbility(context: AbilityContext) {
        const resolver = this.game.resolveAbility(context);
        this.game.queueSimpleStep(() => {
            if (resolver.resolutionCommitted) {
                this.postResolutionUpdate(resolver);
            }
        }, `Check and pass priority for ${resolver.context.ability}`);
    }

    private postResolutionUpdate(resolver: AbilityResolver) {
        // taking an action ends the current run of consecutive passes (CR 11.2.4)
        this.game.actionPhasePassStreak = [];

        this.complete();
    }

    public override continue() {
        this.checkUpdateSnapshot();

        // TODO: do we need promptedActionWindows?
        if (!this.activePlayer.promptedActionWindows[ActionWindow.windowName]) {
            this.pass();
        }

        const completed = super.continue();

        if (!completed) {
            this.highlightSelectableCards();
            this.game.currentActionWindow = this;
        } else {
            this.game.currentActionWindow = null;
        }
        return completed;
    }

    // TODO: see if there's better logic for determining when and how to advance the turn, take new snapshots, etc.
    private checkUpdateSnapshot() {
        if (
            this.snapshotManager.currentSnapshottedTimepointType !== SnapshotTimepoint.Action ||
            this.snapshotManager.currentSnapshottedAction !== this.actionNumber
        ) {
            this.snapshotManager.moveToNextTimepoint(SnapshotTimepoint.Action);
            this.snapshotManager.takeSnapshot({
                type: SnapshotType.Action,
                playerId: this.activePlayer.id
            });
        }
    }

    public override activePromptInternal(player: Player): IPlayerPromptStateProperties {
        const { mustTakeCardAction, overrideActionPromptTitle } = this.getSelectableCards();
        return {
            menuTitle: overrideActionPromptTitle ?? 'Choose an action',
            buttons: this.getActionButtons(mustTakeCardAction),
            promptTitle: ActionWindow.title,
            promptUuid: this.uuid,
            promptType: PromptType.ActionWindow
        };
    }

    private getActionButtons(mustTakeCardAction: boolean): IButton[] {
        const mustClaimToken = this.game.hasUnclaimedClaimableCounter();

        const buttons: IButton[] = [
            { text: 'Pass', arg: 'pass', disabled: mustTakeCardAction || mustClaimToken },
        ];
        for (const counterType of this.game.claimCounterTypes) {
            if (!this.game.isCounterClaimed(counterType)) {
                buttons.push({ ...ActionWindow.claimCounterButtonByType[counterType], disabled: mustTakeCardAction });
            }
        }
        if (this.game.manualMode) {
            buttons.unshift({ text: 'Manual Action', arg: 'manual', disabled: mustTakeCardAction });
        }
        return buttons;
    }

    /** A menu command is only accepted if the matching button is currently offered to the player and enabled */
    private isMenuCommandAvailable(choice: string): boolean {
        const { mustTakeCardAction } = this.getSelectableCards();
        return this.getActionButtons(mustTakeCardAction).some((button) => button.arg === choice && !button.disabled);
    }

    public override waitingPrompt() {
        // with several opponents, say which one is taking their turn
        const waitingFor = this.game.getPlayers().length > 2 ? this.activePlayer.name : 'opponent';
        return { menuTitle: `Waiting for ${waitingFor} to take an action or pass` };
    }

    public override menuCommand(player: Player, choice: string, uuid: string) {
        Contract.assertTrue(this.isMenuCommandAvailable(choice), () => `Menu command '${choice}' is not available to player ${player.name} in the current action window`);

        switch (choice) {
            // case 'manual':
            //     this.game.promptForSelect(this.activePlayer, {
            //         source: 'Manual Action',
            //         activePrompt: 'Which ability are you using?',
            //         zone: WildcardZoneName.Any,
            //         controller: RelativePlayer.Self,
            //         cardCondition: (card) => card.isFaceup() || card.canBeSmuggled(),
            //         onSelect: (player, card) => {
            //             this.game.addMessage('{0} uses {1}\'s ability', player, card);
            //             this.setPassStatus(false);
            //             return true;
            //         }
            //     });
            //     return true;

            case 'pass':
                this.pass();
                return true;

            default: {
                const counterType = ActionWindow.claimCounterTypeByCommand.get(choice);
                Contract.assertNotNullLike(counterType, `Unknown menu command: ${choice}`);
                this.claimCounter(counterType);
                return true;
            }
        }
    }

    public pass(showMessage = true) {
        if (showMessage) {
            this.game.addMessage('{0} passes', this.activePlayer);
        }

        // Claiming a counter also counts as passing. A player who claimed one has already passed for the rest of the
        // phase (passedActionPhase) and takes no more turns (CR 12.5.3).
        const passStreak = [...this.game.actionPhasePassStreak, this.activePlayer];
        this.game.actionPhasePassStreak = passStreak;

        // The action phase ends once every player still taking actions has passed consecutively (CR 11.2.4)
        const actionPhaseEnds = this.game.getPlayers()
            .every((player) => player.isEliminated || player.passedActionPhase || passStreak.includes(player));
        if (actionPhaseEnds) {
            for (const player of this.game.getPlayers()) {
                player.passedActionPhase = true;
            }
        }

        this.complete();

        // if (!this.activePlayer.opponent) {
        //     this.attemptComplete();
        //     return;
        // }

        // // TODO: is this right? need to investigate for e.g. Leia hero ability
        // if (this.activePlayerConsecutiveActions > 1) {
        //     this.markBonusActionsTaken();
        // }
    }

    /** The action window's button that claims each counter, and the menu command it sends */
    private static readonly claimCounterButtonByType: Record<ClaimCounterType, Pick<IButton, 'text' | 'arg'>> = {
        [ClaimCounterType.Initiative]: { text: 'Claim Initiative', arg: 'claimInitiative' },
        // eslint-disable-next-line forceteki/no-raw-token-text -- "Plan" refers to the TwinSuns Plan counter, not the Plan trait
        [ClaimCounterType.Plan]: { text: 'Claim Plan', arg: 'claimPlan' },
        [ClaimCounterType.Blast]: { text: 'Claim Blast', arg: 'claimBlast' },
        [ClaimCounterType.Credit]: { text: 'Claim Credit', arg: 'claimCredit' },
        // eslint-disable-next-line forceteki/no-raw-token-text -- "Restore" refers to the house rules' Restore counter, not the Restore keyword
        [ClaimCounterType.Restore]: { text: 'Claim Restore', arg: 'claimRestore' },
    };

    private static readonly claimCounterTypeByCommand = new Map<string, ClaimCounterType>(
        Object.entries(ActionWindow.claimCounterButtonByType).map(([counterType, button]) => [button.arg, counterType as ClaimCounterType])
    );

    private static readonly claimCounterMessageByType: Record<ClaimCounterType, string> = {
        [ClaimCounterType.Initiative]: '{0} claims initiative and passes',
        // eslint-disable-next-line forceteki/no-raw-token-text -- "Plan" refers to the TwinSuns Plan counter, not the Plan trait
        [ClaimCounterType.Plan]: '{0} claims the Plan counter and passes',
        [ClaimCounterType.Blast]: '{0} claims the Blast counter and passes',
        [ClaimCounterType.Credit]: '{0} claims the Credit counter and passes',
        // eslint-disable-next-line forceteki/no-raw-token-text -- "Restore" refers to the house rules' Restore counter, not the Restore keyword
        [ClaimCounterType.Restore]: '{0} claims the Restore counter and passes',
    };

    public claimCounter(counterType: ClaimCounterType) {
        this.game.addMessage(ActionWindow.claimCounterMessageByType[counterType], this.activePlayer);
        this.game.claimCounter(this.activePlayer, counterType);

        // Calls this.complete()
        this.pass(false);
    }

    public override complete() {
        this.game.emitEvent(EventName.OnActionTaken, null, {
            player: this.activePlayer,
            actionNumber: this.actionNumber
        });

        // this.teardownBonusActions();
        super.complete();
    }

    protected override highlightSelectableCards() {
        const { cardsWithLegalActions: selectableCards } = this.getSelectableCards();

        this.activePlayer.setSelectableCards(selectableCards);
        for (const player of this.game.getPlayers()) {
            if (player !== this.activePlayer) {
                player.setSelectableCards([]);
            }
        }
    }

    private getSelectableCards() {
        let allPossibleCards: Card[] = this.game.findAnyCardsInPlay();
        allPossibleCards = allPossibleCards.concat(
            // every player's: an effect may let the player play a card from another's, in 2v2 their teammate's too (Stolen AT-Hauler)
            ...this.activePlayer.playersInTurnOrder.map((player) => player.discardZone.cards),
            this.activePlayer.resourceZone.cards,
            this.activePlayer.handZone.cards,
            this.activePlayer.baseZone.cards
        );

        let overrideActionPromptTitle: string | undefined;
        let mustTakeCardAction = false;
        const cardsWithLegalActions: Card[] = [];
        for (const card of allPossibleCards) {
            const legalActions = this.getCardLegalActions(card, this.activePlayer);
            if (card.hasOngoingEffect(EffectName.MustAttack) && legalActions.some((action) => action.isAttackAction())) {
                mustTakeCardAction = true;
                overrideActionPromptTitle = `You must attack with ${card.title} because of ${card.getOngoingEffectSources(EffectName.MustAttack)[0].title}`;
                cardsWithLegalActions.splice(0, cardsWithLegalActions.length, card);
                break;
            } else if (legalActions.length > 0) {
                cardsWithLegalActions.push(card);
            }
        }

        return { cardsWithLegalActions, mustTakeCardAction, overrideActionPromptTitle };
    }

    // IMPORTANT: the below code is referenced in the debugging guide (docs/debugging-guide.md). If you make changes here, make sure to update that document as well.
    private getCardLegalActions(card: Card, player: Player) {
        const actions = card.getActions();
        const legalActions = actions.filter((action) => action.meetsRequirements(action.createContext(player)) === '');

        // Show one button per source for gained abilities from multiple copies of the same card, and one button
        // for equivalent play permissions (e.g. two Boga triggers on the same card).
        // Deduplicating after the requirements filter keeps a copy at its use limit from hiding a usable one.
        const seenGainedSources = new Set<string>();
        const seenPermissionActions: { title: string; permission: IPlayPermission }[] = [];
        return legalActions.filter((action) => {
            if (action.isPlayCardAbility() && action.playPermission) {
                const title = action.getTitle(action.createContext(player));
                const permission = action.playPermission;
                if (seenPermissionActions.some((seen) => seen.title === title && PlayPermissionHelpers.isEquivalent(seen.permission, permission))) {
                    return false;
                }
                seenPermissionActions.push({ title, permission });
                return true;
            }

            const gainAbilitySource = action.isCardAbility() && !action.printedAbility ? action.gainAbilitySource : null;
            if (!gainAbilitySource) {
                return true;
            }
            if (seenGainedSources.has(gainAbilitySource.internalName)) {
                return false;
            }
            seenGainedSources.add(gainAbilitySource.internalName);
            return true;
        });
    }

    // markBonusActionsTaken() {
    //     if (this.bonusActions) {
    //         this.bonusActions[this.activePlayer.uuid].actionsTaken = true;
    //     }
    // }

    // attemptComplete() {
    //     if (!this.activePlayer.opponent) {
    //         this.complete();
    //     }

    //     if (!this.checkBonusActions()) {
    //         this.complete();
    //     }
    // }

    // TODO: this "bonus actions" code from L5R is for a case where a card lets a user take extra actions out of sequence.
    // Leaving it here in case we ever have something similar

    // checkBonusActions() {
    //     if (!this.bonusActions) {
    //         if (!this.setupBonusActions()) {
    //             return false;
    //         }
    //     }

    //     const player1 = this.game.initiativePlayer();
    //     const player2 = player1.opponent;

    //     const p1 = this.bonusActions[player1.uuid];
    //     const p2 = this.bonusActions[player2.uuid];

    //     if (p1.actionCount > 0) {
    //         if (!p1.actionsTaken) {
    //             this.game.addMessage('{0} has a bonus action during resolution!', player1);
    //             this.prevPlayerPassed = false;
    //             // Set the current player to player1
    //             if (this.activePlayer !== player1) {
    //                 this.activePlayer = player1;
    //             }
    //             return true;
    //         }
    //     }
    //     if (p2.actionCount > 0) {
    //         if (!p2.actionsTaken) {
    //             this.game.addMessage('{0} has a bonus action during resolution!', player2);
    //             this.prevPlayerPassed = false;
    //             // Set the current player to player2
    //             if (this.activePlayer !== player2) {
    //                 this.activePlayer = player2;
    //             }
    //             return true;
    //         }
    //     }

    //     return false;
    // }

    // setupBonusActions() {
    //     const player1 = this.game.initiativePlayer;
    //     const player2 = player1.opponent;
    //     let p1ActionsPostWindow = player1.sumEffects(EffectName.AdditionalActionAfterWindowCompleted);
    //     let p2ActionsPostWindow = player2.sumEffects(EffectName.AdditionalActionAfterWindowCompleted);

    //     this.bonusActions = {
    //         [player1.uuid]: {
    //             actionCount: p1ActionsPostWindow,
    //             actionsTaken: false
    //         },
    //         [player2.uuid]: {
    //             actionCount: p2ActionsPostWindow,
    //             actionsTaken: false
    //         },
    //     };

    //     return p1ActionsPostWindow + p2ActionsPostWindow > 0;
    // }

    // teardownBonusActions() {
    //     this.bonusActions = undefined;
    // }
}
