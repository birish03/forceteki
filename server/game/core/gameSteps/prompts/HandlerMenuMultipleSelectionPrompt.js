const HandlerMenuPrompt = require('./HandlerMenuPrompt.js');

/**
 * General purpose menu prompt that allows the user to submit multiple choices at once.
 * Takes a choices object with menu options and an overall handler that is called when the user is done choosing.
 * Clicking a choice selects it, and clicking it again deselects it. Handlers should return true in order to complete the prompt.
 *
 * The properties option object may contain the following:
 * choices            - an array of titles for menu buttons
 * minSelected        - the minimum number of choices the player must submit. Leave undefined to allow the player to submit none.
 * maxSelected        - the maximum number of choices the player is allowed to submit. Leave undefined to allow the player to submit any number.
 * handler            - a handler function that is called with the results of the prompt after the user clicks 'Done': the chosen
 *                      titles and their indexes in `choices`, both in the order they were selected (the indexes tell apart
 *                      two choices with the same title)
 * additionalButtons  - buttons shown after 'Done' that each end the prompt as soon as they are clicked, whatever is selected
 *                      (e.g. Pass), each { text, handler }
 * activePromptTitle  - the title that should be used in the prompt for the choosing player.
 * waitingPromptTitle - the title to display for opponents.
 * source             - what is at the origin of the user prompt, usually a card; used to provide a default waitingPromptTitle, if missing
 */
class HandlerMenuMultipleSelectionPrompt extends HandlerMenuPrompt {
    constructor(game, player, properties) {
        const choices = [...properties.choices];
        const additionalButtons = properties.additionalButtons ?? [];
        const selectedIndexes = [];
        const isValidSelection = () => selectedIndexes.length >= (properties.minSelected ?? 0) &&
          (properties.maxSelected == null || selectedIndexes.length <= properties.maxSelected);

        properties.handlers = choices.map((_, index) => () => {
            const position = selectedIndexes.indexOf(index);
            if (position >= 0) {
                selectedIndexes.splice(position, 1);
            } else {
                selectedIndexes.push(index);
            }
            return false; // Signals that the prompt as a whole is not fully done.
        });
        properties.handlers.push(() => {
            // Small convenience feature: checking the selection limits on submit rather than on selection means that the player can
            // temporarily go over the limit before deselecting excess choices, rather than forcing the opposite order. 'Done' is
            // shown disabled meanwhile.
            if (!isValidSelection()) {
                return false;
            }
            return properties.handler(selectedIndexes.map((index) => choices[index]), [...selectedIndexes]);
        });
        properties.handlers.push(...additionalButtons.map((button) => () => {
            button.handler();
            return true;
        }));
        properties.choices = [...choices, 'Done', ...additionalButtons.map((button) => button.text)];

        super(game, player, properties);

        this.choiceCount = choices.length;
        this.selectedIndexes = selectedIndexes;
        this.isValidSelection = isValidSelection;
    }

    /** @override */
    activePromptInternal() {
        let buttons = this.properties.choices.map((choice, index) => {
            if (index < this.choiceCount) {
                return { text: choice, arg: index, selected: this.selectedIndexes.includes(index) };
            }
            if (index === this.choiceCount) {
                return { text: choice, arg: index, disabled: !this.isValidSelection() };
            }
            return { text: choice, arg: index };
        });
        if (this.game.manualMode && (!this.properties.choices || this.properties.choices.every((choice) => choice !== 'Cancel'))) {
            buttons = buttons.concat({ text: 'Cancel Prompt', arg: 'cancel' });
        }
        return {
            menuTitle: this.properties.activePromptTitle ?? this.getDefaultMenuTitle(),
            buttons,
            controls: this.getAdditionalPromptControls(),
            promptTitle: this.properties.source.name,
            promptUuid: this.uuid,
            promptType: this.properties.promptType
        };
    }

    getDefaultMenuTitle() {
        const { minSelected, maxSelected } = this.properties;
        if (minSelected != null && minSelected === maxSelected) {
            return `Select ${maxSelected} choices and then choose "Done"`;
        }
        return maxSelected
            ? `Select up to ${maxSelected} choices and then choose "Done"`
            : 'Select any number of choices and then choose "Done"';
    }

    getCurrentSelection() {
        return this.selectedIndexes.map((index) => this.properties.choices[index]);
    }
}

module.exports = HandlerMenuMultipleSelectionPrompt;
