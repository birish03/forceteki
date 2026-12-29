# Twin Suns rules spec (fork)

The rules this fork implements, with their status in the engine. Source: **Comprehensive Rules v9.0 ("10/9/26 – V 9.0", PDF built 2026-08-17)**, §11 *Playing With More Than Two Players* and §12 *Twin Suns*, supplied by the user as `SWH_Comp_Rules_v9_0_c4aa591948.pdf`.

**v9.0 against v8.0.** §11–12 have the same text (only "Leader side" became "leader side"). v9.0 adds two rules elsewhere that matter for multiplayer; they are rows 7.1.4a and 1.5.2e below. The attack rule (6.3.1 "Declare intent") is unchanged: the target is "an enemy unit or an opponent's base", and the defending player is the opponent who controls it. A per-topic summary of the older v7.0 is in `.claude/reference/swu-rules/09-special-rules.md`.

Every engine change for Twin Suns cites a rule ID from this file, and every rule here gets a test under `test/scenarios/TwinSuns/`.

Status key:
- **done**: implemented and tested upstream (Faux Suns, 1v1).
- **1v1 only**: works for two players, needs N-player work.
- **todo**: not started.

## §11 Multiplayer (applies to Twin Suns, CR 12.1.2)

| ID | Rule (paraphrased) | Status | Phase |
|---|---|---|---|
| 11.2.1 | Mulligan decisions go clockwise, starting with the active player. | partly: the initiative player decides first, then the others decide at the same time instead of strictly clockwise. They can't see each other's choices first, which is the only difference. The initiative choice offers each opponent by name. | 2 (refine later) |
| 11.2.2 | Each player has their own portion of each arena, and each portion is part of the shared arena. Units may attack enemy units in any opponent's portion. | todo (client layout and attack targeting) | 2, 5 |
| 11.2.3 | The initiative player acts first, then turns go clockwise. | **done** (seat order in `Game`, `getPlayersInTurnOrder`, `rotateActivePlayer` skips players who have passed; `MultiplayerTurnOrder.spec.ts`) | 1 |
| 11.2.4 | The action phase ends once every player has passed consecutively. | **done** (`Game.actionPhasePassStreak` replaces the single "previous player passed" flag; `ActionWindow.pass`) | 1 |
| 11.3.1 | When a base reaches 0 HP, that player is **eliminated**. Cards they own are *removed from play* (this is not "defeated" or "leaves play", so no triggers). Others' cards in their play area go to their owners' discard piles. Their pending triggers are ignored. | **done** (`Game.eliminatePlayer`, `TriggerWindowBase` drops their triggers; `Elimination.spec.ts`). The base stays in its zone at 0 HP as a marker, and abilities can't affect it. TSTODO: another player's *leader* upgrade on a unit that leaves. | 2 |
| 11.3.1a | Units captured by a removed unit return to their owners' control. | **done** (they return exhausted, CR 1.16.5c) | 2 |
| 11.3.2 | An eliminated player can't return, can't be healed, and can't be affected by abilities. | **done** (left out of `opponents` and turn order; `CardTargetSystem` and `PlayerTargetSystem` refuse them) | 2 |
| 11.3.3 | Lasting and delayed effects the eliminated player created earlier in the round stay active, and the remaining players resolve them as fully as possible. | works by default: effects aren't removed on elimination (needs a card test) | 2 |
| 11.3.4 | If the eliminated player held the initiative counter, it goes back to the centre, available. | **done** during the action phase (`Elimination.spec.ts`). After an elimination in regroup the game ends at the end of that phase anyway. | 2 |
| 11.4.2 | "Opponent" means any one other player and "opponents" means every other player. A single-opponent ability lets its player or controller choose the opponent. | **done**: `chooseOpponent` / `context.getOpponent()`, where the player picks the opponent before the ability resolves (`ChooseAnOpponent.spec.ts`), or `selectOpponent` when only a part of the ability concerns one. A constant ability's "an opponent" is any opponent (R1). "Choose a player" lists every player, in 2v2 the teammate too (`ChooseAPlayer.spec.ts`, `YouAndYourTeammate.spec.ts`). "Each opponent" is every opponent (`EachOpponent.spec.ts`). No card reads the single `.opponent` any more. | 3 |
| 11.4.3 | Abilities that affect several players resolve simultaneously when possible. Otherwise the controller picks the order (example: Thrawn). | todo | 1, 3 |
| 11.4.4 | Sentinel only protects its own controller's units and base. | **done** (engine already checked per controller; `MultiplayerAttack.spec.ts`) | 1 |
| 11.4.5 | If the defending unit changes control to a third player mid-attack, the attack continues with the new controller as the defending player. In 2v2 it ends if the attacking player's teammate gets the unit (T3). | done (`Attack.unitChangedController`; `DefenderChangesControl.spec`) | 2 |
| 6.3.1 | An attack targets an enemy unit or **an opponent's** base. The defending player is the opponent who controls the target. | **done** (`MultiplayerAttack.spec.ts`) | 1 |
| 7.6.10 (multiplayer) | When several players' triggered abilities wait at once, the active player picks one player at a time to resolve all of theirs. | **done**, our extension of the two-player rule (`TriggerWindowBase.promptForNextResolvingPlayer`; `MultiplayerTriggerOrder.spec.ts`). 1v1 keeps its You/Opponent prompt. | 2 |
| 7.1.4 / 7.1.4a | When an ability affects several players and they can't be affected at once, its controller picks the order. **New in v9.0:** choices made about *hidden* information (e.g. each player discards a card from hand) are made independently, then resolved at the same time. Choices about *open* information (e.g. each player defeats a friendly unit) are made one after another, then resolved at the same time. | **done for the cards that need it**: each player is asked in turn, in player order from the player with the initiative (`Player.opponentsInPlayerOrder`), and what they chose resolves together (`simultaneous`): Giant Gorax, K-2SO (Cassian's Counterpart), Ziton Moj (Sowing Chaos), Emissary's Sheathipede and Wartime Profiteer. Lom Pyke (Making a Withdrawal) says "in player order", so each heal happens before the next player is asked (`sequential`). Simplification: the controller isn't asked to pick the order; player order is used. A hidden choice, such as a discard from hand, is also asked in turn, but nothing moves until everyone has chosen, so no one sees another's choice first. | 2, 3 |
| 1.5.2e | **New in v9.0:** "exchange control" of two cards means one card the player controls and one card **an opponent** controls; the two players swap them. No eligible card on either side means no exchange. | **done** (`core/utils/ExchangeControl.ts`, for Choose Sides and Double-Cross; in 2v2 the teammate's units don't count, R22) | 3 |
| 7.5.13f/g Bounty | Bounty is resolved by an opponent of its controller. With more than 2 players, the opponent who defeated or captured the unit is the one who may collect. If you defeat or capture your own unit, you choose an opponent. If the units of two opponents defeat it together, its controller chooses one of the two. The controller of the unit that dealt the damage is responsible, whoever used its ability (1.18.1a). | **done** (`BountyAbility.getBountyCollector`; `MultiplayerBounty.spec.ts`). When you defeat or capture your own unit, the trigger is yours until you choose the opponent, who then decides whether to collect it (`getResolvingPlayerChoice`, `AbilityResolver.chooseResolvingPlayer`). Confirmed by the user, 2026-12-02. | 3 |

