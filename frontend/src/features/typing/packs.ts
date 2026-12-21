import {
  ENGLISH_EVERYDAY_WORDS,
  ENGLISH_EXTRA_WORDS,
  ENGLISH_WORDS_V1,
} from "./wordList";

export type PackId = "emails" | "stories" | "science" | "common";

export interface TextPack {
  id: PackId;
  name: string;
  hint: string;
}

/** Every English word TypeThock knows, for key practice and the wide pack. */
export const ALL_ENGLISH_WORDS: readonly string[] = [
  ...new Set([
    ...ENGLISH_EVERYDAY_WORDS,
    ...ENGLISH_WORDS_V1,
    ...ENGLISH_EXTRA_WORDS,
  ]),
];

export const TEXT_PACKS: readonly TextPack[] = [
  { id: "emails", name: "Emails", hint: "Everyday messages" },
  { id: "stories", name: "Short stories", hint: "A few lines at a time" },
  { id: "science", name: "Science", hint: "Plain facts, longer words" },
  {
    id: "common",
    name: "Common words",
    hint: `A wider mix of ${String(Math.floor(ALL_ENGLISH_WORDS.length / 100) * 100)} words`,
  },
];

// Written for TypeThock.
const PACK_TEXTS: Record<Exclude<PackId, "common">, readonly string[]> = {
  emails: [
    "Thanks for the update. I will review the draft tonight and send my notes tomorrow morning.",
    "Hi Sam, could we move our call to three? My train is running late and I want to give this my full attention.",
    "Good morning, everyone. The office will close early on Friday, so please send your reports by noon.",
    "I enjoyed meeting you today. The photos you asked for are attached, along with a short list of prices.",
    "Just a quick reminder that rent is due on the first. Let me know if you have any questions.",
    "Sorry for the slow reply. I was away last week and I am only now catching up with my messages.",
    "The package arrived safely, thank you. One cup was cracked, but the rest of the set looks lovely.",
    "Would you like to join us for dinner on Saturday? Nothing fancy, just soup, bread, and good company.",
    "Please find the signed form below. If you need anything else from me, I am at my desk until five.",
    "We loved your idea for the garden. Could you tell us how long it would take and what it might cost?",
  ],
  stories: [
    "The lighthouse keeper had one rule: never answer the radio after midnight. Tonight it spoke his name.",
    "Every morning the old dog walked to the station alone. Every evening he came home with a different friend.",
    "She planted the coin as a joke. By spring a small silver tree was humming in the yard.",
    "The map was wrong about the river, the road, and the town. It was right about the dragon.",
    "Grandfather fixed clocks for sixty years. When he retired, the whole street began running five minutes late.",
    "The last train was empty except for a boy with a birdcage. Inside it, a tiny cloud was raining.",
    "Nobody believed the baker could smell the weather. Then she shut her shop on the sunniest day of the year.",
    "The robot was built to fold shirts. In the quiet hours it folded paper boats and sent them down the drain.",
    "They found the door behind the bookshelf in the first week. It took them a year to knock.",
    "The snow remembered every footprint. In the morning it showed her two sets, though she had walked alone.",
  ],
  science: [
    "Light from the sun takes about eight minutes to reach us, so we always see it as it was, never as it is.",
    "An octopus has three hearts and blue blood. Two of those hearts stop beating while it swims.",
    "Honey keeps for a very long time because it holds so little water that bacteria cannot grow in it.",
    "Sound travels faster through water than through air, and faster still through solid steel.",
    "Your bones are alive. They rebuild themselves slowly, and most of your skeleton is renewed every ten years.",
    "Bamboo is a grass, not a tree, and some kinds can grow close to a yard in a single day.",
    "The moon is moving away from the Earth by about an inch and a half every year.",
    "Lightning heats the air around it so quickly that the air explodes. That explosion is the thunder we hear.",
    "Trees in a forest can share water and sugar through fungi that connect their roots underground.",
    "A teaspoon of healthy soil can hold more living things than there are people on the planet.",
  ],
};

const COMMON_PACK_WORDS = 40;

export function packText(id: PackId, seed: number): string {
  if (id === "common") {
    // Step through the list with a stride that shares no factor with its size.
    const size = ALL_ENGLISH_WORDS.length;
    let stride = 1 + (seed % (size - 1));
    const gcd = (left: number, right: number): number =>
      right === 0 ? left : gcd(right, left % right);
    while (gcd(stride, size) !== 1) stride += 1;
    return Array.from(
      { length: COMMON_PACK_WORDS },
      (_, index) => ALL_ENGLISH_WORDS[(seed + index * stride) % size] ?? "",
    ).join(" ");
  }
  const texts = PACK_TEXTS[id];
  return texts[seed % texts.length] ?? texts[0] ?? "";
}
