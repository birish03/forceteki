import type { AbilityContext } from '../ability/AbilityContext';
import type { Card } from '../card/Card';
import type { CardTypeFilter, RelativePlayerFilter, TargetMode, ZoneFilter } from '../Constants';
import { ZoneName, RelativePlayer, WildcardZoneName, WildcardRelativePlayer, WildcardCardType, CardType } from '../Constants';
import type { Game } from '../Game';
import type { Player } from '../Player';
import { Contract } from '../utils/Contract';
import { EnumHelpers } from '../utils/EnumHelpers';
import { Helpers } from '../utils/Helpers';

/**
 * Whose cards may be chosen: "friendly" (`RelativePlayer.Self`, which in 2v2 Twin Suns takes in the teammate's), "enemy"
 * (`RelativePlayer.Opponent`) or any. A given player means theirs alone: "a resource you control", "a unit they control".
 */
export type ControllerFilter = RelativePlayerFilter | Player;

export interface IBaseCardSelectorProperties<TContext> {
    mode: Extract<TargetMode, TargetMode.AutoSingle | TargetMode.BetweenVariable | TargetMode.Exactly | TargetMode.ExactlyVariable | TargetMode.MaxStat | TargetMode.Single | TargetMode.Unlimited | TargetMode.UpTo | TargetMode.UpToVariable>;
    cardCondition?: (card: Card, context: TContext) => boolean;
    multiSelectCardCondition?: (card: Card, selectedCards: Card[], context: TContext) => boolean;
    cardTypeFilter?: CardTypeFilter | CardTypeFilter[];
    optional?: boolean;
    zoneFilter?: ZoneFilter | ZoneFilter[];
    capturedByFilter?: Card | Card[] | ((context: TContext) => Card | Card[]);
    controller?: ((context: TContext) => ControllerFilter) | ControllerFilter;
    checkTarget?: boolean;
    appendToDefaultTitle?: string;
}

export abstract class BaseCardSelector<TContext extends AbilityContext> {
    public cardCondition: (card: Card, context: TContext) => boolean;
    public multiSelectCardCondition?: (card: Card, selectedCards: Card[], context: TContext) => boolean;
    public cardTypeFilter: CardTypeFilter[];
    public optional: boolean;
    public zoneFilter: ZoneFilter[];
    public capturedByFilter?: Card | Card[] | ((context: TContext) => Card | Card[]);
    public controller: ((context: TContext) => ControllerFilter) | ControllerFilter;
    public checkTarget: boolean;
    public appendToDefaultTitle?: string;

    public static cardTypeFilterDescription(cardTypeFilter: CardTypeFilter | CardTypeFilter[], plural: boolean): { description: string; article: string } {
        const filters: string[] = [];
        let article = 'a';
        const fallback = { description: plural ? 'cards' : 'card', article: 'a' };

        for (const filter of Helpers.asArray(cardTypeFilter)) {
            switch (filter) {
                case CardType.BasicUnit:
                case WildcardCardType.Unit:
                    filters.push(plural ? 'units' : 'unit');
                    break;
                case CardType.BasicUpgrade:
                case WildcardCardType.Upgrade:
                    filters.push(plural ? 'upgrades' : 'upgrade');
                    if (filters.length === 1) {
                        article = 'an';
                    }
                    break;
                case WildcardCardType.UnitUpgrade:
                    filters.push(plural ? 'unit upgrades' : 'unit upgrade');
                    break;
                case WildcardCardType.NonLeaderUnit:
                    filters.push(plural ? 'non-leader units' : 'non-leader unit');
                    break;
                case WildcardCardType.NonLeaderUpgrade:
                    filters.push(plural ? 'non-leader upgrades' : 'non-leader upgrade');
                    break;
                case WildcardCardType.NonTokenUnit:
                    filters.push(plural ? 'non-token units' : 'non-token unit');
                    break;
                case WildcardCardType.LeaderUnit:
                    filters.push(plural ? 'leader units' : 'leader unit');
                    break;
                case WildcardCardType.NonUnit:
                    filters.push(plural ? 'non-units' : 'non-unit');
                    break;
                case WildcardCardType.Token:
                    filters.push(plural ? 'tokens' : 'token');
                    break;
                case CardType.Base:
                    filters.push(plural ? 'bases' : 'base');
                    break;
                case CardType.Event:
                    filters.push(plural ? 'events' : 'event');
                    if (filters.length === 1) {
                        article = 'an';
                    }
                    break;
                case CardType.Leader:
                    filters.push(plural ? 'leaders' : 'leader');
                    break;
                case CardType.NonTokenLeaderUnit:
                    filters.push(plural ? 'non-token leader units' : 'non-token leader unit');
                    break;
                case CardType.TokenLeaderUnit:
                    filters.push(plural ? 'token leader units' : 'token leader unit');
                    break;
                default:
                    return fallback;
            }
        }

        if (filters.length === 0) {
            return fallback;
        }

        let description = filters[0];
        for (let i = 1; i < filters.length; i++) {
            description += i < filters.length - 1 ? ', '
                : filters.length === 2 ? ' or '
                    : ', or ';
            description += filters[i];
        }
        return { description, article };
    }