## §12 Twin Suns

| ID | Rule (paraphrased) | Status | Phase |
|---|---|---|---|
| 12.2 | Deck has exactly 2 different leaders (not both Heroism and Villainy), exactly 1 base, at least 80 other cards, and 1 copy per card, leaders included. | done (`DeckValidator`, `SwuSetData` FauxSuns rules) | — |
| 12.3 | Both leaders give aspects, and they exhaust, deploy and are defeated independently. | done (`getAllDeckLeaders`, `TwoLeaders.spec.ts`) | — |
| 12.4 | Both leaders go into play during setup. Blast and plan counters go in the centre. | done for 1v1 | 2 |
| 12.5.2a | Taking **blast** deals 1 damage to **each opponent's** base. | **done** (`ClaimCounterSystem`; `MultiplayerTurnOrder.spec.ts`) | 1 |
| 12.5.2b | Taking **plan**: draw 1, then put 1 card from hand on the bottom of the deck. | done (`ClaimPlanCounterPutOnBottomSystem`) | — |
| 12.5.3 | "Take an available counter" replaces "take the initiative". It counts as passing, and that player passes for the rest of the round but still resolves their triggers. | done | — |
| 12.5.4 | At most one counter per player per round, but a player may hold several (e.g. initiative kept from a previous round). | done (`Game.hasUnclaimedClaimableCounter`, checked for 4p) | — |
| 12.5.5 | Blast and plan go back to the centre at the start of regroup. | done (`ActionPhase.tearDownActionPhase`) | — |
| 12.6.1a/b | No voluntary pass while a counter can still be taken. A player who took a counter must pass. | done (`ActionWindow.getActionButtons`, checked for 4p) | — |
| 12.6.1c | With 3 players the last counter ends the phase. With 4 players, once all 3 counters are taken the remaining player may pass to end the phase. | **done** (`MultiplayerTurnOrder.spec.ts`, 3p and 4p) | 1 |
| 12.6.2 | Whoever eliminates a player heals 5 from their own base, after elimination resolves. Eliminating yourself heals nobody. | **done** (the eliminator is the last player to damage that base, `Damage.lastDamagedBy`) | 2 |
| 12.7.1 | After the first elimination, the game ends when the **current phase** ends. Most base HP wins. | **done** (`Phase.endPhase` then `Game.checkTwinSunsGameEndAtEndOfPhase`). It ends at once if fewer than 2 players remain. | 2 |
| 12.7.2 | "This phase" effects still expire, and "at the end of the phase" triggers still resolve, before the game ends. | **done** (the check runs after the end-of-phase window) | 2 |
| 12.7.3 | Players tied for most HP share the win. | **done** ("X and Y share the victory"); the client still needs a shared-win screen | 2, 5 |

