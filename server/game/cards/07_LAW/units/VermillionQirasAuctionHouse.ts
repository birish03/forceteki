import type { IAbilityHelper } from '../../../AbilityHelper';
import type { Player } from '../../../core/Player';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { EnumHelpers } from '../../../core/utils/EnumHelpers';
import { RelativePlayer, TargetMode, WildcardCardType } from '../../../core/Constants';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import { CostAdjustType } from '../../../core/cost/CostAdjuster';
import type { IPlayableCard } from '../../../core/card/baseClasses/PlayableOrDeployableCard';
import type { IChoicesInterface } from '../../../TargetInterfaces';

export default class VermillionQirasAuctionHouse extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '8437499257',
            internalName: 'vermillion#qiras-auction-house',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper): void {
        registrar.addWhenAttackEndsAbility({
            title: 'Reveal the top card of a deck',
            attackerMustSurvive: true,
            targetResolver: {
                activePromptTitle: 'Reveal the top card of a deck',
                mode: TargetMode.Select,
                showUnresolvable: true,
                choices: (context) => this.deckChoices(context, AbilityHelper)
            },
            ifYouDo: (outerContext) => ({
                title: 'Choose a player',
                ifYouDoCondition: (context) => this.cardCanBePlayedBySomePlayer(this.getRevealedCard(outerContext), context, AbilityHelper),
                targetResolver: {
                    activePromptTitle: (_) => `Choose a player. That player may play ${this.getRevealedCard(outerContext).title} for free. If they do, ${this.isMultiplayer(outerContext) ? 'a different player' : 'the other player'} creates ${this.getRevealedCard(outerContext).cost} Credit tokens.`,
                    mode: TargetMode.Player
                },
                then: (innerContext) => ({
                    title: `Play ${this.getRevealedCard(outerContext).title} for free. If you do, ${this.isMultiplayer(outerContext) ? 'a different player' : 'your opponent'} creates ${this.getRevealedCard(outerContext).cost} Credit tokens.`,
                    optional: true,
                    canBeTriggeredBy: EnumHelpers.asRelativePlayer(innerContext.target, outerContext.player),
                    resolvingPlayer: innerContext.target,
                    immediateEffect: AbilityHelper.immediateEffects.playCardFromOutOfPlay({
                        target: this.getRevealedCard(outerContext),
                        playAsType: WildcardCardType.Any,
                        adjustCost: { costAdjustType: CostAdjustType.Free },
                    }),
                    // Vermillion's controller chooses the different player (with two players, there is only one)
                    ifYouDo: {
                        title: `Create ${this.getRevealedCard(outerContext).cost} Credit tokens`,
                        canBeTriggeredBy: RelativePlayer.Self,
                        resolvingPlayer: outerContext.player,
                        targetResolver: {
                            activePromptTitle: `Choose a player to create ${this.getRevealedCard(outerContext).cost} Credit tokens`,
                            mode: TargetMode.Select,
                            choices: () => Object.fromEntries(
                                this.creditPlayers(innerContext.target, outerContext).map((player) => [
                                    player === outerContext.player ? 'You' : player.name,
                                    AbilityHelper.immediateEffects.createCreditToken({
                                        target: player,
                                        amount: this.getRevealedCard(outerContext).cost,
                                    })
                                ])
                            )
                        }
                    }
                })
            })
        });
    }

    /** The top card of any player's deck: your own, or each opponent's (named when there are several) */
    private deckChoices(context: AbilityContext, AbilityHelper: IAbilityHelper): IChoicesInterface {
        const reveal = (player: Player) => AbilityHelper.immediateEffects.reveal({
            useDisplayPrompt: true,
            target: player.getTopCardOfDeck(),
        });

        const opponents = context.player.opponents;
        return Object.fromEntries([
            ['Your deck', reveal(context.player)],
            ...opponents.map((opponent) => [opponents.length > 1 ? `${opponent.name}'s deck` : 'Opponent\'s deck', reveal(opponent)]),
        ]);
    }

    private isMultiplayer(context: AbilityContext): boolean {
        return context.player.opponents.length > 1;
    }

    /** The players who may create the Credit tokens: every player in the game other than the one who played the card */
    private creditPlayers(playingPlayer: Player, context: AbilityContext): Player[] {
        return [context.player, ...context.player.opponents].filter((player) => player !== playingPlayer);
    }

    private getRevealedCard(context: AbilityContext): IPlayableCard {
        return context.events[0].card[0];
    }

    private cardCanBePlayedBySomePlayer(card: IPlayableCard, context: AbilityContext, AbilityHelper: IAbilityHelper): boolean {
        const playFromOutOfPlaySystem = AbilityHelper.immediateEffects.playCardFromOutOfPlay({
            target: card,
            playAsType: WildcardCardType.Any,
            adjustCost: { costAdjustType: CostAdjustType.Free },
        });

        return [context.player, ...context.player.opponents].some((player) => {
            const playContext = context.createCopy({ player });
            return playFromOutOfPlaySystem.hasLegalTarget(playContext);
        });
    }
}