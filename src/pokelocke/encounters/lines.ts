/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

/**
 * What people say at the moments that every run has.
 * `{S}` is the player's first Pokemon, `{R}` is the rival's, `{G}` is the one that the professor gave away later. Keep every line true whenever it can come up,
 * and short enough for the message box: `lines.test.ts` checks the length.
 */

// #region Professor Sean

export const PROFESSOR_NAME = "Professor Sean";

export const WELCOMES = {
  first: [
    "Hi there! Welcome to the world of Pokemon! I'm Professor Sean. Your very own journey is about to begin.",
    "Oh, a visitor! I'm Professor Sean. Don't touch the shelf. Actually, do. You need to pick a Pokemon.",
    "You're early! Or I'm late. I'm Professor Sean, and today you get your first Pokemon.",
    "Welcome! I'm Professor Sean. I study Pokemon, and people who think this will be easy.",
  ],
  again: [
    "Back for more? Professor Sean, at your service. Again.",
    "Oh good, you're back! I'm still Professor Sean, and the shelf is still full.",
    "You again! I kept the lab coat on, just in case. Ready for another journey?",
    "Welcome back! New journey, same Professor Sean. Same lab coat, too.",
    "There you are! I told everybody that you'd be back. Nobody took the bet.",
    "Ah, my favorite trainer! I say that to everyone, but today it's you.",
    "Oh, it's you. Quick, everybody, look busy!",
    "You're back! The Pokemon on the shelf just took one step back. All of them.",
    "Another one? You know these don't grow on trees, right? Well, some of them do.",
    "I was just telling the new ones about you. They asked if it's too late to hide.",
    "Welcome back! I've put in a revolving door. It's named after you.",
    "Take your time picking. I'm not saying anything. I'm just saying.",
    "You know, most people only need one first Pokemon.",
    "Look who it is! I've started a file on you. It's mostly question marks.",
    "Back again! Should I explain which end of the Pokemon goes forward?",
    "Hello again! The Pokemon drew straws. The shortest one goes with you.",
  ],
} as const;

/** How the last run ended. */
export type LastEnding = "instant" | "early" | "late" | "league" | "won";

/** On top of the other welcomes, for whoever is back from a run that is over. */
export const WELCOMES_AFTER: Readonly<Record<LastEnding, readonly string[]>> = {
  instant: [
    "Back so soon?",
    "That was quick! I hadn't even sat down yet.",
    "No badges? Not even a small one? They're right there, in the gyms.",
    "Did you forget something? Like a badge?",
    "My tea is still warm. What happened out there?",
    "I waved you off, turned around, and here you are.",
  ],
  early: [
    "Back already? I had you down for at least one more gym.",
    "You got a badge! And then you got me again.",
    "Good start last time. Now let's work on the middle. And the end.",
    "I heard you were doing well. Then I heard the rest.",
  ],
  late: [
    "You were getting somewhere! I'd even told people that I knew you. I took it back.",
    "So many badges, and yet here we both are.",
    "I had a party planned for you. I ate the cake alone. It was good cake.",
    "You got far last time! Far enough that I'd rented out your spot in the lab.",
  ],
  league: [
    "All eight badges, and then that. I watched it on TV. Through my fingers.",
    "So close! I had the banner printed. Do you know what a banner costs?",
    "Eight badges, and you still come to me for a Pokemon. I'm flattered. And worried.",
    "You were this close to the title. I'm holding my fingers up. Look how close they are.",
  ],
  won: [
    "Champion! What, once wasn't enough?",
    "Oh, the Champion needs a Pokemon from me? Let me clear my very busy schedule.",
    "You won! I'm telling everyone it was my Pokemon that did it.",
    "Back to Level 5, Champion. Try not to look so tall.",
  ],
};

/** On top of the other welcomes, if the first Pokemon of the last run fell. */
export const WELCOMES_AFTER_LOSS: readonly string[] = [
  "What happened to the last Pokemon I gave you?",
  "So. Where's {S}? Take your time. I've got all day.",
  "I gave you {S}. You gave me nothing. I'm starting to see a pattern.",
  "{S} had plans, you know. Anyway! Who's next?",
  "I told {S} that you'd be careful. Now I look silly.",
  "Before you pick: {S} trusted you. No pressure.",
  "You left with {S}. You came back with your hands in your pockets.",
];

/** On top of the other welcomes, if the Pokemon that the professor handed over later in the last run fell. */
export const WELCOMES_AFTER_GIFT_LOSS: readonly string[] = [
  "I even gave you {G} on top. A whole extra Pokemon! And?",
  "How's {G}? You know, the extra one? The nice one?",
  "{G} was a present. You're supposed to keep those.",
];

/** How the player's first Pokemon looks to the professor, next to others that are fully evolved. */
export type Impression = "weak" | "ordinary" | "strong" | "legendary";

