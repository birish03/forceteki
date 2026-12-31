import type { ITargetResult } from './TargetResolver';
import { TargetResolver } from './TargetResolver';
import type { IPlayerTargetResolver } from '../../../TargetInterfaces';
import type { AbilityContext } from '../AbilityContext';
import type { Player } from '../../Player';
import type { PlayerOrCardAbility } from '../PlayerOrCardAbility';
import { EventName } from '../../Constants';
import { MetaEventName } from '../../Constants';
import { RelativePlayer, TargetMode } from '../../Constants';
import { Contract } from '../../utils/Contract';
import { EnumHelpers } from '../../utils/EnumHelpers';
import { Helpers } from '../../utils/Helpers';
import { isArray } from 'underscore';
import { AggregateSystem } from '../../gameSystem/AggregateSystem';
import type { GameSystem } from '../../gameSystem/GameSystem';
import type { IPassAbilityHandler } from '../../gameSteps/AbilityResolver';

// This currently assumes that every player will always be a legal target for any effect it's given.
// TODO: Make a PlayerSelector class(see the use of property "selector" in CardTargetResolver) to help determine target legality. Use it to replace placeholder override functions below.
export class PlayerTargetResolver extends TargetResolver<IPlayerTargetResolver<AbilityContext>> {
    public constructor(name: string, properties: IPlayerTargetResolver<AbilityContext>, ability: PlayerOrCardAbility) {
        super(name, properties, ability);

        if (this.properties.immediateEffect) {
            this.properties.immediateEffect.setDefaultTargetFn((context) => context.targets[name]);
        }
    }

    public override hasLegalTarget(context: any): boolean {
        // Placeholder.
        return true;
    }

    protected override hasTargetsChosenByPlayerInternal(context: AbilityContext, player: Player = context.player) {
        return context.player.playersInTurnOrder.some((player) => {
            const contextCopy = this.getContextCopy(player, context);
            if (this.properties.immediateEffect && this.properties.immediateEffect.hasTargetsChosenByPlayer(contextCopy, player)) {
                return true;
            }
            if (this.dependentTarget) {
                return this.dependentTarget.hasTargetsChosenByPlayerInternal(contextCopy, player);
            }
            return false;
        });
    }

    private getContextCopy(player: Player, context: AbilityContext) {
        const contextCopy = context.copy();
        contextCopy.targets[this.name] = player;
        if (this.name === 'target') {
            contextCopy.target = player;
        }
        return contextCopy;
    }

    public override checkTarget(context: AbilityContext): boolean {
        if (!context.targets[this.name]) {
            return false;
        }
        if (isArray(context.targets[this.name])) {
            return context.targets[this.name].every((target) => context.game.getPlayers().includes(target));
        }
        return context.game.getPlayers().includes(context.targets[this.name]);
    }

    protected override resolveInternal(player: Player, context: AbilityContext, targetResults: ITargetResult, passPrompt?: IPassAbilityHandler) {
        if (this.properties.mode === TargetMode.MultiplePlayers && this.properties.numPlayers != null) {
            this.resolveExactNumberOfPlayers(player, context, targetResults, passPrompt);
            return;
        }

        const promptProperties = this.getDefaultProperties(context);

        let effectChoices: IPlayerTargetResolver<AbilityContext>['effectChoices'] = ((relativePlayer: RelativePlayer) => (relativePlayer === RelativePlayer.Self ? 'You' : 'Opponent'));
        if (this.properties.effectChoices) {
            effectChoices = this.properties.effectChoices;
        } else {
            const immediateEffectName = this.getImmediateEffectEventName(context);
            if (immediateEffectName === EventName.OnIndirectDamageDealtToPlayer) {
                effectChoices = (relativePlayer: RelativePlayer) => (relativePlayer === RelativePlayer.Self ? 'Deal indirect damage to yourself' : 'Deal indirect damage to opponent');
            } else if (immediateEffectName === EventName.OnCardsDiscardedFromHand) {
                effectChoices = (relativePlayer: RelativePlayer) => (relativePlayer === RelativePlayer.Self ? 'You discard' : 'Opponent discards');
            } else if (immediateEffectName === EventName.OnDiscardFromDeck) {
                effectChoices = (relativePlayer: RelativePlayer) => (relativePlayer === RelativePlayer.Self ? 'Your deck' : 'Opponent\'s deck');
            }
        }

        // the choosing player first, then every other player in turn order. With two players the labels are 'You' / 'Opponent';
        // with more, each other player's label also names them: 'Opponent: player2', or in 2v2 'Teammate: player3'
        const players = player.playersInTurnOrder;
        const choices: string[] = players.map((choice) => {
            const label = effectChoices(EnumHelpers.asRelativePlayer(player, choice), context);
            if (choice === player || players.length === 2) {
                return label;
            }
            return `${choice.isTeammateOf(player) ? this.asTeammateLabel(label) : label}: ${choice.name}`;
        });

        if (this.properties.mode === TargetMode.MultiplePlayers) { // Uses a HandlerMenuMultipleSelectionPrompt: handler takes an array of chosen items
            const activePromptTitle = typeof this.properties.activePromptTitle === 'function'
                ? this.properties.activePromptTitle(context)
                : this.properties.activePromptTitle || this.getDefaultPromptTitle(context, true);

            const multiSelect = true;
            const handler = (chosen: string[]) => {
                const chosenPlayers = chosen.map((choiceTitle) => {
                    const index = choices.indexOf(choiceTitle);
                    Contract.assertTrue(index >= 0, `Choice '${choiceTitle}' not found in choices: ${choices.join(', ')}`);
                    return players[index];
                });
                this.setTargetResult(context, chosenPlayers);
                return true;
            };

            const additionalButtons = this.getPassAndCancelButtons(targetResults, passPrompt);

            Object.assign(promptProperties, { activePromptTitle, choices, multiSelect, handler, additionalButtons });
        } else { // Uses a HandlerMenuPrompt: each choice gets its own handler, called right away when that choice is clicked
            const activePromptTitle = typeof this.properties.activePromptTitle === 'function'
                ? this.properties.activePromptTitle(context)
                : this.properties.activePromptTitle || this.getDefaultPromptTitle(context, false);
            const handlers = players.map(
                (chosenPlayer) => {
                    return () => {
                        this.setTargetResult(context, chosenPlayer);
                    };
                }
            );

            for (const button of this.getPassAndCancelButtons(targetResults, passPrompt)) {
                choices.push(button.text);
                handlers.push(button.handler);
            }

            Object.assign(promptProperties, { activePromptTitle, choices, handlers });
            // TODO: figure out if we need these buttons
            /* if (player !== context.getOpponent() && context.stage === Stage.PreTarget) {
                if (!targetResults.noCostsFirstButton) {
                    choices.push('Pay costs first');
                    handlers.push(() => (targetResults.payCostsFirst = true));
                }
                choices.push('Cancel');
                handlers.push(() => (targetResults.cancelled = true));
            }*/
        }
        context.game.promptWithHandlerMenu(player, promptProperties);
    }

