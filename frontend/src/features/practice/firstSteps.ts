export interface FirstStep {
  title: string;
  /** Letters that are new in this step. */
  adds: string;
  words: readonly string[];
}

/** Seven short rounds. Each uses only letters met so far. */
export const FIRST_STEPS: readonly FirstStep[] = [
  {
    title: "the middle row",
    adds: "asdfjkl",
    words: "as ask sad fall all dad lad salad flask falls".split(" "),
  },
  {
    title: "words with e and i",
    adds: "ei",
    words: "side life field like idea see file safe lake said".split(" "),
  },
  {
    title: "words with r and u",
    adds: "ru",
    words: "use sure rule fire read free are real full rise".split(" "),
  },
  {
    title: "words with t, o and h",
    adds: "toh",
    words: "the to that house other for short out three this".split(" "),
  },
  {
    title: "words with n, g and y",
    adds: "ngy",
    words: "and your thing any long going enjoy night only yes".split(" "),
  },
  {
    title: "words with w, c, m and p",
    adds: "wcmp",
    words: "people much with come place when could many help want".split(" "),
  },
  {
    title: "words with b, v, x, q and z",
    adds: "bvxqz",
    words: "about give next quick size have before box very question".split(" "),
  },
];
