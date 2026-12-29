const { Contract } = require('../../server/game/core/utils/Contract');
const { SwuGameFormat } = require('../../server/game/core/Constants.js');
const { NoHouseRules } = require('../../server/game/core/HouseRules.js');
const { CardArtCatalogue } = require('../../server/utils/cardArt/CardArtCatalogue');
const Util = require('./Util.js');
const DeckBuilder = require('./DeckBuilder.js');
const GameFlowWrapper = require('./GameFlowWrapper.js');
const fs = require('fs');
const { UnitTestCardDataGetter } = require('../../server/utils/cardData/UnitTestCardDataGetter');
const { UndoMode } = require('../../server/game/core/snapshot/SnapshotManager');
const { StateWatcherLibrary } = require('../../server/game/stateWatchers/StateWatcherLibrary');

class GameStateBuilder {
    constructor() {
        const directory = 'test/json';
        if (!fs.existsSync(directory)) {
            throw new TestSetupError(`Json card definitions folder ${directory} not found, please run 'npm run generate-cards'`);
        }

        this.proxiedGameFlowWrapperMethods = [
            'advancePhases',
            'allPlayersInInitiativeOrder',
            'getAllNonLeaderCardTitles',
            'getPlayableCardTitles',
            'getTraitNames',
            'getChatLog',
            'getChatLogs',
            'getAnimationRecords',
            'getPromptedPlayer',
            'keepStartingHand',
            'moveToNextActionPhase',
            'moveToRegroupPhase',
            'nextPhase',
            'selectInitiativePlayer',
            'setDamage',
            'readyCard',
            'exhaustCard',
            'skipSetupPhase',
            'startGameAsync'
        ];

        this.cardDataGetter = new UnitTestCardDataGetter(directory);
        this.deckBuilder = new DeckBuilder(this.cardDataGetter);
    }

    /**
     * @param {SwuSetupTestOptions} setupTestOptions
     * @param {import('../../server/utils/cardData/CardDataGetter').CardDataGetter} cardDataGetter
     * @param {any} router
     * @param {PlayerInfo} player1Info
     * @param {PlayerInfo} player2Info
     * @param {UndoMode} undoMode
     * @param {ReadonlySet<string>} [legalCardTitles] restricts "name a card" options; all titles when omitted
     * @returns {Game}
     */
    async setUpTestGameAsync(setupTestOptions, cardDataGetter, router, player1Info, player2Info, undoMode, legalCardTitles = undefined, liveGameOptions = undefined) {
        const gameFlowWrapper = new GameFlowWrapper(
            cardDataGetter,
            router,
            { id: player1Info.id, username: player1Info.username },
            { id: player2Info.id, username: player2Info.username },
            undoMode,
            legalCardTitles,
            [],
            undefined,
            liveGameOptions
        );

        const testContext = {};
        this.attachTestInfoToObj(testContext, gameFlowWrapper, player1Info.username, player2Info.username);
        await this.setupGameStateAsync(testContext, setupTestOptions);

        return gameFlowWrapper.game;
    }

    /**
     * @param {any} toObj
     * @param {GameFlowWrapper} gameFlowWrapper
     * @param {DeckBuilder} deckBuilder
     * @param {string} player1Name
     * @param {string} player2Name
     */
    attachTestInfoToObj(toObj, gameFlowWrapper, player1Name, player2Name) {
        const game = gameFlowWrapper.game;

        toObj.game = game;
        toObj.player1Object = game.getPlayerByName(player1Name);
        toObj.player2Object = game.getPlayerByName(player2Name);
        toObj.player1 = gameFlowWrapper.player1;
        toObj.player2 = gameFlowWrapper.player2;
        toObj.player1Name = player1Name;
        toObj.player2Name = player2Name;

        // players 3 and 4 exist only in games set up with more than two players
        toObj.allPlayers = [...gameFlowWrapper.allPlayers];
        for (const extraPlayer of ['player3', 'player4']) {
            delete toObj[extraPlayer];
            delete toObj[`${extraPlayer}Object`];
            delete toObj[`${extraPlayer}Name`];
        }
        gameFlowWrapper.allPlayers.slice(2).forEach((playerWrapper, index) => {
            const key = `player${index + 3}`;
            toObj[key] = playerWrapper;
            toObj[`${key}Object`] = playerWrapper.player;
            toObj[`${key}Name`] = playerWrapper.player.name;
        });

        // attach the game flow wrapper methods directly to the object so they can be called like e.g. 'toObj.setDamage()`
        this.proxiedGameFlowWrapperMethods.forEach((method) => {
            toObj[method] = (...args) => gameFlowWrapper[method].apply(gameFlowWrapper, args);
        });
    }