## Our rulings (decided by the user, 2026-12-02)
Card text that needed a decision with 3–4 players. Specs: `test/scenarios/TwinSuns/MultiplayerCardRulings.spec.ts`.

| Topic | Ruling | Where |
|---|---|---|
| "The player to their right" | The previous player in turn order: turns go clockwise, so the next player is on your left. "Player order" starts with the player who has the initiative. | Impropriety Among Thieves, Reveal Intentions |
| Impropriety Among Thieves | You choose a ready non-leader unit of every player in one go. Each chosen unit moves to the player on its controller's left, and goes back to its owner at the start of regroup. If any opponent has no such unit, nothing happens. | `ImproprietyAmongThieves.ts` |
| Reveal Intentions | In player order, each player discards a card from the hand of the player to their right; then everyone draws. | `RevealIntentions.ts` |
| The Wrong Ride | The 2 enemy resources may come from any opponents: both from one, or one each from two. | `TheWrongRide.ts` |
| Breach | The excess damage goes to the enemy base the player chooses, not necessarily the damaged unit's controller's. | `Breach.ts` |
| Vermillion | Its controller chooses any player's deck to reveal from, the player who may play the card, and, if they do, which other player creates the Credits (themselves included). | `VermillionQirasAuctionHouse.ts`; follow-up steps can name their player with `resolvingPlayer` |
| Undo | With several opponents an undo never needs approval: it happens at once (a choice for our games among friends). 1v1 games are unchanged. | `Game.confirmationRequiredForRollback`; `MultiplayerUndo.spec.ts` |

## House rules (chosen by a private lobby's host, added 2026-12-03)
These are not part of the CR. Each is off unless the host turns it on, and a game with any of them on isn't reported to the stats sites. Specs: `test/scenarios/HouseRules.spec.ts` and `test/server/gamenode/lobby/HouseRules.spec.ts`.

| House rule | What it does | Where |
|---|---|---|
| Extra base HP | The host picks an amount from 0 to 50, and every base's HP goes up by that amount. Works in any format. | `core/HouseRules.ts`, `BaseCard.getHp` |
| Credit and Restore counters | Twin Suns and Faux Suns only. Two more counters to claim in the action phase, each turned on separately. **Credit:** the claimer creates a Credit token. **Restore:** the claimer heals 1 damage from their base. They follow the Plan and Blast rules (12.5.3–12.5.5, 12.6.1a/b): claiming one is your action and you pass for the rest of the phase; each player claims one counter a round; they return to the centre at the start of regroup. With 4 or 5 counters every player claims one, so the last claim ends the phase, and 12.6.1c's "remaining player may pass" doesn't come up. | `ClaimCounterSystem`, `Game.claimCounterTypes` |

## 2v2 Twin Suns (house format, decided by the user 2026-12-04)
Not part of the CR, and not Always Two (Doubles), the official 2v2 format, which comes later (roadmap 8b). Twin Suns rules (§11, §12) apply unless a row here says otherwise. Specs: `test/scenarios/TwinSuns/Teams/`.

