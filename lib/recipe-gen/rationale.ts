const SENTENCE_BOUNDARY = /\r?\n|(?<=[.!?])\s+(?=[\p{Lu}"'“‘«([{])/u;

const NUMBER_WORD =
  /(?<!\p{L})(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(?!\p{L})/giu;
const DECADE_WORD = /(?<!\p{L})(?:tens|teens|twenties|thirties|forties|fifties|sixties|seventies|eighties|nineties)(?!\p{L})/giu;

// Product codes such as US-05 or WLP001, and 2-row
const NAME =
  /(?<![\p{L}\d])(?!(?:OG|FG|ABV|IBU|EBC|SRM)(?!\p{L}))\p{Lu}{1,4}-?\d+(?:\/\d+)?(?![\p{L}\d]|[.,]\d)|\d+[- ]row(?!\p{L})/gu;

const PERCENT = /%|(?<!\p{L})per[\s-]?cent(?!\p{L})/iu;
const GRAVITY = /(?<![\d.,])(?:1[.,][01]\d{2}|0[.,]99\d)(?!\d)/u;

const TIME =
  /\d+(?:[.,]\d+)?(?:\s*(?:-|–|to|or)\s*\d+(?:[.,]\d+)?)*[\s-]*(?:min|mins|minutes?|hours?|hrs?|days?|weeks?)(?!\p{L})/giu;

const UNIT =
  /[\d½¼¾](?:['’]?s|ish)?[\s–-]*(?:°|º|℃|℉|(?:(?:US|UK|imperial)\s+)?(?:degrees?|deg|celsius|fahrenheit|plato|c|f|l|ml|cl|hl|lit(?:re|er)s?|gal|gallons?|kg|kilos?|kilograms?|g|grams?|lbs?|pounds?|oz|ounces?)(?!\p{L}))/iu;

const TERM = /^(?:og|fg|abv|ibus?|ebc|srm|lovibond|gravity|bitterness|colou?r|alcohol)$/i;
const MAX_WORDS_BETWEEN = 3;

function numberNearTerm(sentence: string): boolean {
  const words = sentence.replace(/(\d)[.,](?=\d)/g, "$1").match(/\d+(?:(?:s|ish)(?!\p{L}))?|\p{L}+/gu) ?? [];
  return words.some(
    (word, index) =>
      /^\d/.test(word) &&
      words.slice(Math.max(0, index - MAX_WORDS_BETWEEN - 1), index + MAX_WORDS_BETWEEN + 2).some((near) => TERM.test(near)),
  );
}

function hasFigure(sentence: string): boolean {
  const digits = sentence.replace(NAME, "name").replace(DECADE_WORD, "0s").replace(NUMBER_WORD, "0");
  if (PERCENT.test(digits) || GRAVITY.test(digits)) return true;
  const untimed = digits.replace(TIME, "time");
  return UNIT.test(untimed) || numberNearTerm(untimed);
}

export function removeFigures(rationale: string): string {
  const sentences = rationale.split(SENTENCE_BOUNDARY);
  const kept = sentences.filter((sentence) => !hasFigure(sentence));
  if (kept.length === sentences.length) return rationale;
  return kept
    .map((sentence) => sentence.trim())
    .filter(Boolean)
    .join(" ");
}

export type TextLimit = { sentences?: number; characters?: number };

export const DESCRIPTION_LIMIT = { sentences: 3 };
export const RATIONALE_LIMIT = { characters: 400 };

export function shorten(text: string, { sentences = Infinity, characters = Infinity }: TextLimit): string {
  const all = text
    .split(SENTENCE_BOUNDARY)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  if (all.length <= sentences && text.length <= characters) return text;
  let kept = "";
  for (const sentence of all.slice(0, sentences)) {
    const next = kept === "" ? sentence : `${kept} ${sentence}`;
    if (next.length > characters) break;
    kept = next;
  }
  if (kept !== "" || all.length === 0) return kept;
  const cut = all[0].slice(0, characters);
  const wordEnd = cut.search(/\s\S*$/);
  return `${cut.slice(0, wordEnd === -1 ? characters - 1 : wordEnd).replace(/[\s,;:–-]+$/, "")}…`;
}
