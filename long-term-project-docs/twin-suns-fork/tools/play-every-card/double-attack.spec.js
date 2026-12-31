/* eslint jasmine/no-spec-dupes:0, jasmine/expect-matcher:0 */
/**
 * Every card around an attack on two units at once (Darth Maul, Revenge At Last): carried, borrowed, beside him, attacked by
 * him and so on. The two units belong to two opponents, or to one with `--duel`. Started by `run.js`.
 */
const seedrandom = require('seedrandom');
const { settings, report, reportError, implementedCards, partOf, notOnBoard, play, pickRandom, isActionPrompt } = require('./common.js');

const maulName = 'darth-maul#revenge-at-last';
const maul = (upgrades = []) => ({ card: maulName, upgrades });

/** The top of the deck for Improvised Identity, which lends the abilities of a unit found there */
const lending = (name) => [name, 'repair', 'repair', 'repair', 'repair'];

/** The situations to play for a card: what players 1 and 2 have, and what player 1 does first */
function situationsFor(card) {
    const name = card.internalName;
    const text = [card.text, card.pilotText, card.deployBox].filter(Boolean).join(' ');
    const situations = [];
    const add = (scenario, first, player1, player2 = {}) => situations.push({ name, scenario, first, player1, player2 });

    if (card.types.includes('upgrade')) {
        add('carried', 'attack', { groundArena: [maul([name])] });
        add('defender carries', 'attack', { groundArena: [maul()] }, { groundArena: [{ card: 'consular-security-force', upgrades: [name] }, 'wampa'] });
    } else if (card.types.includes('leader')) {
        add('leader action', 'leader', { groundArena: [maul()], leader: name });
        add('leader beside', 'attack', { groundArena: [maul()], leader: name });
        add('deployed beside', 'attack', { groundArena: [maul()], leader: { card: name, deployed: true, exhausted: true } });
        add('deployed attacks two', 'improvise', { leader: { card: name, deployed: true, upgrades: ['improvised-identity'] }, deck: lending(maulName) });
        add('against deployed', 'attack', { groundArena: [maul()] }, { leader: { card: name, deployed: true } });
    } else if (card.types.includes('base')) {
        add('base', 'attack', { groundArena: [maul()], base: name });
        add('against base', 'attack', { groundArena: [maul()] }, { base: name });
    } else if (card.types.includes('event')) {
        if ((/attack/i).test(text)) {
            add('event', 'play', { groundArena: [maul()], hand: [name] });
        }
    } else if (!notOnBoard.has(name)) {
        const ground = card.arena === 'ground';
        if (ground) {
            add('borrowed', 'improvise', { groundArena: [maul(['improvised-identity'])], deck: lending(name) });
            add('attacks two', 'improvise', { groundArena: [{ card: name, upgrades: ['improvised-identity'] }], deck: lending(maulName) });
        }
        const beside = { card: name, exhausted: true };
        add('beside', 'attack', { groundArena: [maul(), ...(ground ? [beside] : [])], spaceArena: ground ? [] : [beside] });
        add('against', 'attack', { groundArena: [maul()] }, { groundArena: [...(ground ? [name] : []), 'wampa'], spaceArena: ground ? [] : [name] });
        if ((/Support/).test(text)) {
            add('supports', 'play', { groundArena: [maul()], hand: [name] });
        }
        if ((/Piloting/).test(text)) {
            add('pilots', 'improvise', { groundArena: [{ card: 'atst', upgrades: [name, 'improvised-identity'] }], deck: lending(maulName) });
        }
    }
    return situations;
}

const situations = partOf(
    implementedCards().filter((card) => card.internalName !== maulName)
        .flatMap(situationsFor),
    (situation) => situation.name
);

