/**
 * Decides what a reply to the clarifying question is worth.
 *
 * The recovery path used to accept any non-empty string as a task, which turned
 * "nope, you pick" into a work order. A reply is only a task when it names
 * something concrete; an explicit stop is a stop; everything else is a
 * non-answer and the translator asks again instead of inventing work.
 */
export type AnswerVerdict = "task" | "cancel" | "non_answer";

const DEFERRAL_WORDS = new Set(
  `idk dunno dunno pick choose figure guess decide improvise whatever easiest hardest
   idea ideas clue opinion preference call choice sure maybe perhaps probably eh meh hmm nope nah
   know knows think thinks thought say says tell want wants prefer suppose reckon imagine mean meant
   care mind bother whatever's somethings
   lol lmao man bro dude chat mate buddy idea clue acknowledge drift
   anything something nothing everything someone somebody anyone anybody`
    .split(/\s+/)
    .filter(Boolean),
);

const STOPWORDS = new Set(
  `a an the this that these those it its is are was were be been am of to in on at for with
   and or but not no so if then than as by from into over under about like just very really
   pretty i you we they he she me my our your their them us my do does did done have has had
   will would can should could may might all any both each every more most much many few
   out up down off back around through again else one ones new same other another
   now here there what why how when
   where who which yes yeah ok okay please still even only always never soon first last
   make fix add change update improve polish keep leave give take put get let go doing
   build create implement write start do set
   good great nice better best worse bad terrible awful horrible broken broke garbage trash
   sucks ugly weird janky buggy messy sloppy cool fine awesome proper decent right wrong neat
   work works working easier easy hard harder simplest simple basic fast quick slow`
    .split(/\s+/)
    .filter(Boolean),
);

const CANCEL_PATTERNS = [
  /^(?:no|nope|nah)\.?$/i,
  /^(?:nothing|no|nope)(?: right)? now\b/i,
  /\bnothing (?:right )?now\b/i,
  /\bjust (?:acknowledge|stop|say ok|wait)\b/i,
  /\backnowledge(?: it)? (?:and|,)? ?stop\b/i,
  /\bdo nothing\b/i,
  /\b(?:don'?t|do not) (?:change|do|touch|start) anything\b/i,
  /\b(?:no|zero) (?:changes?|work)\b/i,
  /\bnever ?mind\b/i,
  /\bscratch (?:that|it)\b/i,
  /\bforget (?:it|that)\b/i,
  /\bstop here\b/i,
  /\bstand down\b/i,
  /\bhold (?:on|off)\b/i,
  /\bcancel (?:it|that|this)\b/i,
  /\bwait (?:for now|for me)\b/i,
];

/** "add a new one", "fix the existing one": an action choice, not a description. */
const ACTION_SELECTION =
  /^(?:add|create|build|make|fix|repair|change|restyle|redesign|remove|delete|replace|revert)\b/i;

function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? []).map((token) =>
    token.replace(/['\u2019]s$/, "").replace(/[',-]+$/, ""),
  );
}

function isContentToken(token: string): boolean {
  return token.length > 2 && !STOPWORDS.has(token) && !DEFERRAL_WORDS.has(token);
}

/** Strips the "label: detail" tail a generated option carries, when the answer picked one. */
export function answerAsInstruction(answer: string): string {
  const text = answer.trim();
  if (!ACTION_SELECTION.test(text)) return text;
  const colon = text.indexOf(":");
  if (colon > 0 && colon <= 80) return text.slice(0, colon).trim();
  return text;
}

function normalizeWord(token: string): string {
  return token.replace(/['\u2019]s$/, "").replace(/[',-]+$/, "");
}

export function classifyAnswer(reply: string): AnswerVerdict {
  const text = answerAsInstruction(reply).trim();
  if (!text) return "non_answer";

  const words = tokens(text);
  const contentWords = words.filter(isContentToken);
  // A cancel is a meta-statement ("nothing right now", "just stop"), so it must
  // carry no task of its own: "the buttons do nothing when clicked" names a
  // defect and is not a cancel.
  if (
    words.length <= 14 &&
    contentWords.length <= 1 &&
    CANCEL_PATTERNS.some((pattern) => pattern.test(text))
  ) {
    return "cancel";
  }

  if (
    words.length <= 8 &&
    ACTION_SELECTION.test(text) &&
    (/\b(?:one|it|them|those)\b/i.test(text) || words.some(isContentToken))
  ) {
    return "task";
  }

  return words.filter(isContentToken).length > 0 ? "task" : "non_answer";
}
