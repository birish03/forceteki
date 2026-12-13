/** The bot strategies there are, by the name self-play and its runner use for them */
export enum BotStrategyName {

    /** Any legal answer at random (B1): the baseline */
    Random = 'random',

    /** Rules of thumb (B2) */
    RulesOfThumb = 'rules',

    /** Plays its actions out in simulations and keeps the best (B4) */
    Hard = 'hard',

    /** Hard, leaning towards the plan a language model made (Track L) */
    Diplomat = 'diplomat',
}