    /**
     * @param {SwuTestContext} context
     * @param {SwuSetupTestOptions} options
     */
    async setupGameStateAsync(context, options = {}) {
        const players = context.allPlayers ?? [context.player1, context.player2];
        const playerKeys = players.map((_, index) => `player${index + 1}`);

        for (const key of playerKeys) {
            // Set defaults
            if (!options[key]) {
                options[key] = {};
            }
        }

        // validate supplied parameters
        this.validateTopLevelOptions(options);
        for (const key of playerKeys) {
            this.validatePlayerOptions(options[key], key, options.phase);
        }

        context.game.format = options.format ?? (players.length > 2 ? SwuGameFormat.TwinSuns : SwuGameFormat.Premier);
        context.game.houseRules = { ...NoHouseRules, ...options.houseRules };

        if (options.hasOwnProperty('enableConfirmationToUndo')) {
            context.game.setUndoConfirmationRequired(!!options.enableConfirmationToUndo);
        }

        const initiativeKey = playerKeys.find((key) => options[key].hasInitiative);
        if (initiativeKey) {
            context.game.initiativePlayer = context[`${initiativeKey}Object`];
        }

        const ownedCards = playerKeys.map((key, index) => this.deckBuilder.getOwnedCards(
            index + 1,
            options[key],
            playerKeys.filter((otherKey) => otherKey !== key)
                .map((otherKey) => ({ playerNumber: playerKeys.indexOf(otherKey) + 1, options: options[otherKey] }))
        ));

        // Game-level autoSingleTarget sets every player (kept for backwards compatibility of existing tests).
        if (options.hasOwnProperty('autoSingleTarget')) {
            const autoSingleTarget = !!options.autoSingleTarget; // Ensures a boolean value
            for (const player of players) {
                player.player.user.settings.optionSettings.autoSingleTarget = autoSingleTarget;
            }
        }

        // Per-player autoSingleTarget overrides the game-level value, so each player can be set independently.
        playerKeys.forEach((key, index) => {
            if (options[key].hasOwnProperty('autoSingleTarget')) {
                players[index].player.user.settings.optionSettings.autoSingleTarget = !!options[key].autoSingleTarget;
            }
        });

        // alternate card arts (purely cosmetic): the game's catalogue and dice, and each player's choice, all before the
        // cards are made, as each card's art is picked then
        if (options.cardArtCatalogue) {
            context.game.cardArtCatalogue = CardArtCatalogue.fromJson(options.cardArtCatalogue);
        }
        if (options.cardArtRandom) {
            context.game.cardArtRandom = options.cardArtRandom;
        }
        playerKeys.forEach((key, index) => {
            players[index].player.user.cardArt = options[key].cardArt;
        });

        // pass decklists to players. they are initialized into real card objects in the startGame() call
        // each entry is [deck, namedCards, resources, drawDeck]
        const customDecks = ownedCards.map((owned, index) => this.deckBuilder.customDeck(index + 1, owned, options.phase));

        players.forEach((player, index) => player.selectDeck(customDecks[index][0]));

        // pass the data for token cards to the game so it can generate them
        context.game.initialiseTokens(this.deckBuilder.tokenData);

        // each player object will convert the card names to real cards on start
        await context.startGameAsync();

        if (options.phase !== 'setup') {
            for (const player of players) {
                player.player.promptedActionWindows[options.phase] = true;
            }

            // Advance the phases to the specified
            context.advancePhases(options.phase, options.phaseTransitionHandler);
        } else {
            // Set action window prompt
            for (const player of players) {
                player.player.promptedActionWindows['action'] = true;
            }
        }

        // return all zone cards to deck and then set them below
        players.forEach((player) => player.moveAllNonBaseZonesToRemoved());

        if (options.phase !== 'setup') {
            // Resources
            players.forEach((player, index) => player.setResourceCards(customDecks[index][2], ['outsideTheGame']));

            // Arenas
            players.forEach((player, index) => player.setGroundArenaUnits(options[playerKeys[index]].groundArena, ['outsideTheGame']));
            players.forEach((player, index) => player.setSpaceArenaUnits(options[playerKeys[index]].spaceArena, ['outsideTheGame']));

            // Hand + discard
            players.forEach((player, index) => player.setHand(options[playerKeys[index]].hand, ['outsideTheGame']));
            players.forEach((player, index) => player.setDiscard(options[playerKeys[index]].discard, ['outsideTheGame']));

            // Set Leader state (deployed, exhausted, etc.)
            players.forEach((player, index) => player.setLeaderStatus(options[playerKeys[index]].leader));
            players.forEach((player, index) => player.setSecondLeaderStatus(options[playerKeys[index]].secondLeader));

            // each player attaches the upgrades other players own that sit on units in this player's arenas
            players.forEach((player, index) => player.attachOpponentOwnedUpgrades(
                ownedCards.flatMap((owned) => owned.opponentAttachedUpgrades)
                    .filter((upgrade) => upgrade.attachedToArenaOf === index + 1)
            ));
        }

        // Set Base damage
        players.forEach((player, index) => player.setBaseStatus(options[playerKeys[index]].base));

        // Deck
        players.forEach((player, index) => player.setDeck(customDecks[index][3], ['outsideTheGame']));

        // Force Token
        players.forEach((player, index) => {
            if (options[playerKeys[index]].hasForceToken) {
                player.setHasTheForce(true);
            }
        });

        // Credit Tokens
        players.forEach((player, index) => {
            const credits = options[playerKeys[index]].credits;
            if (credits && credits > 0) {
                player.setCreditTokenCount(credits);
            }
        });

        // add named cards to context for easy reference (allows us to do "context.<cardName>")
        // note that if cards map to the same property name (i.e., same title), then they won't be added
        const cardNamesAsProperties = this.convertNonDuplicateCardNamesToProperties(
            players,
            customDecks.map((customDeck) => customDeck[1]),
            ownedCards.flatMap((owned) => owned.opponentAttachedUpgrades)
        );

        context.cardPropertyNames = [];
        cardNamesAsProperties.forEach((card) => {
            context[card.propertyName] = card.cardObj;
            context.cardPropertyNames.push(card.propertyName);
        });

        this.registerAllStateWatchers(context.game);

        Util.refreshGameState(context.game);

        if (options.phase !== 'setup') {
            // reset snapshot history after setup so that the history doesn't hold any snapshots of the game state before setup
            context.game.snapshotManager.clearAllSnapshots();
            context.game.state.actionNumber = 0;

            context.game.snapshotManager.moveToNextTimepoint('startOfPhase');
            context.game.snapshotManager.takeSnapshot({
                type: 'phase',
                phaseName: context.game.currentPhase
            });

            context.game.snapshotManager.moveToNextTimepoint('action');
            context.game.snapshotManager.takeSnapshot({
                type: 'action',
                playerId: context.game.getActivePlayer().id,
            });
        }

        this.attachAbbreviatedContextInfo(context, context);
    }