/** Right after the player has picked. */
export const FIRST_IMPRESSIONS: Readonly<Record<Impression, readonly string[]>> = {
  weak: [
    "You, what's that?",
    "Is that {S}? On purpose?",
    "That {S} looks kind of weak. I'm saying it with love.",
    "I had a whole shelf of Pokemon, and you picked {S}.",
    "{S}! Brave. Or you weren't listening.",
    "I'd wish you luck, but {S} needs more than that.",
    "My lab coat has better stats than {S}.",
    "Did {S} lose a bet, or did you?",
    "Everyone's a critic. Today it's me, about {S}.",
    "Okay. We can work with this. Probably.",
    "Oh. You picked that one on purpose?",
    "{S}! I'll go and find you something else for later. No reason.",
    "Bold. I'd been using {S} as a paperweight.",
    "You looked at every single one, and then you said {S}. Out loud.",
    "No, no, {S} is great. Ignore my face. My face does this.",
  ],
  ordinary: [
    "{S}. Solid. Nobody ever got fired for picking {S}.",
    "{S}, huh? I've seen worse. I've also seen better.",
    "A sensible choice. I'm almost disappointed.",
    "{S} it is. Try not to lose it before lunch.",
    "Good pick. I'll pretend I suggested it.",
    "{S} likes you. Give it a day.",
    "You look ready. {S} looks sleepy.",
    "{S}! It bit me this morning. I'm sure you two will be fine.",
    "Ah, {S}. Not the one I'd have picked. That's why it's your journey.",
    "{S} has been staring at the door all week. Off you go, then.",
    "{S} asked me if you know what you're doing. I changed the subject.",
    "I'll write down {S} next to your name. In pencil.",
    "{S}! Say goodbye to the lab, little one. No, don't look at me like that.",
  ],
  strong: [
    "Oh, you came to win.",
    "{S}? Leave some for the rest of us.",
    "That's going to be a lot of Pokemon one day.",
    "{S}. My rival had one. I don't talk about it.",
    "Strong pick. Now you've got no excuses.",
    "If you lose with {S}, I'm telling everyone.",
    "{S} is small now. Give it time. And space. A lot of space.",
    "{S}! So even you could win with this one. In theory.",
    "Good. {S} can do the thinking for both of you.",
  ],
  legendary: [
    "Is that a legendary? In my lab?",
    "Entire myths are about {S}, and you put it in a ball.",
    "You know {S} can still faint, right? Forever.",
    "I study those from a distance. A big one.",
    "The gods called. They'd like {S} back.",
    "Sure, start with {S}. Very humble.",
    "Lose that one and I'll cry too.",
    "{S} is looking at me. Why is {S} looking at me?",
    "{S} has been around since the dawn of time. Let's see how it does with you.",
    "The fate of the world, and I'm handing it to somebody with an untied shoe.",
  ],
};

/** What the professor always says about Grimer, in place of the others. */
export const FIRST_IMPRESSION_OF_GRIMER = "Dan? Is that you? U really picked Grimer? C'mon bro";

/** On top of the others, for whoever starts with the same Pokemon as in the last run. */
export const SAME_AGAIN: readonly string[] = [
  "{S} again? You two should get a room at the Center.",
  "Back with {S}. This time it's personal.",
  "We have other Pokemon, you know.",
  "{S} remembers last time. So do I.",
  "Let me guess. {S}. I had it ready.",
  "{S} again! I respect it. I don't understand it, but I respect it.",
];

/** On top of those, if it fell in the last run. */
export const SAME_AGAIN_AFTER_LOSS: readonly string[] = [
  "{S} again? The last one would like a word.",
  "Another {S}. I'll keep a third one ready, shall I?",
  "{S}, meet the trainer I warned you about.",
  "This {S} has heard about the last {S}. Be gentle.",
];

/** On top of the others, for a shiny first Pokemon. It takes a win to have one. */
export const SPARKLES: readonly string[] = [
  "It sparkles! Did you polish it?",
  "A champion's {S}. Welcome back.",
  "So shiny. Every trainer will see you coming.",
  "You've won with that one. Show-off.",
  "{S}, but make it fashion.",
  "Careful where you point that {S}. I need my eyes.",
];

export const FAREWELLS: readonly string[] = [
  "Take good care of each other. Good luck!",
  "Off you go! Write to me. Nobody ever writes to me.",
  "Good luck! Stay out of the tall grass. No, wait. Go into the tall grass.",
  "The world is that way. Good luck, you two!",
  "Bring {S} back in one piece. That's all I ask.",
  "Have fun out there! And please don't faint.",
  "Off you go! I'll leave the light on. Just in case.",
  "See you soon! I mean, not too soon. You know what I mean.",
  "Go on, make me proud! Or make me laugh. Either is fine.",
  "{S}, if it gets bad, blink twice.",
  "Good luck! I've bet on you. Not a lot. But on you.",
  "No refunds, no exchanges. Good luck!",
];

