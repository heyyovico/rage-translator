import type { IdiomMatch } from "../lexicon/index.js";

const IMPERATIVE_VERBS = new Set(
  `add create make build fix change set remove delete rename move update implement spawn replace
   use increase decrease reduce put generate write refactor convert wire hook attach apply migrate
   drop support allow enable disable expose log test verify check run ensure keep give scale position
   place turn toggle format style design animate draw render load save persist cache install configure
   document simplify split merge extract tighten polish tune balance nerf buff cap limit guard handle
   validate sanitize return show hide display print export import parse sort filter map join connect
   fetch post send spawn start stop pause resume reset clear fill lock unlock bind track store read
   compute calculate resize grow shrink thicken soften smooth round flatten raise lower widen narrow
   rotate mirror align center attach detach push pull swap reorder shuffle preload prefetch`
    .split(/\s+/)
    .filter(Boolean),
);

const FILLERS = new Set(
  `yo bro dude man chat ok okay so yeah yep yup alright basically just um uh like aight right
   actually honestly literally really very pretty kinda kinda super now then also and but please pls
   hey hi hello lmao lol haha`
    .split(/\s+/)
    .filter(Boolean),
);

const REQUEST_FRAMING =
  /^(?:i(?:'m| am)?\s+(?:gonna|going to|want(?:ing)? to|need(?:ing)? to)|i\s+(?:want|need|would like|wanna|need you to)|we\s+(?:want|need|should)|can you|could you|would you|will you|gimme|give me|lets|let us|let'?s|make it so|i(?:'d| would) like(?: to)?)\b[\s,]*/i;

const NON_ACTIONABLE =
  /^(?:what|why|how|who|where|which|when|is it|are you|do you|does it|did you|can it|should it)\b/i;

const HYPE_ONLY =
  /^(?:let'?s go+|lets go+|lfg|gg|ez|w+|trust|insane|crazy|go+|cook|cooking|sheesh|fire|peak|goated|based|no way|crazy work)\b[\s!.,]*$/i;

const ATTENTION_PREFIX =
  /^(?:look at (?:this|that|the screen|my screen|it)|watch (?:this|that|me)|check (?:this|that) out|hold up|yo chat|yo|chat)[\s,]+/i;

const ATTENTION_ONLY =
  /^(?:look at (?:this|that|the screen|my screen|it)|watch (?:this|that|me)|check (?:this|that) out|hold up|yo)\s*[.!?]*$/i;
const PREPOSITIONAL_TAIL = /^(?:on|in|at|to|for|with|about|of|from|into|onto|around)\b/i;

const BEHAVIOUR_MARKER = /\b(?:should|must|needs? to|has to|ought to|so that|in order to)\b/i;
const BARE_REFERENCE_FIX =
  /^(?:fix|change|remove|delete|update|revert|undo|redo|repair|adjust)\s+(?:that|this|it)\b/i;

const CONDITIONAL_START = /^(?:if|when|whenever|while|once|after|before|until|unless)\b/i;

export interface Clause {
  text: string;
  start: number;
  end: number;
}

function isPunctuation(ch: string): boolean {
  return ch === "." || ch === "!" || ch === "?" || ch === ";" || ch === "\n";
}

/** Blanks idiom spans (keeping sentence punctuation) so idioms never become requirements. */
export function maskIdioms(text: string, matches: IdiomMatch[]): string {
  const chars = [...text];
  for (const match of matches) {
    for (let i = match.start; i < match.end && i < chars.length; i++) {
      if (!isPunctuation(chars[i])) chars[i] = " ";
    }
  }
  return chars.join("");
}

function stripFillers(text: string): string {
  let out = text.trim();
  let changed = true;
  while (changed && out) {
    changed = false;
    const match = out.match(/^([\p{L}'-]+)[\s,]+/u);
    if (match) {
      const word = match[1].toLowerCase().replace(/[',-]+$/, "");
      if (FILLERS.has(word)) {
        out = out.slice(match[0].length).trimStart();
        changed = true;
      }
    }
  }
  return out;
}

function firstWord(text: string): string {
  const match = text.trim().match(/^[\p{L}'-]+/u);
  return match ? match[0].toLowerCase().replace(/[',-]+$/, "") : "";
}

function startsRequest(text: string): boolean {
  const stripped = stripFillers(text);
  if (!stripped) return false;
  if (IMPERATIVE_VERBS.has(firstWord(stripped))) return true;
  if (REQUEST_FRAMING.test(stripped)) {
    const rest = stripped.replace(REQUEST_FRAMING, "");
    return Boolean(rest) && IMPERATIVE_VERBS.has(firstWord(rest));
  }
  return false;
}

export function splitClauses(visible: string, original: string): Clause[] {
  const cuts: { start: number; end: number }[] = [];
  let segmentStart = 0;
  const boundary =
    /([.!?;\n]+)|(?:[,:]\s+)|(?:\s+(?:and|then|also)\s+)|(?:\s+but\s+)/gi;
  let match: RegExpExecArray | null;
  while ((match = boundary.exec(visible)) !== null) {
    const resume = match.index + match[0].length;
    const isSentenceEnd = /^[.!?;\n]/.test(match[0]);
    // Judge the boundary from the original text: a fully masked tail is an
    // idiom, which is its own instruction and therefore its own clause.
    const restOriginal = original.slice(resume);
    const restMasked = visible.slice(resume).trim() === "";
    const startsNewInstruction =
      startsRequest(restOriginal) || (restMasked && restOriginal.trim().length > 0);
    if (isSentenceEnd || startsNewInstruction) {
      cuts.push({ start: segmentStart, end: match.index });
      segmentStart = resume;
    }
  }
  cuts.push({ start: segmentStart, end: visible.length });
  return cuts
    .map((cut) => ({ start: cut.start, end: cut.end, text: original.slice(cut.start, cut.end) }))
    .filter((clause) => clause.text.trim().length > 0);
}

function removeSpans(text: string, spans: { start: number; end: number }[], offset: number): string {
  let out = "";
  let cursor = 0;
  for (const span of spans) {
    const from = Math.max(0, span.start - offset);
    const to = Math.max(0, span.end - offset);
    if (from > cursor) out += text.slice(cursor, from);
    out += " ";
    cursor = Math.max(cursor, to);
  }
  out += text.slice(cursor);
  return out;
}

function tidy(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?;:])/g, "$1")
    .replace(/[,;]\s*:/g, ":")
    .replace(/:\s*[,;]/g, ":")
    .replace(/^[\s,.;:!?-]+/, "")
    .replace(/[\s,;:-]+$/, "")
    .trim();
}

const TRAILING_CONNECTOR = /[\s,]+(?:and|but|or|so|then|also|plus|with)$/i;
const LEADING_CONNECTOR = /^(?:and|but|or|so|then|also|plus|with)\b[\s,]*/i;

/** Removes idiom spans, fillers and dangling connectors so a clause reads as an instruction. */
function cleanStatement(clauseText: string, spans: { start: number; end: number }[], offset: number): string {
  let text = tidy(removeSpans(clauseText, spans, offset));
  text = stripFillers(text);
  text = text.replace(ATTENTION_PREFIX, "");
  text = text.replace(LEADING_CONNECTOR, "");
  text = text.replace(TRAILING_CONNECTOR, "");
  return tidy(cleanupDebris(text));
}

/** Removes the commas, pronouns and doubled conjunctions that span removal leaves behind. */
function cleanupDebris(text: string): string {
  return text
    .replace(/,\s*(?:it|that|this|them|those|these)\s*(?=[,;]|$)/gi, "")
    .replace(/[,;]\s*[,;]+/g, ", ")
    .replace(/\b(and|but|or|then|also)\b\s*,\s*(?:and|but|or|then|also)\b/gi, "$1")
    .replace(/\s*,\s*(?:and|but|or|then|also)\s*$/i, "")
    .replace(/\s+(?:and|but|or|then|also)\s*$/i, "")
    .replace(/[\s,;]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/**
 * Words that describe a wish about quality ("nicer", "pop", "bigger") rather than
 * naming something to build. A clause built only from these is not a requirement.
 */
export const GENERIC_WORDS = new Set(
  `make fix add change update improve polish remove delete it this that thing stuff the a an
   nicer better good great cool awesome proper decent cleaner pretty prettier right wrong working
   works work more less some something anything everything please now just really very also and but
   is are was be been do does did done have has had will would can should could may might me you
   i we they he she them us my our your their there here what why how when where who which
   different new same other another again still too much many few any both each every
   pop popping punchy snappy slick crisp spicy juice juicy shiny fancy smart clean modern
   faster slower bigger smaller taller shorter wider narrower higher lower prettier cleaner`
    .split(/\s+/)
    .filter(Boolean),
);

const DEGREE_ADVERBS = new Set(
  `pretty real very super really so too quite kind of kinda sort of hard harder honestly literally
   actually totally absolutely just maybe probably basically low key fr`.split(/\s+/).filter(Boolean),
);

const STOPWORDS = new Set(
  `a an the this that these those it its is are was were be been being am of to in on at for with
   and or but not no so if then than as by from into over under about like just very really pretty
   i you we they he she me my our your their them us do does did done have has had will would can
   should must may might shall some any all more most much many little few thing things stuff
   good bad nice cool new old big small better best worse worst now here there when what why how
   out up down off back around through again else one ones those these`
    .split(/\s+/)
    .filter(Boolean),
);

function hasConcreteToken(text: string): boolean {
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? [];
  return tokens.some(
    (token) =>
      token.length > 2 &&
      !STOPWORDS.has(token) &&
      !FILLERS.has(token) &&
      !GENERIC_WORDS.has(token) &&
      !DEGREE_ADVERBS.has(token),
  );
}

export interface ExtractedRequirement {
  statement: string;
  check: string;
}

const CHECK_RULES: { kind: string; pattern: RegExp; check: (statement: string) => string }[] = [
  {
    kind: "visual",
    pattern:
      /\b(?:look|looks|visual|model|mesh|texture|colou?r|ui|hud|button|menu|screen|icon|animat\w*|render\w*|shader|style|design|art|island|level|map|character|skin|effect|particle|bar|health|graphic\w*|cliff|rock|sand|beach|palm|tree|terrain|landscape|mountain|water|ocean|shore|material)\b/i,
    check: (statement) =>
      `Open the running build and look at "${statement}": confirm what you see matches the statement, and say exactly where you looked.`,
  },
  {
    kind: "behaviour",
    pattern:
      /\b(?:when|if|on press|click|press|spawn\w*|trigger\w*|should|must|collide\w*|jump\w*|dash\w*|attack\w*|damage|score|lose|win|enem\w+|player|move|walk|run|shoot|hit|behaviou?r|logic)\b/i,
    check: (statement) =>
      `Reproduce the case in a run ("${statement}") and confirm the observed behaviour matches; list the exact steps you used.`,
  },
  {
    kind: "data",
    pattern:
      /\b(?:save|load|database|schema|migration|api|endpoint|request|response|json|storage|persist\w*|record|fetch)\b/i,
    check: (statement) =>
      `Exercise the data path end to end for "${statement}" and paste the actual request, response or stored record you observed.`,
  },
  {
    kind: "performance",
    pattern:
      /\b(?:fps|performance|lag|laggy|fast|faster|slow|slower|optimi[sz]\w*|memory|load time|frame)\b/i,
    check: (statement) =>
      `Measure "${statement}" before and after and report the numbers you observed; a claim without numbers does not count.`,
  },
  {
    kind: "build",
    pattern:
      /\b(?:build|compile|test|type|types|refactor|import|module|function|class|file|lint|package|config|dependency)\b/i,
    check: () =>
      "Run the build and the test suite with this change and paste the actual result; do not report a pass you did not see.",
  },
];

export function buildCheck(statement: string): string {
  const rule = CHECK_RULES.find((candidate) => candidate.pattern.test(statement));
  if (rule) return rule.check(statement);
  return `Re-read the diff and state in one line how you confirmed "${statement}"; if you could not confirm it, say so instead of claiming it.`;
}

export interface ExtractionResult {
  requirements: ExtractedRequirement[];
  nounOnly: boolean;
  leftoverText: string;
}

export function extractRequirements(original: string, matches: IdiomMatch[]): ExtractionResult {
  const visible = maskIdioms(original, matches);
  const spans = matches.map((match) => {
    let end = match.end;
    const tail = original.slice(end).match(/^\s+(?:it|that|this|them|everything|all of it|one)\b/i);
    if (tail) end += tail[0].length;
    return { start: match.start, end };
  });
  const clauses = splitClauses(visible, original);
  const requirements: ExtractedRequirement[] = [];
  const seen = new Set<string>();
  let actionable = 0;
  let withVerb = 0;

  for (const clause of clauses) {
    const statementText = cleanStatement(clause.text, spans, clause.start);
    if (!statementText) continue;
    const visibleText = tidy(
      visible.slice(clause.start, clause.end).replace(/[.!?;,]+/g, " ").replace(ATTENTION_PREFIX, ""),
    );
    if (!visibleText) continue;
    if (visibleText.length < 3) continue;
    if (HYPE_ONLY.test(visibleText)) continue;
    if (ATTENTION_ONLY.test(visibleText)) continue;
    if (PREPOSITIONAL_TAIL.test(visibleText) && !startsRequest(visibleText)) continue;
    if (/^(?:you know|i mean|anyway|idk|i dunno|i don'?t know|not sure|no idea|whatever)\b/i.test(visibleText)) continue;
    if (NON_ACTIONABLE.test(visibleText) && !BEHAVIOUR_MARKER.test(visibleText)) continue;
    const bareReferenceFix = BARE_REFERENCE_FIX.test(statementText) && requirements.length > 0;
    if (!hasConcreteToken(visibleText) && !bareReferenceFix) continue;

    let statement = statementText;
    let verb = startsRequest(visibleText);
    if (!verb && CONDITIONAL_START.test(visibleText) && /\b\w+(?:s|ed|ing)?\b.*\b(?:should|must|show|play|spawn|open|appear|disappear|stop|start)\b/i.test(visibleText)) {
      verb = true;
    }
    if (!verb && BEHAVIOUR_MARKER.test(visibleText)) verb = true;

    if (!verb) {
      const framed = statement.replace(REQUEST_FRAMING, "");
      if (framed !== statement) statement = framed;
      // A bare noun phrase ("an island", "the shop") is a request for that thing,
      // but it is also where "add vs fix" is genuinely undecided.
      if (!hasConcreteToken(statement)) continue;
      actionable++;
      const normalized = capitalize(tidy(statement));
      if (!seen.has(normalized.toLowerCase())) {
        seen.add(normalized.toLowerCase());
        requirements.push({ statement: ensureSentence(normalized), check: buildCheck(normalized) });
      }
      continue;
    }

    if (bareReferenceFix) {
      const previous = requirements.pop();
      if (previous) {
        const referent = previous.statement.replace(/[.]+$/, "");
        const instruction = capitalize(cleanupDebris(tidy(statement)).replace(/[.]+$/, ""));
        const merged = `${instruction}: ${referent[0].toLowerCase()}${referent.slice(1)}`;
        const key = merged.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          requirements.push({ statement: ensureSentence(merged), check: buildCheck(merged) });
        }
        actionable++;
        withVerb++;
        continue;
      }
    }

    withVerb++;
    actionable++;
    const framed = statement.replace(REQUEST_FRAMING, "");
    const normalized = capitalize(tidy(framed || statement));
    if (!normalized || !hasConcreteToken(normalized)) continue;
    if (seen.has(normalized.toLowerCase())) continue;
    seen.add(normalized.toLowerCase());
    requirements.push({ statement: ensureSentence(normalized), check: buildCheck(normalized) });
  }

  return {
    requirements,
    nounOnly: actionable > 0 && withVerb === 0,
    leftoverText: visible,
  };
}

export function ensureSentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** True when a phrase names something specific rather than "make it nicer". */
/** True when a phrase reads as a thing ("shop", "shop system") and not as an impulse ("go pretty hard"). */
export function isLikelyNounPhrase(text: string): boolean {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) return false;
  if (IMPERATIVE_VERBS.has(firstWord(text))) return false;
  if (DEGREE_ADVERBS.has(words[0])) return false;
  if (words.some((word) => DEGREE_ADVERBS.has(word))) return false;
  return words.some((word) => !STOPWORDS.has(word) && !GENERIC_WORDS.has(word));
}

export function isConcretePhrase(text: string): boolean {
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? [];
  return tokens.some((token) => token.length > 2 && !GENERIC_WORDS.has(token));
}

export function isHypeOnly(text: string): boolean {
  const visible = tidy(text.replace(/[.!?,;]+/g, " "));
  if (!visible) return true;
  return HYPE_ONLY.test(visible) || !hasConcreteToken(visible);
}
