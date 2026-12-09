export class AnonymousSpectator {
    public readonly name = 'Anonymous';
    public readonly buttons = [];
    public readonly menuTitle = 'Spectator mode';

    /**
     * Whether this spectator is shown the cards no player but their owner sees, such as hands and resources: only the
     * person watching a development game of bots ({@link Game.getState}'s `revealHiddenCards`)
     */
    public readonly seesHiddenCards: boolean;

    public constructor(seesHiddenCards = false) {
        this.seesHiddenCards = seesHiddenCards;
    }

    public getCardSelectionState() {
        return {};
    }
}