/** The second look, when the professor catches up with three more Pokemon. */
export const SECOND_LOOKS: Readonly<Record<Impression, readonly string[]>> = {
  weak: [
    "That's what you started with? It looks kind of weak. Here, take one of these. Please.",
    "Still with {S}? I brought help.",
    "I couldn't sleep. I kept thinking about you and {S}.",
    "{S} made it this far? I owe somebody money.",
    "I've done the math on {S}. Then I ran here.",
    "Don't tell {S}, but I brought you some of the good ones.",
    "How is {S}? No, don't tell me. Look what I've got here.",
    "You're still going? With {S}? I need to sit down.",
  ],
  ordinary: [
    "Not bad so far. Not amazing. You could use some company.",
    "You and {S} look good together. You'd look better with one more.",
    "There you are! {S} walks fast for its size.",
    "Phew, caught you! I ran all the way. In these shoes.",
    "I found these behind the shelf. One of them is yours.",
    "Still in one piece? Good. {S} too? Even better.",
    "You made it to the first gym! I'll be honest, I packed for a funeral.",
    "Surprise! I was in the area. All right, I was following you. Somebody has to.",
  ],
  strong: [
    "{S} doesn't need the help, so I brought what was left.",
    "I'd have brought the strong ones, but you already have {S}.",
    "Somebody with {S} can't be picky. Look, though. They're adorable.",
    "{S} is doing most of the work, isn't it? Get it a friend.",
    "I see {S} is still carrying you. Let's split the load.",
  ],
  legendary: [
    "You have {S}, so you won't mind what I've got left.",
    "With {S} around, these three felt a bit nervous. Be nice.",
    "I gave the strong ones to people without {S}.",
    "{S} could use a friend. Myths get lonely.",
    "I asked who wanted to travel with {S}. These three didn't run fast enough.",
    "You brought {S} to the first gym. That's like bringing a volcano to a barbecue.",
  ],
};

/** The second look, if the player's first Pokemon is gone by then. */
export const CONDOLENCES: readonly string[] = [
  "I heard about {S}. I'm so sorry. Nobody should walk alone.",
  "Oh no. {S}? I hate this part. Here, you need somebody with you.",
  "{S} was a good one. They all are. Let's find you some company.",
  "What happened to the last Pokemon I gave you? You had it for two routes!",
  "Two routes. I gave you {S}, and you had two routes to cross. Fine. Here. Be careful with this one.",
  "You lost {S} already? I'd ask for it back, but, well.",
  "I'm giving you another one. Hold it with both hands this time.",
];

/** `{T}` is the type of the next gym. */
export const OFFERS: readonly string[] = [
  "The gym ahead uses {T} types. Take one of these along!",
  "Next up is a gym full of {T} types. Which one of these is coming with you?",
  "I hear that the gym ahead loves {T} types. Pick a friend for the road!",
  "One of these is yours. Think about it: the gym ahead uses {T} types.",
];

/** Right after the player has picked a good one out of the three. The professor is not being serious. */
export const GOOD_PICKS: readonly string[] = [
  "That choice is so wack. You really chose that?",
  "{G}? Wow. Okay. I mean, it's your life.",
  "Out of all three, you went with {G}? That's so wack.",
  "Oh no. Not {G}. I only brought that one to make the others look good.",
  "{G}. Really. I'm not mad. I'm just going to stand here for a second.",
  "You picked {G}? And nobody's making you? Wow.",
  "Terrible choice. Awful. Can I have {G} back? No reason.",
  "{G}? Ha! Good one. Wait, you're serious?",
];

// #endregion
// #region Rival

export type RivalMoment = "first" | "second" | "last";

export const RIVAL_GREETINGS: Readonly<Record<RivalMoment, readonly string[]>> = {
  first: [
    "Hey, wait for me! I just got my first Pokemon, too. You know what that means. Let's battle!",
    "You picked {S}? Then I'm picking a fight.",
    "{R} and I have been best friends for four whole minutes.",
    "I read half a book about battling. Let's go!",
    "Quick one, before you get good.",
    'I named my strategy. It\'s called "attack".',
    "My {R} thinks your {S} looks nervous.",
    "Loser carries the bags!",
    "I don't have a plan, and you can't stop it.",
    "Wait, which end of the ball does {R} come out of?",
    "I practiced on a tree. The tree won. But I'm ready now!",
  ],
  second: [
    "Three badges already? Same here! Meet my new team.",
    "Three badges? Me too. Let's see who earned theirs.",
    "I finished the book. You're in trouble.",
    "{R} has grown. So have I. Mostly {R}.",
    "I've been losing to people all over the region to get ready for you.",
    "I keep my eyes open now. It helps so much.",
    "Remember when I was bad at this?",
    "I know what you'll do next. I'm at least half sure.",
    "I went back to that tree. We're even now.",
  ],
  last: [
    "I knew you would make it here. You know some of my team, but not all of it!",
    "Eight badges each. One of us is about to feel silly.",
    "{R} was there when I was terrible. {R} gets to see this.",
    "I stopped guessing a while ago.",
    "Victory Road took a lot from me. I didn't give it {R}.",
    "I'd say good luck, but I want to win.",
    "If you beat me, beat the Champion too. That's the deal.",
    "No jokes today. Okay, one: you.",
    "This is the one I've been training for.",
    "I wrote my own book. You're in chapter one. And in the last one.",
  ],
};

