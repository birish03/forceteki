import type { IAbilityHelper } from '../../../AbilityHelper';
import type { Player } from '../../../core/Player';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import { EnumHelpers } from '../../../core/utils/EnumHelpers';
import { TargetMode, WildcardCardType } from '../../../core/Constants';
import type { AbilityContext } from '../../../core/ability/AbilityContext';
import { CostAdjustType } from '../../../core/cost/CostAdjuster';
import type { IPlayableCard } from '../../../core/card/baseClasses/PlayableOrDeployableCard';

export default class VermillionQirasAuctionHouse extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '8437499257',
            internalName: 'vermillion#qiras-auction-house',
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper): void {
        // TSTODO: This wacky ability will be even wackier in Twin Suns
        registrar.addWhenAttackEndsAbility({
            title: 'Reveal the top card of a deck',
            chooseOpponent: true,
            attackerMustSurvive: true,
            targetResolver: {
                activePromptTitle: 'Reveal the top card of a deck',
                mode: TargetMode.Select,
                showUnresolvable: true,
                choices: (context) => ({
                    ['Your deck']: AbilityHelper.immediateEffects.reveal({
                        useDisplayPrompt: true,
                        target: context.player.getTopCardOfDeck(),
                    }),
                    ['Opponent\'s deck']: AbilityHelper.immediateEffects.reveal({
                        useDisplayPrompt: true,
                        target: context.getOpponent().getTopCardOfDeck(),
                    })
                })
            },
            ifYouDo: (outerContext) => ({
                title: 'Choose a player',
                ifYouDoCondition: (context) => this.cardCanBePlayedBySomePlayer(this.getRevealedCard(outerContext), context, AbilityHelper),
                targetResolver: {
                    activePromptTitle: (_) => `Choose a player. That player may play ${this.getRevealedCard(outerContext).title} for free. If they do, the other player creates ${this.getRevealedCard(outerContext).cost} Credit tokens.`,
                    mode: TargetMode.Player
                },
                then: (innerContext) => ({
                    title: `Play ${this.getRevealedCard(outerContext).title} for free. If you do, your opponent creates ${this.getRevealedCard(outerContext).cost} Credit tokens.`,
                    optional: true,
                    canBeTriggeredBy: EnumHelpers.asRelativePlayer(innerContext.target, outerContext.player),
                    immediateEffect: AbilityHelper.immediateEffects.playCardFromOutOfPlay({
                        target: this.getRevealedCard(outerContext),
                        playAsType: WildcardCardType.Any,
                        adjustCost: { costAdjustType: CostAdjustType.Free },
                    }),
                    ifYouDo: {
                        title: `Create ${this.getRevealedCard(outerContext).cost} Credit tokens`,
                        canBeTriggeredBy: EnumHelpers.asRelativePlayer(this.getCreditPlayer(innerContext.target, outerContext), outerContext.player),
                        immediateEffect: AbilityHelper.immediateEffects.createCreditToken({
                            target: this.getCreditPlayer(innerContext.target, outerContext),
                            amount: this.getRevealedCard(outerContext).cost,
                        })
                    }
                })
            })
        });
    }

    /**
     * The "different player" who creates the Credit tokens: Vermillion's controller when someone else played the card,
     * otherwise the opponent (with several, the one chosen for the ability).
     * TSTODO: with several opponents, choosing an opponent other than the chosen one to play the card still lets the
     * chosen opponent play it (the sub-steps are relative to one opponent); the controller should pick the player freely.
     */
    private getCreditPlayer(playingPlayer: Player, context: AbilityContext): Player {
        return playingPlayer === context.player ? context.getOpponent() : context.player;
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

        return this.game.getPlayers().some((player) => {
            const playContext = context.createCopy({ player });
            return playFromOutOfPlaySystem.hasLegalTarget(playContext);
        });
    }
}