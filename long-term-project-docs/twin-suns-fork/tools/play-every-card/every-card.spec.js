/* eslint jasmine/no-spec-dupes:0, jasmine/expect-matcher:0 */
/** Plays every card in a game with several opponents who answer at random. Started by `run.js`, which explains the options. */
const path = require('path');
const seedrandom = require('seedrandom');
const { settings, report, reportError, implementedCards, partOf, notOnBoard, play, pickRandom, isActionPrompt } = require('./common.js');

const { teams, variant, away, seed } = settings;

/** With `--away`: the name of the card whose triggered abilities resolve only after it has left play, and how often that happened */
const goesAway = { name: null, count: 0 };

if (away) {
    const engine = (file) => require(path.join(process.cwd(), 'build/server/game', file));
    const { TriggeredAbilityWindow } = engine('core/gameSteps/abilityWindow/TriggeredAbilityWindow');
    const { MoveCardSystem } = engine('gameSystems/MoveCardSystem');
    const { FrameworkDefeatCardSystem } = engine('gameSystems/FrameworkDefeatCardSystem');
    const { TriggerHandlingMode } = engine('core/event/EventWindow');
    const { DeckZoneDestination, ZoneName } = engine('core/Constants');
    const zones = ['groundArena', 'spaceArena', 'base', ...(away === 'defeat' ? [] : ['discard'])];
    const resolveAbility = TriggeredAbilityWindow.prototype.resolveAbility;
    TriggeredAbilityWindow.prototype.resolveAbility = function (context, ...rest) {
        const card = context.source;
        if (card?.internalName === goesAway.name && zones.includes(card.zoneName) && !card.isBase()) {
            const system = away === 'defeat'
                ? new FrameworkDefeatCardSystem({ target: card, defeatSource: 'uniqueRule' })
                : new MoveCardSystem({ target: card, destination: away === 'hand' ? ZoneName.Hand : DeckZoneDestination.DeckBottom });
            const frameworkContext = this.game.getFrameworkContext(context.player);
            if (system.canAffect(card, frameworkContext)) {
                goesAway.count++;
                system.resolve(card, frameworkContext, TriggerHandlingMode.ResolvesTriggers);
            }
        }
        return resolveAbility.call(this, context, ...rest);
    };
}

const isNonLeaderUnit = (card) => card.types.includes('unit') && !card.types.includes('leader');
const fitsVariant = {
    clone: (card) => isNonLeaderUnit(card) && !card.traits.includes('vehicle'),
    stolen: isNonLeaderUnit,
    'second-copy': (card) => isNonLeaderUnit(card) && card.unique,
};
const cards = partOf(implementedCards().filter(fitsVariant[variant] ?? (() => true)), (card) => card.internalName);

/** A base with only a few points left with `--variant=fragile`, so that players are eliminated in the middle of things */
const fragileBase = (remaining) => (variant === 'fragile' ? { base: { card: 'echo-base', damage: 30 - remaining } } : {});

function opponentSetup(offset) {
    const replaced = variant === 'replaced';
    return {
        leader: offset % 2 ? { card: 'sabine-wren#galvanized-revolutionary', deployed: true } : 'luke-skywalker#faithful-friend',
        groundArena: [
            { card: 'consular-security-force', damage: 2, upgrades: ['academy-training'] },
            'greedo#slow-on-the-draw',
            { card: 'atst', exhausted: true },
            ...(replaced ? ['l337#get-out-of-my-seat'] : [])
        ],
        spaceArena: [
            { card: 'tieln-fighter', upgrades: ['shield'] },
            'alliance-xwing',
            ...(replaced ? [{ card: 'cartel-spacer', upgrades: ['luke-skywalker#you-still-with-me'] }] : [])
        ],
        hand: ['confiscate', 'waylay', 'vanquish', 'wampa', 'moisture-farmer'],
        discard: ['battlefield-marine', 'repair', 'jedi-lightsaber'],
        resources: 7,
        hasForceToken: true,
        credits: 1,
        ...fragileBase(1 + offset)
    };
}