describe('Every card around an attack on two units', function () {
    integration(function (contextRef) {
        for (const situation of situations) {
            it(`${situation.name} (${situation.scenario})`, async function () {
                const random = seedrandom(`${settings.seed}:${situation.name}:${situation.scenario}`);
                const recent = [];
                let firstTaken = false;
                let attackedTwo = false;

                try {
                    await contextRef.setupTestAsync({
                        phase: 'action',
                        player1: {
                            hasInitiative: true, resources: 20, hasForceToken: true, leader: 'luke-skywalker#faithful-friend', hand: [],
                            ...situation.player1
                        },
                        player2: {
                            leader: 'luke-skywalker#faithful-friend',
                            groundArena: ['consular-security-force', { card: 'wampa', damage: 4 }],
                            spaceArena: ['alliance-xwing'],
                            hand: ['vanquish', 'always-two', 'moisture-farmer'],
                            ...situation.player2
                        },
                        ...(settings.duel ? {} : {
                            player3: {
                                leader: 'sabine-wren#galvanized-revolutionary',
                                groundArena: ['cantina-braggart', { card: 'atst', exhausted: true }],
                                spaceArena: ['tieln-fighter'],
                                hand: ['waylay', 'ravage', 'battlefield-marine']
                            }
                        }),
                    });
                    const context = contextRef.context;
                    context.ignoreUnresolvedActionPhasePrompts = true;
                    const game = context.game;
                    const queueStep = game.queueStep;
                    game.queueStep = function (...args) {
                        attackedTwo ||= (game.currentAttack?.getAllTargets().length ?? 0) > 1;
                        return queueStep.apply(this, args);
                    };

                    const cardOf = (choice) => (choice.cardUuid ? game.allCards.find((card) => card.uuid === choice.cardUuid) : null);
                    const chosenDefenders = new Map();

                    /** What player 1 does to get to an attack on two units, or null to answer at random */
                    const steer = (candidates, player) => {
                        const prompt = player.currentPrompt();
                        const title = String(prompt.menuTitle);
                        const labelled = (pattern) => candidates.find((choice) => pattern.test(choice.label));

                        if (isActionPrompt(player) && !firstTaken) {
                            const source = {
                                leader: () => game.allCards.find((card) => card.internalName === situation.name && card.owner === player),
                                play: () => player.hand[0],
                            }[situation.first]?.() ?? player.getArenaUnits().find((unit) => !unit.exhausted);
                            const choice = source && candidates.find((one) => one.cardUuid === source.uuid);
                            if (choice) {
                                firstTaken = true;
                                return choice;
                            }
                        }
                        const startButtons = {
                            improvise: () => labelled(/^Search the top 3 cards/i),
                            attack: () => labelled(/^attack$/i),
                            leader: () => ((/^Choose an (action|ability)/i).test(title) ? candidates.find((choice) => !choice.cardUuid && (/attack/i).test(choice.label)) : null),
                        };
                        const start = startButtons[situation.first]?.();
                        if (start) {
                            return start;
                        }
                        const ownMaul = candidates.find((choice) => cardOf(choice)?.internalName === maulName && cardOf(choice).controller === player);
                        if (ownMaul && (/attack/i).test(title) && !attackedTwo) {
                            return ownMaul;
                        }
                        const lent = candidates.find((choice) => [maulName, situation.name].includes(cardOf(choice)?.internalName) && cardOf(choice).zoneName === 'deck');
                        if (lent) {
                            return lent;
                        }
                        const enemies = candidates.filter((choice) => {
                            const card = cardOf(choice);
                            return card?.isUnit() && card.isInPlay() && card.controller !== player;
                        });
                        if (prompt.selectCardMode === 'multiple' && enemies.length > 0 && (/attack/i).test(`${title} ${prompt.promptTitle}`)) {
                            const chosen = chosenDefenders.get(prompt.promptUuid) ?? [];
                            chosenDefenders.set(prompt.promptUuid, chosen);
                            if (chosen.length < 2) {
                                const others = enemies.filter((choice) => !chosen.includes(cardOf(choice)));
                                const next = others.find((choice) => settings.duel || !chosen.some((one) => one.controller === cardOf(choice).controller)) ?? others[0];
                                if (next) {
                                    chosen.push(cardOf(next));
                                    return next;
                                }
                            }
                            const done = candidates.find((choice) => choice.isDone);
                            if (done) {
                                return done;
                            }
                        }
                        const trigger = labelled(/^(trigger|attack)$/i);
                        return trigger && random() < 0.8 ? trigger : null;
                    };

                    const chooserFor = (index) => (choices, info) => {
                        const useful = choices.filter((choice) => !choice.isCancel && !(index === 0 && !attackedTwo && (/^(cancel|pass)$/i).test(choice.label)));
                        const candidates = useful.length > 0 ? useful : choices;
                        return (index === 0 && steer(candidates, info.player)) ||
                          (info.answersToThisPrompt >= 5 && candidates.find((choice) => choice.isDone)) ||
                          pickRandom(candidates, random);
                    };

                    play(
                        context,
                        [context.player1, context.player2, context.player3].filter((player) => player)
                            .map((wrapper, index) => ({ wrapper, choose: chooserFor(index) })),
                        random,
                        {
                            maxAnswers: 60, recent, viewEvery: 1,
                            // until the next player's turn, or player 1's after the attack
                            isOver: (player, index) => isActionPrompt(player) && (index > 0 || (firstTaken && attackedTwo))
                        }
                    );
                    if (!attackedTwo) {
                        report({ kind: 'not reached', card: situation.name, scenario: situation.scenario });
                    }
                } catch (error) {
                    // an error before the first answer is a board that can't be set up
                    if (recent.length > 0) {
                        reportError(situation.name, situation.scenario, error, recent);
                    }
                    if (contextRef.context) {
                        contextRef.context.ignoreUnresolvedActionPhasePrompts = true;
                    }
                }
            });
        }
    });
});