| ID | Rule | Status |
|---|---|---|
| T1 | **Decks and players:** four players with ordinary Twin Suns decks (two leaders each), in two teams of two. | done (`TeamLobbies.spec`: a game starts only with two full teams) |
| T2 | **Teams and seats:** the host of a private Twin Suns lobby turns on Teams and assigns each player or bot to Team 1 or 2. Teammates sit across, so turns go clockwise and alternate teams (A, B, A, B; CR 11.2.3). | done (`Teams.spec`, `GameTeams.spec`, `TeamLobbies.spec`; client `test/lobby/teams.test.tsx`, `TwinSunsTeams.*.test.tsx`) |
| T3 | **Opponents:** a player's opponents and enemies are the other team's two players, never the teammate. "An opponent", "each opponent", "enemy" and the defending player only ever mean them. Units attack only enemy units and enemy bases (6.3.1). | done (`Teams.spec`) |
| T4 | **Friendly means the team:** the teammate's units, upgrades, resources, leaders and base are friendly. An effect, condition or cost that says "friendly" can use them (upstream ruling R24). Example: "give an Experience token to any number of friendly units" may pick the teammate's units. A Pilot can be played on the teammate's Vehicle; the player keeps the upgrade (R36). Only cards in play are shared: the teammate's hand, deck and discard pile stay theirs (T6). Cards that count or check friendly units, friendly leaders or "a friendly unit was defeated this phase" include the teammate's (Crucible, Encouraging Leadership, Unity of Purpose's count, Last Words), and "each player" includes the teammate (Galactic Escalation). | done (`Friendly.spec`, `FriendlyCards.spec`; the card sweep of 2026-12-06) |
| T5 | **Only your own:** you attack only with units you control (Mon Mothma's "attack with any number of friendly units" uses only yours; so do Ambush and "attack with a unit"). You play only your own cards, pay only with your own resources, deploy only your own leaders (and so use Plot only then), and use only your own cards' action abilities. Exploit defeats only your own units, and Coordinate counts only your own. A teammate's resources can be chosen by "friendly resource" effects but never spent (R46). | done (`Friendly.spec`; Coordinate and Plot already counted only your own) |
| T6 | **"You", "your", "you control"** mean the player alone: "your base", "your hand", "a unit you control", "if you control …", "you played …" never include the teammate. A teammate's hand or discard pile is never "your hand" or "your discard pile". Unity of Purpose gives its bonus only to units you control; an "enemy" or "opponent" check never matches the teammate (Gideon Hask, Lurking TIE Phantom's "enemy card abilities"). | done (`Friendly.spec`, `FriendlyCards.spec`) |
| T7 | **Sentinel** protects only its controller's units and base, as in Twin Suns (11.4.4). A teammate's Sentinel doesn't stop an attack on you. | done (`Teams.spec`) |
| T8 | **Bounty** is collected by an enemy of the unit's controller. If its controller or their teammate defeats or captures it, the defeating player chooses which enemy collects it (R41). | done (`BountyAbility`; `Teams.spec`) |
| T9 | **A defeated base** (decided by the user 2026-12-06): a player whose base is defeated is not eliminated. The base stays at 0 HP and can't be attacked, damaged or healed; its player keeps their units, leaders, resources and hand, takes turns and claims counters. The enemy who defeated the base heals 5 damage from their own base, if it is still standing (as 12.6.2). A player who concedes or leaves is eliminated as in Twin Suns (11.3). | done (`TeamEnd.spec`) |
| T10 | **Winning** (decided by the user 2026-12-06): a team is out when both its players' bases are defeated (or its players have conceded), and the game ends at once: the other team wins, a player of theirs whose base was defeated too. There is no end-of-phase countdown and no comparing of base HP. A win or loss from a card effect applies to the whole team (R50): Final Showdown loses for both, Confidence in Victory wins for both, and a teammate's units also stop Confidence in Victory. | done (`TeamEnd.spec`) |
| T11 | **Teammates see each other's hands.** The enemies still see neither hand. The table marks the teammate and opens their hand from their seat; a spectator sees each player's team and no hand. | done (`TeamEnd.spec`, capture `twinSunsTeams`; client `TwinSunsTeams.*.test.tsx`) |
| T12 | **Team chat:** the two teammates have a chat only they see, beside the table chat (a Table/Team switch in the chat drawer). | done (`TeamLobbies.spec`; client `TwinSunsTeams.player3.test.tsx`) |

**"A player", "each player" and "another player" include the teammate** (2026-12-29, by the printed text): "choose a player" (`PlayerTargetResolver`, buttons "You", "Opponent: name", "Teammate: name"), "deal indirect damage to a player" (the teammate assigns it, even against a card that lets you assign damage you deal to opponents), "a deck", "ready a resource", and Impropriety Among Thieves, which needs a unit of all four players.