    public constructor(properties: IBaseCardSelectorProperties<TContext>) {
        this.cardCondition = properties.cardCondition ?? (() => true);
        this.multiSelectCardCondition = properties.multiSelectCardCondition;
        this.optional = properties.optional ?? false;
        this.zoneFilter = this.buildZoneFilter(properties.zoneFilter);
        this.capturedByFilter = properties.capturedByFilter;
        this.controller = properties.controller || WildcardRelativePlayer.Any;
        this.checkTarget = !!properties.checkTarget;
        this.appendToDefaultTitle = properties.appendToDefaultTitle;
        this.cardTypeFilter = properties.cardTypeFilter ? Helpers.asArray(properties.cardTypeFilter) : [WildcardCardType.Any];
    }

    public get hasAnyCardFilter() {
        return !!this.cardTypeFilter || !!this.cardCondition || !!this.multiSelectCardCondition;
    }

    protected buildZoneFilter(property?: ZoneFilter | ZoneFilter[]) {
        const zoneFilter = property || WildcardZoneName.AnyAttackable || [];
        if (!Array.isArray(zoneFilter)) {
            return [zoneFilter];
        }
        return zoneFilter;
    }

    public findPossibleCards(context: TContext) {
        const controller = this.getControllerFilter(context);

        if (this.zoneFilter.includes(WildcardZoneName.Any)) {
            return context.game.allCards.filter((card) => this.controllerMatches(card, context));
        }

        // the players whose zones hold the cards: the player and their teammates for friendly cards (the teammates' only
        // in play, RULES.md T4), their opponents for enemy cards, everyone for any card, or the one player given
        const players: Player[] = [];
        if (typeof controller === 'object') {
            players.push(controller);
        } else {
            if (controller !== RelativePlayer.Opponent) {
                players.push(context.player, ...context.player.teammates.filter((teammate) => !teammate.isEliminated));
            }
            if (controller !== RelativePlayer.Self) {
                players.push(...context.player.opponents);
            }
        }

        let possibleCards: Card[] = [];
        for (const player of players) {
            let playerCards = this.zoneFilter.reduce(
                (array, zoneFilter) => array.concat(this.getCardsForPlayerZones(zoneFilter, player, context.game)), [] as Card[]
            );
            if (controller === RelativePlayer.Self && player !== context.player) {
                playerCards = playerCards.filter((card) => context.player.isFriendlyCard(card));
            }
            possibleCards = possibleCards.concat(playerCards);
        }

        possibleCards = this.filterCaptureZones(possibleCards, context);

        return possibleCards;
    }

    private getControllerFilter(context: TContext): ControllerFilter {
        return typeof this.controller === 'function' ? this.controller(context) : this.controller;
    }

    private controllerMatches(card: Card, context: TContext): boolean {
        const controller = this.getControllerFilter(context);
        switch (controller) {
            case WildcardRelativePlayer.Any:
                return true;
            case RelativePlayer.Self:
                // "friendly" cards: the player's own, and in 2v2 Twin Suns their teammate's in play (RULES.md T4)
                return context.player.isFriendlyCard(card);
            case RelativePlayer.Opponent:
                // "enemy" cards: those controlled by any opponent (CR 11.4.2)
                return context.player.isOpponentOf(card.controller);
            default:
                return card.controller === controller;
        }
    }

