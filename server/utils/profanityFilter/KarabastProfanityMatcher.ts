import type { RegExpMatcherOptions } from 'obscenity';
import { collapseDuplicatesTransformer, remapCharactersTransformer, resolveConfusablesTransformer, resolveLeetSpeakTransformer, toAsciiLowerCaseTransformer, RegExpMatcher, DataSet, pattern } from 'obscenity';
import { basicProfanityList, normalizedPattern } from './termLists/BasicProfanityList';
import { ordinaryWords } from './termLists/OrdinaryWords';

/**
 * Creates a collapseDuplicatesTransformer with standard thresholds for profanity matching.
 * Custom thresholds allow certain characters to appear twice consecutively without collapsing.
 */
function createCollapseDuplicatesTransformer() {
    return collapseDuplicatesTransformer({
        defaultThreshold: 1,
        customThresholds: new Map([
            ['b', 2], // a_bb_o
            ['e', 2], // ab_ee_d
            ['o', 2], // b_oo_nga
            ['l', 2], // fe_ll_atio
            ['s', 2], // a_ss_
            ['g', 2], // ni_gg_er
        ]),
    });
}

/** Writes `l` as `i`, as `normalizedPattern` does. After the duplicates are collapsed, which allows two of `l` only */
const sameLetterForLookalikesTransformer = remapCharactersTransformer({ i: 'l' });

/**
 * A set of transformers to be used when matching blacklisted patterns with the
 * [[englishDataset | english word dataset]].
 */
const englishRecommendedBlacklistMatcherTransformers = [
    resolveConfusablesTransformer(),
    resolveLeetSpeakTransformer(),
    toAsciiLowerCaseTransformer(),
    // See #23 and #46.
    // skipNonAlphabeticTransformer(),
    createCollapseDuplicatesTransformer(),
    sameLetterForLookalikesTransformer,
];

/**
 * Same as above but without leet speak transformation.
 * This allows matching terms that contain leet speak characters literally (e.g., "4skin").
 */
const englishRecommendedBlacklistMatcherTransformersNoLeet = [
    resolveConfusablesTransformer(),
    toAsciiLowerCaseTransformer(),
    createCollapseDuplicatesTransformer(),
    sameLetterForLookalikesTransformer,
];

const hateGroupNamesTransformers = [
    resolveConfusablesTransformer(),
    resolveLeetSpeakTransformer(),
    toAsciiLowerCaseTransformer()
];

/**
 * A set of transformers to be used when matching whitelisted terms with the
 * [[englishDataset | english word dataset]].
 */
const englishRecommendedWhitelistMatcherTransformers = [
    toAsciiLowerCaseTransformer(),
    collapseDuplicatesTransformer({
        defaultThreshold: Number.POSITIVE_INFINITY,
        customThresholds: new Map([[' ', 1]]), // collapse spaces
    }),
];

/**
 * Recommended transformers to be used with the [[englishDataset | english word
 * dataset]] and the [[RegExpMatcher]].
 */
const englishRecommendedTransformers: Pick<
    RegExpMatcherOptions,
	'blacklistMatcherTransformers' | 'whitelistMatcherTransformers'
> = {
    blacklistMatcherTransformers: englishRecommendedBlacklistMatcherTransformers,
    whitelistMatcherTransformers: englishRecommendedWhitelistMatcherTransformers,
};

const englishRecommendedTransformersNoLeet: Pick<
    RegExpMatcherOptions,
	'blacklistMatcherTransformers' | 'whitelistMatcherTransformers'
> = {
    blacklistMatcherTransformers: englishRecommendedBlacklistMatcherTransformersNoLeet,
    whitelistMatcherTransformers: englishRecommendedWhitelistMatcherTransformers,
};

function buildProfanityList() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const additionalTerms = require('./termLists/AdditionalProfanityTerms.json');

    const additionalTermsDataset = new DataSet<{ originalWord: string }>();

    for (const term of additionalTerms) {
        additionalTermsDataset.addPhrase((phrase) => phrase.setMetadata({ originalWord: term }).addPattern(normalizedPattern`${term}`));
    }

    const { blacklistedTerms, whitelistedTerms } = additionalTermsDataset.addAll(basicProfanityList).build();
    return { blacklistedTerms, whitelistedTerms: [...whitelistedTerms, ...ordinaryWords] };
}

/** A name this short is an abbreviation or a common word, and counts only as a word of its own: `AC` is in `JACK` */
const longestWholeWordOnly = 4;

function buildHateGroupsList() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const hateGroupNames = require('./termLists/HateGroupNames.json');

    const hateGroupNamesDataset = new DataSet<{ originalWord: string }>();

    for (const term of hateGroupNames) {
        const termPattern = term.length <= longestWholeWordOnly ? pattern`|${term}|` : pattern`${term}`;
        hateGroupNamesDataset.addPhrase((phrase) => phrase.setMetadata({ originalWord: term }).addPattern(termPattern));
    }

    return hateGroupNamesDataset.build();
}

export const karabastProfanityMatcher = new RegExpMatcher({
    ...buildProfanityList(),
    ...englishRecommendedTransformers,
});

export const karabastProfanityMatcherNoLeet = new RegExpMatcher({
    ...buildProfanityList(),
    ...englishRecommendedTransformersNoLeet,
});

export const hateGroupsMatcher = new RegExpMatcher({
    ...buildHateGroupsList(),
    ...hateGroupNamesTransformers,
});