**The teammate's cards that a player uses up or uses** (2026-12-29; corrects a note of 2026-12-06, which kept these to the player's own):
- The teammate's resources and Credit tokens are friendly in every use, as a cost too (R21, R23, R46), but a player never spends them (R46) and never defeats a teammate's Credit token to pay 1 less (R56). An effect on "a friendly resource" or "a friendly Credit token" asks whose, unless there is only one way to do it (`readyFriendlyResources` and its neighbours in `PlayerChoices.ts`; `FriendlyResources.spec`). "Ready 2 resources" offers the team's only: an opponent's are allowed by the text, but never useful.
- A player's own card can use the "When Defeated", "When Played" or "On Attack" ability of the teammate's unit, and "you" in it is the player using it (R25, R47): Shadow Caster, Chimaera (Reinforcing the Center), Fire Across the Galaxy.
- Asajj Ventress (Death From Above) can replace the teammate's attacker. Corvus can attach the teammate's Pilot, who keeps control of it (R52). Bothan-5 captures from your own discard pile, so only a unit you own, whichever of you controlled it.
- Babu Frik keeps to your own units: the attack must be yours (T5).

**Other readings of the printed text** (2026-12-29):
- "3 or more damage to an enemy base" is one base, not all of them together.
- What happened earlier in the phase still counts after the player it happened to was eliminated; 11.3.2 only stops new effects on them.
- "The most units" (Crix Madine) compares with every other player, the teammate too.
- A card "was defeated this phase" only as the type of card it was defeated as (official ruling, 2025-02-18): a Pilot defeated as an upgrade is not "a unit that was defeated this phase" (Spark of Hope, The Emperor's Legion). This changes two-player games too.

**One attack on units of two different opponents** (2026-12-29; Darth Maul, Revenge At Last, and any ground unit that borrows his ability with Improvised Identity; rulings R60, R63, R64):
- Each defender's controller is a defending player, and "the defending player" in an ability means each of them: their bases, units, hands, decks and resources (`Attack.getDefendingPlayers()`). Overwhelm sends each defender's excess damage to the base of that defender's own controller, also when the defender has already left play.
- A condition on the defending player or the defending unit ("if the defending player controls …", "while attacking a damaged unit") is met if one of them meets it (IG-88, Grand Admiral Thrawn (Victory Is Mine), First Legion Snowtrooper, Marrok's Fiend Fighter).
- An effect on "the defending unit" applies to each defender it can apply to (Jedi Lightsaber, Bossk and Rukh to both; Boba Fett (Disintegrator) only to one that is exhausted).
- "If this unit dealt combat damage to an opponent's base, that opponent …" is one opponent, whom the player chooses if both bases were damaged (R18): Whistling Birds, Rash Action. "3 damage to a base" in such a condition is damage to one base (Shin Hati).
- Condemn is one trigger for each defending player, resolved in the order the attacking player chooses.
- Sentinel is checked for each defending player on their own.
- Two-player games gain from this too: several cards stopped the game when one unit attacked two units of the same opponent.

## Questions answered by CR v8.0
These were open in our plan; the official text settles them.
- **Passing:** see 12.5.3 and 12.6.1a–c.
- **Game end:** the end of the *phase*, not the round (12.7.1). Heal 5 (12.6.2). Ties share the win (12.7.3).
- **An eliminated player's cards:** see 11.3.1 and 11.3.1a. Cards they *own* are removed from play, *including their units that other players control*. Cards other players own that sit in the eliminated player's play area go to their owners' discard piles.
- **"An opponent" / "each opponent":** see 11.4.2 and 11.4.3. Attacks may target any opponent's units or base (11.2.2, 11.4.4).

## Still open
- Trigger order with several players (7.6.10 is worded for two players). We implemented the natural extension: the active player picks the next player to resolve, one at a time. Confirm with a ruling.
- The seven ruling gaps in `long-term-project-docs/twin-suns/open-questions.md` (upstream). Six concern 2v2 (Always Two). The Twin Suns one is #6: a partial effect without "then" after an elimination (Urgent Mission).
- 11.3.1 wording: "cards they own are removed from play". Do *upgrades* the eliminated player owns that are attached to other players' units also leave? Our reading is yes; confirm with a ruling.
- Twin Suns ban list: none found in the CR. Check FFG's current Twin Suns announcements before Phase 4.
- Interpretation rulings R1–R64 are in `long-term-project-docs/twin-suns/test-research/rulings.md` (upstream research; the shorter `twin-suns/rulings.md` stops at R57).