    protected filterCaptureZones(possibleCards: Card[], context: TContext) {
        // get cards from capture zones, if any
        const concreteCaptors = Helpers.asArray(
            typeof this.capturedByFilter === 'function'
                ? this.capturedByFilter(context)
                : this.capturedByFilter
        );

        if (concreteCaptors.length === 0) {
            return possibleCards;
        }

        if (!this.zoneFilter.includes(ZoneName.Capture)) {
            Contract.fail('Cannot use the \'capturedByFilter\' property without specifying \'ZoneName.Capture\' in the zoneFilter');
        }

        for (const captor of concreteCaptors) {
            Contract.assertTrue(captor.isUnit(), `Attempting to target capture zone for ${captor.internalName} but it is not a unit`);
            Contract.assertTrue(captor.isInPlay(), `Attempting to target capture zone for ${captor.internalName} but it is in non-play zone ${captor.zoneName}`);
        }

        return possibleCards.filter((card) => card.zoneName !== ZoneName.Capture || (card.isUnit() && concreteCaptors.includes(card.getCaptor())));
    }

    public getCardsForPlayerZones(zone: ZoneFilter, player: Player, game: Game) {
        let cards: readonly Card[] = [];
        switch (zone) {
            case WildcardZoneName.Any:
                // TODO: is this ever a case we should have? this would allow targeting deck, discard, etc.
                throw Error('WildcardZoneName.Any is currently not supported for card selectors');
            case WildcardZoneName.AnyArena:
                cards = player.getArenaCards();
                break;
            case WildcardZoneName.AnyAttackable:
                cards = [].concat(player.getArenaCards());
                cards = cards.concat(player.baseZone.cards);
                break;
            case ZoneName.Capture:
                const capturedByUnits = game.getArenaUnits()
                    .flatMap((card) => card.capturedUnits)
                    .filter((card) => card.owner === player);
                const capturedByBase = game.getPlayers()
                    .flatMap((p) => p.base.capturedUnits)
                    .filter((card) => card.owner === player);
                cards = capturedByUnits.concat(capturedByBase);
                break;
            default:
                cards = player.getCardsInZone(zone);
                break;
        }

        return cards;
    }

    public canTarget(card: Card, context: TContext, selectedCards: Card[] = []) {
        if (!card) {
            return false;
        }

        if (this.checkTarget && !card.canBeTargeted(context, selectedCards)) {
            return false;
        }
        if (!this.controllerMatches(card, context)) {
            return false;
        }
        if (!EnumHelpers.cardZoneMatches(card.zoneName, this.zoneFilter)) {
            return false;
        }
        return EnumHelpers.cardTypeMatches(card.type, this.cardTypeFilter) && this.cardConditionsAreSatisfied(card, selectedCards, context);
    }

    private cardConditionsAreSatisfied(card: Card, selectedCards: Card[], context: TContext) {
        const cardConditionPassed = !this.cardCondition || this.cardCondition(card, context);
        const multiSelectConditionPassed = !this.multiSelectCardCondition || this.multiSelectCardCondition(card, selectedCards, context);
        return cardConditionPassed && multiSelectConditionPassed;
    }

    public getAllLegalTargets(context: TContext) {
        return this.findPossibleCards(context).filter((card) => this.canTarget(card, context));
    }

    public hasEnoughSelected(selectedCards: Card[], context: TContext) {
        return this.optional || selectedCards.length > 0;
    }

    public hasEnoughTargets(context: TContext) {
        return this.findPossibleCards(context).some((card) => this.canTarget(card, context));
    }

    public defaultActivePromptTitle(context: TContext) {
        // TODO: figure out a better way to handle cases where we want to override the ability title.
        // The current checks are to account for playing upgrades, exploiting, and using modal card options
        const defaultTitle =
            context.ability?.getTitle(context) && !context.ability.getTitle(context).startsWith('Play') && !context.ability.getTitle(context).includes('modal')
                ? context.ability.getTitle(context)
                : this.defaultPromptString(context);
        return defaultTitle + (this.appendToDefaultTitle ? ' ' + this.appendToDefaultTitle : '');
    }

    public defaultPromptString(context: TContext) {
        return 'Choose cards';
    }

    public automaticFireOnSelect(context: TContext, selectedCards: Card[] = []) {
        return false;
    }

    public wouldExceedLimit(selectedCards: Card[], card: Card, context: TContext) {
        return false;
    }

    public hasReachedLimit(selectedCards: Card[], context: TContext) {
        return false;
    }

    public hasExceededLimit(selectedCards: Card[], context: TContext) {
        return false;
    }

    public formatSelectParam(cards: Card[]): Card | Card[] {
        return cards;
    }
}