/** Only while the player's first Pokemon is still in the party. */
export const RIVAL_REMATCH = "You've still got {S}? Good. {R} wants a rematch.";

/** From the second battle on, the rival heals the party of the player first. */
export const RIVAL_HEALS: readonly string[] = [
  "Let me patch up your team first. I want no excuses!",
  "Hold still, I'm healing yours first. It has to count.",
  "But first, your team gets some rest. I want your best.",
  "Here, my treat: a full heal. Now you can't blame anything.",
];

export const RIVAL_LOSSES: Readonly<Record<RivalMoment, readonly string[]>> = {
  first: [
    "Aw, we only know one move! Just you wait. Next time we will have a whole team.",
    "I was going easy. On purpose. The whole time.",
    "Okay, so there's more to it than attacking. Good to know.",
    "{R}, we talked about this!",
    "Best of three? Best of nineteen?",
    "The sun was in {R}'s eyes.",
    "Fine. I'm reading the other half of that book.",
    "So that's what losing is like. I don't recommend it.",
  ],
  second: [
    "I had a plan for everything, except for you. I need to rethink my team. See you at the League!",
    "The book didn't have a chapter about you.",
    "I was half sure! It was the other half.",
    "Okay. You earned those badges. I'll go and earn mine again.",
    "{R} did great. I have some homework to do.",
  ],
  last: [
    "That was the best battle of my life. There is a town ahead. Get ready, and then win the whole thing!",
    "I gave you everything I had. Now go and beat the Champion for both of us.",
    "Best of nineteen, remember? No? Never mind. Go and win this.",
    "I'm not even mad. Okay, a little. Go and win the League, or I will be.",
    "{R} and I will be in the front row. Don't make us look bad.",
  ],
};

/** After the first battle, if that is where the run ends. */
export const RIVAL_WINS: readonly string[] = [
  "Wait, I won? I WON!",
  "{R}, did you see that? I didn't. My eyes were shut.",
  "We don't have to tell anyone. I'm telling everyone.",
  "Don't quit. I need somebody to beat.",
  'It worked? "Attack" worked!',
];

// #endregion
// #region Champion

export const CHAMPION_GREETINGS: readonly string[] = [
  "They told me someone was coming. They didn't say you'd be smiling.",
  "I've watched your battles. All of them. Some of them twice.",
  "No hints for this one.",
  "I haven't lost in a long time. I miss the feeling a little.",
  "I want your best, not your leftovers.",
  "Some call it luck to get here. Let's find out.",
  "You bring your team and I'll bring mine. Nobody's safe.",
  "One of us walks out as Champion. The door's right there.",
  "Eight badges and four of my best. You must be tired. I'm not.",
];

/** Only if the player has lost somebody. */
export const CHAMPION_ON_LOSSES = "Everyone who reaches this room has buried friends to do it. Show me why.";
/** Only if the player did not start strong, and still has that Pokemon in the party. */
export const CHAMPION_ON_UNDERDOG = "You started with {S}, and you're standing here. I respect that.";

// #endregion

type Names = Partial<Record<"S" | "R" | "T" | "G", string>>;

export function fillIn(line: string, names: Names): string {
  return line.replace(/\{([SRTG])\}/g, (_, key: keyof Names) => names[key] ?? "");
}

/**
 * Pick something to say, but not what was said at this moment of the last run.
 * Lines about somebody without a name here are left out.
 * @param moment - Tells apart the lists that have to take turns
 */
export function pickLine(moment: string, lines: readonly string[], names: Names = {}): string {
  const system = globalScene.gameData.pokelocke;
  system.lastLines ??= {};
  const possible = lines.filter(line =>
    [...line.matchAll(/\{([SRTG])\}/g)].every(([, key]) => names[key as keyof Names]),
  );
  const fresh = possible.filter(line => line !== system.lastLines![moment]);
  const seed = `${globalScene.pokelocke?.runId ?? Date.now()}-${moment}`;
  const line = new SeededPicker(seed).pick(fresh.length > 0 ? fresh : possible);
  system.lastLines[moment] = line;
  return fillIn(line, names);
}