function featuredPlayerSetup(card, playedName) {
    const name = card.internalName;
    const isLeader = card.types.includes('leader');
    const isBase = card.types.includes('base');
    const onBoard = isNonLeaderUnit(card) && !notOnBoard.has(name)
        ? [variant === 'stolen' ? { card: name, owner: 'player2' } : name]
        : [];
    return {
        hasInitiative: true,
        resources: 20,
        hasForceToken: true,
        credits: variant === 'second-copy' ? 0 : 2,
        leader: isLeader ? name : 'boba-fett#daimyo',
        ...(isBase ? { base: variant === 'fragile' ? { card: name, damage: Number(card.hp) - 3 } : name } : fragileBase(2)),
        hand: [...(isLeader || isBase ? [] : [playedName]), 'wampa', 'confiscate', 'repair', 'alliance-xwing'],
        groundArena: [
            { card: 'battlefield-marine', upgrades: ['academy-training', 'experience'] },
            { card: 'pyke-sentinel', damage: 1 },
            ...(card.arena === 'ground' ? onBoard : [])
        ],
        spaceArena: ['cartel-spacer', ...(card.arena === 'space' ? onBoard : [])],
        discard: ['atst', 'vanquish', 'jedi-lightsaber', 'system-patrol-craft'],
    };
}

describe('Every card', function () {
    integration(function (contextRef) {
        for (const card of cards) {
            it(card.internalName, async function () {
                const name = card.internalName;
                const playedName = variant === 'clone' ? 'clone' : name;
                const random = seedrandom(`${seed}:${name}`);
                const recent = [];
                goesAway.name = playedName;
                goesAway.count = 0;

                try {
                    await contextRef.setupTestAsync({
                        phase: 'action',
                        ...(teams ? { teams: true } : {}),
                        player1: featuredPlayerSetup(card, playedName),
                        player2: opponentSetup(0),
                        player3: opponentSetup(1),
                        ...(teams ? { player4: opponentSetup(2) } : {}),
                    });
                    const context = contextRef.context;
                    context.ignoreUnresolvedActionPhasePrompts = true;
                    const wrappers = [context.player1, context.player2, context.player3, context.player4].filter((player) => player);
                    const isFeatured = (choice) => choice.cardUuid &&
                      context.game.allCards.some((one) => one.uuid === choice.cardUuid && [name, playedName].includes(one.internalName));
                    // the copy from the hand is played, then chosen as the one to defeat, before its "When Played" resolves
                    const secondCopy = variant === 'second-copy' ? wrappers[0].hand.find((one) => one.internalName === name) : null;
                    let secondCopyDefeated = false;

                    const chooserFor = (index) => (choices, info) => {
                        const withoutCancel = choices.filter((choice) => !choice.isCancel);
                        const candidates = withoutCancel.length > 0 ? withoutCancel : choices;
                        if (index === 0) {
                            const copy = secondCopy && !secondCopyDefeated && candidates.find((choice) => choice.cardUuid === secondCopy.uuid);
                            if (copy) {
                                secondCopyDefeated = (/copy|copies|defeat/i).test(String(info.player.currentPrompt().menuTitle));
                                return copy;
                            }
                            const featured = candidates.filter(isFeatured);
                            if (featured.length > 0 && (isActionPrompt(info.player) || random() < 0.4)) {
                                return pickRandom(featured, random);
                            }
                        } else if (isActionPrompt(info.player) && random() < 0.6) {
                            const pass = candidates.find((choice) => (/pass/i).test(choice.label));
                            if (pass) {
                                return pass;
                            }
                        }
                        return (info.answersToThisPrompt >= 5 && candidates.find((choice) => choice.isDone)) || pickRandom(candidates, random);
                    };

                    play(context, wrappers.map((wrapper, index) => ({ wrapper, choose: chooserFor(index) })), random,
                        { maxAnswers: settings.answers, recent, viewEvery: 4 });
                    if (secondCopy && !secondCopyDefeated) {
                        report({ kind: 'not reached', card: name });
                    }
                } catch (error) {
                    reportError(name, null, error, recent);
                    if (contextRef.context) {
                        contextRef.context.ignoreUnresolvedActionPhasePrompts = true;
                    }
                }
                if (goesAway.count > 0) {
                    report({ kind: 'went away', card: name });
                }
            });
        }
    });
});