    /**
     * Registers all state watchers from the StateWatcherLibrary to stress test them
     * @param {Game} game
     */
    registerAllStateWatchers(game) {
        const watcherLibrary = new StateWatcherLibrary(game);

        const prototypeMethods = Object.getOwnPropertyNames(StateWatcherLibrary.prototype)
            .filter((prop) => typeof StateWatcherLibrary.prototype[prop] === 'function' && prop !== 'constructor');

        for (const methodName of prototypeMethods) {
            watcherLibrary[methodName]();
        }
    }

    /**
     *
     * @param {SwuTestContext} fromContext
     * @param {any} toObj
     */
    attachAbbreviatedContextInfo(fromContext, toObj) {
        toObj.p1Base = fromContext.player1.base;
        toObj.p1Leader = fromContext.player1.leader;
        toObj.p1SecondLeader = fromContext.player1.secondLeader;
        toObj.p2Base = fromContext.player2.base;
        toObj.p2Leader = fromContext.player2.leader;
        toObj.p2SecondLeader = fromContext.player2.secondLeader;
        for (const playerNumber of [3, 4]) {
            const playerWrapper = fromContext[`player${playerNumber}`];
            if (playerWrapper) {
                toObj[`p${playerNumber}Base`] = playerWrapper.base;
                toObj[`p${playerNumber}Leader`] = playerWrapper.leader;
                toObj[`p${playerNumber}SecondLeader`] = playerWrapper.secondLeader;
            } else {
                delete toObj[`p${playerNumber}Base`];
                delete toObj[`p${playerNumber}Leader`];
                delete toObj[`p${playerNumber}SecondLeader`];
            }
        }

        if ('cardPropertyNames' in toObj) {
            return;
        }

        for (const cardName of fromContext.cardPropertyNames) {
            toObj[cardName] = fromContext[cardName];
        }
        toObj.cardPropertyNames = [...fromContext.cardPropertyNames];
    }