    /** A label written for an opponent, for a teammate instead: 'Opponent discards' becomes 'Teammate discards' */
    private asTeammateLabel(opponentLabel: string): string {
        return opponentLabel.replace(/opponent/i, (word) => (word === 'Opponent' ? 'Teammate' : 'teammate'));
    }

    /**
     * "Choose N players": every player still in the game, teammates included, is listed as "You" or by name, and the choosing
     * player selects exactly N of them, then "Done". When no more than N players remain, they are all chosen without a prompt.
     */
    private resolveExactNumberOfPlayers(player: Player, context: AbilityContext, targetResults: ITargetResult, passPrompt?: IPassAbilityHandler) {
        const numPlayers = this.properties.numPlayers;
        const players = player.playersInTurnOrder;
        if (players.length <= numPlayers) {
            this.setTargetResult(context, players);
            return;
        }

        const abilityTitleStr = context.ability?.getTitle(context) ? ` for ability '${context.ability.getTitle(context)}'` : '';
        context.game.promptWithHandlerMenu(player, {
            ...this.getDefaultProperties(context),
            activePromptTitle: this.buildConcreteActivePromptTitle(context) ?? `Choose ${numPlayers} players${abilityTitleStr}`,
            choices: players.map((choice) => (choice === player ? 'You' : choice.name)),
            multiSelect: true,
            minSelected: numPlayers,
            maxSelected: numPlayers,
            // by index rather than by label, so two players with the same name are still told apart
            handler: (_chosen: string[], chosenIndexes: number[]) => {
                this.setTargetResult(context, chosenIndexes.map((index) => players[index]));
                return true;
            },
            additionalButtons: this.getPassAndCancelButtons(targetResults, passPrompt)
        });
    }

    /** The buttons that end the prompt without choosing: Pass for an optional ability, and Cancel when the ability can be cancelled */
    private getPassAndCancelButtons(targetResults: ITargetResult, passPrompt?: IPassAbilityHandler): { text: string; handler: () => unknown }[] {
        const buttons: { text: string; handler: () => unknown }[] = [];
        if (passPrompt) {
            buttons.push({ text: passPrompt.buttonText, handler: passPrompt.handler });
            passPrompt.hasBeenShown = true;
        }
        if (targetResults.canCancel) {
            buttons.push({
                text: 'Cancel',
                handler: () => {
                    targetResults.cancelled = true;
                    return true;
                }
            });
        }
        return buttons;
    }

    private getDefaultPromptTitle(context: AbilityContext, isMultiSelect = false) {
        const abilityTitleStr = context.ability?.getTitle(context) ? ` for ability '${context.ability.getTitle(context)}'` : '';

        return isMultiSelect ? `Choose any number of players to target${abilityTitleStr}` : `Choose a player to target${abilityTitleStr}`;
    }

    private getImmediateEffectEventName?(context: AbilityContext): EventName | MetaEventName {
        const gameSystems = Helpers.asArray(this.getGameSystems(context));
        if (gameSystems.length === 0) {
            return undefined;
        }

        const eventNames = new Set<EventName | MetaEventName>(
            gameSystems
                .flatMap((system) => this.flattenInnerSystems(system, context))
                .map((system) => system.eventName)
                .filter((eventName) => eventName !== MetaEventName.NoAction)
        );

        if (eventNames.size !== 1) {
            return undefined;
        }

        const [eventName] = eventNames;
        return eventName;
    }

    private flattenInnerSystems(system: GameSystem, context: AbilityContext): GameSystem[] {
        if (system instanceof AggregateSystem) {
            return system.getInnerSystems(system.generatePropertiesFromContext(context)).flatMap((innerSystem) => this.flattenInnerSystems(innerSystem, context));
        }
        return [system];
    }
}