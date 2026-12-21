export interface BoardKey {
  id: string;
  name: string;
  width: number;
}

export type Finger = "little" | "ring" | "middle" | "pointing";

const SHIFTED: Readonly<Record<string, string>> = {
  "~": "`",
  "!": "1",
  "@": "2",
  "#": "3",
  $: "4",
  "%": "5",
  "^": "6",
  "&": "7",
  "*": "8",
  "(": "9",
  ")": "0",
  _: "-",
  "+": "=",
  "{": "[",
  "}": "]",
  "|": "\\",
  ":": ";",
  '"': "'",
  "<": ",",
  ">": ".",
  "?": "/",
};

const LEFT_HAND = new Set("`12345qwertasdfgzxcvb");

const assign = (keys: string, finger: Finger): [string, Finger][] =>
  Array.from(keys, (key) => [key, finger]);

export const FINGERS: Readonly<Record<string, Finger>> = Object.fromEntries([
  ...assign("1qaz0p;/-['=]\\", "little"),
  ...assign("2wsx9ol.", "ring"),
  ...assign("3edc8ik,", "middle"),
  ...assign("4rfv5tgb6yhn7ujm", "pointing"),
]);

const letters = (keys: string): BoardKey[] =>
  Array.from(keys, (key) => ({ id: key, name: key, width: 1 }));

const side = (id: string, name: string, width: number): BoardKey => ({
  id,
  name,
  width,
});

const MAIN_ROWS: readonly (readonly BoardKey[])[] = [
  [
    side("tab", "tab", 1.5),
    ...letters("qwertyuiop[]"),
    { id: "\\", name: "\\", width: 1.5 },
  ],
  [
    side("caps", "caps", 1.75),
    ...letters("asdfghjkl;'"),
    side("enter", "enter", 2.25),
  ],
  [
    side("shift-left", "shift", 2.25),
    ...letters("zxcvbnm,./"),
    side("shift-right", "shift", 2.75),
  ],
  [
    side("ctrl-left", "ctrl", 1.5),
    side("alt-left", "alt", 1.5),
    { id: " ", name: "", width: 9 },
    side("alt-right", "alt", 1.5),
    side("ctrl-right", "ctrl", 1.5),
  ],
];

const NUMBER_ROW: readonly BoardKey[] = [
  ...letters("`1234567890-="),
  side("back", "back", 2),
];

export function keyRows(digits: boolean): readonly (readonly BoardKey[])[] {
  return digits ? [NUMBER_ROW, ...MAIN_ROWS] : MAIN_ROWS;
}

export function isTypedKey(id: string): boolean {
  return id.length === 1;
}

export interface KeyPlace {
  key: string;
  /** Shift is held by the other hand. */
  shift?: "left" | "right";
}

export function whereIs(character: string): KeyPlace {
  if (character === "\n") return { key: "enter" };
  if (character === "\b") return { key: "back" };
  const lower = character.toLowerCase();
  // Accents sit on their own letter; ñ has the key beside L.
  const plain =
    lower === "\u00f1" ? ";" : lower.normalize("NFD").replace(/\p{M}/gu, "");
  const key = SHIFTED[character] ?? plain;
  if (lower === character && SHIFTED[character] === undefined) return { key };
  return { key, shift: LEFT_HAND.has(key) ? "right" : "left" };
}

export function needsNumberRow(text: string): boolean {
  return /[0-9!@#$%^&*()_+=`~-]/u.test(text);
}