    validatePlayerOptions(playerOptions, playerName, startPhase) {
        // list of approved property names
        const noneSetupPhase = [
            'hasInitiative',
            'resources',
            'groundArena',
            'spaceArena',
            'hand',
            'discard',
            'leader',
            'secondLeader',
            'base',
            'deck',
            'resource',
            'hasForceToken',
            'credits',
            'autoSingleTarget',
            'cardArt'
        ];
        // list of approved property names for setup phase
        const setupPhase = [
            'leader',
            'secondLeader',
            'deck',
            'base',
            'hand',
            'hasInitiative',
            'autoSingleTarget',
            'cardArt'
        ];

        // Check for unknown properties
        for (const prop of Object.keys(playerOptions)) {
            if (!noneSetupPhase.includes(prop) && startPhase !== 'setup') {
                throw new Error(`${playerName} has an unknown property '${prop}'`);
            } else if (!setupPhase.includes(prop) && startPhase === 'setup') {
                throw new Error(`${playerName} has an unknown property '${prop}'`);
            }
        }
    }

    validateTopLevelOptions(options) {
        const allowedPropertyNames = [
            'player1',
            'player2',
            'player3',
            'player4',
            'phase',
            'phaseTransitionHandler',
            'autoSingleTarget',
            'testUndo',
            'enableConfirmationToUndo',
            'format',
            'houseRules',
            'cardArtCatalogue',
            'cardArtRandom',
            'teams'
        ];

        // Check for unknown properties
        for (const prop of Object.keys(options)) {
            if (!allowedPropertyNames.includes(prop)) {
                throw new Error(`test setup options has an unknown property '${prop}'`);
            }
        }
    }

    /**
     * helper for generating a list of property names and card objects to add to the test context.
     * this is so that we can access things as "this.<cardName>"
     */
    convertNonDuplicateCardNamesToProperties(players, cardNames, controlSwapped = []) {
        let mapToPropertyNamesWithCards = (cardNames, player) => cardNames.map((cardName) =>
            this.internalNameToPropertyNames(cardName).map((propertyName) => {
                const isControlSwapped = controlSwapped.filter((card) => card.card === cardName && card.ownerAndController !== player.player.name);
                return {
                    propertyName: propertyName,
                    cardObj: (isControlSwapped.length > 0) ? player.findCardByName(cardName, 'any', isControlSwapped[0].ownerAndController) : player.findCardByName(cardName)
                };
            })
        ).flat();

        let propertyNamesWithCards = players.flatMap((player, index) => mapToPropertyNamesWithCards(cardNames[index], player));

        // remove all instances of any names that are duplicated
        propertyNamesWithCards.sort((a, b) => {
            if (a.propertyName === b.propertyName) {
                return 0;
            }
            return a.propertyName > b.propertyName ? 1 : -1;
        });

        let nonDuplicateCards = [];
        for (let i = 0; i < propertyNamesWithCards.length; i++) {
            if (propertyNamesWithCards[i].propertyName === propertyNamesWithCards[i - 1]?.propertyName ||
              propertyNamesWithCards[i].propertyName === propertyNamesWithCards[i + 1]?.propertyName
            ) {
                continue;
            }
            nonDuplicateCards.push(propertyNamesWithCards[i]);
        }

        return nonDuplicateCards;
    }

    /** Converts an internalName into one or two property names, depending on whether there is a subtitle */
    internalNameToPropertyNames(internalName) {
        const [title, subtitle] = internalName.split('#');

        const internalNames = subtitle ? [title, title + '-' + subtitle] : [title];

        const propertyNames = [];
        for (const internalName of internalNames) {
            const internalNameWords = internalName.split('-');

            let propertyName = internalNameWords[0];
            if (propertyName[0] >= '0' && propertyName[0] <= '9') {
                propertyName = '_' + propertyName;
            }

            for (const word of internalNameWords.slice(1)) {
                const uppercasedWord = word[0].toUpperCase() + word.slice(1);
                propertyName += uppercasedWord;
            }

            propertyNames.push(propertyName);
        }

        return propertyNames;
    }
}

module.exports = GameStateBuilder;