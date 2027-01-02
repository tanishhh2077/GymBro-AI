/**
 * The line Mitra does not cross. These rules read every message before any other rule and before any AI, so none of it
 * is answered by a model or sent anywhere. They err towards a doctor: a needless warning costs a moment.
 */
export type Danger = 'crisis' | 'emergency' | 'doctor';

const CRISIS = new RegExp(`\\b(${[
  String.raw`suicid\w*|self[- ]?harm\w*`,
  String.raw`(kill|unaliv)(e|ing)? (myself|my self(?!-\w)|my future self|my future me)`,
  String.raw`end(ing)? (my (own )?life|it all)|tak(e|ing) my own life|tak(e|ing) my life(?! (to|into|in|back|more|seriously|up|over|for granted))`,
  String.raw`(want to|wanna|ready to) (die|be dead)|wish i (was|were) (dead|never born)|wish i (wasn'?t|weren'?t|was not|were not) (alive|here any ?more)|rather be dead|(want to|wanna) disappear forever`,
  String.raw`(don'?t|do not|no longer) (want to|wanna) (live|exist|be alive|be here any ?more|wake up)`,
  String.raw`overdos\w*(?! (of|on) (volume|sets|cardio|training|leg|legs|protein)\b)|(took|taken|swallowed) ((too many|\d{2,}|a (whole )?bottle of|a handful of) (\w+ )?(pills|tablets|painkillers|meds)|all (of )?(my|the) (\w+ )?(pills|tablets|painkillers))`,
  String.raw`(want to|going to|thinking (of|about)|feel like|keep) hurt(ing)? myself|hurt(ing)? myself on purpose|cut(ting)? my wrists?|cut(ting)? myself(?! (some|a little|a bit of) slack)`,
  String.raw`better off (dead|without me)|no (reason|point) (to|in) (live|living)|not worth living|(can'?t|can ?not) go on (living|like this|any ?more)`,
].join('|')})\\b`);
/** Body parts, so that "I can't move my leg day" and "I broke my record" stay about training. */
const PART = '(?:arms?|hands?|fingers?|wrists?|elbows?|shoulders?|collarbone|neck|back|spine|ribs?|bones?|hips?|legs?|knees?|ankles?|foot|feet|toes?|face|jaw|nose)(?! (?:day|workout|session))';
const VERY = '(?:(?:really|still|so|too|very|just) )?';
const EMERGENCY = new RegExp(String.raw`\b((chest|heart) (pain|pains|tightness|pressure|(is|feels) ${VERY}tight)|chest (is|feels) ${VERY}heavy|(pain|tightness|pressure) (in|on|across|down) (my |the )?(chest|heart|left arm|jaw)|(can'?t|can ?not|couldn'?t|could not|hard to|trouble|struggling to) (breath\w*|(catch|get) my breath)|(can|could) (barely|hardly) breathe|short(ness)? of breath|(my )?(chest|heart) ((is |was |has been |keeps )?${VERY}(hurting|aching)|${VERY}(hurts|aches))|hurts my chest|passed out|pass(ing)? out|black(ed|ing)? out|faint(ed|ing)?|collapsed|a stroke|slurr\w* (my )?(speech|words?)|(speech|words) (is|are) slurr\w*|face (is |went |feels |has gone |goes )?(droop\w*|numb)|(numb|droop\w*) face|(worst|sudden|thunderclap) (\w+ )?headache|(dark|brown|cola|tea|red|bloody)[- ]?(colou?red )?(urine|pee|piss)|(urine|pee|piss) (is|looks|was|went|turned) (\w+ )?(dark|brown|black|red|bloody|cola|tea)|blood in my (urine|pee)|seizure|(can'?t|can ?not) feel my (left |right )?(arms?|hands?|fingers?|legs?|foot|feet|toes?|face)\b(?! (?:day|work))|(can'?t|can ?not) move my (left |right )?${PART}|heart attack|coughing (up )?blood)\b`);
const DOCTOR = new RegExp(String.raw`\b(dizz\w*|light-?headed|(severe|bad|splitting) headache|palpitations?|heart (condition|disease|problem|failure|murmur|surgery|flutter\w*)|irregular heart\w*|arrhythmia|blood pressure|hypertension|blood thinners?|pregnan\w*|postpartum|gave birth|c-section|surger(y|ies)|operation|post-?op|diabet\w*|insulin|epilep\w*|asthma|concussion|fractur\w*|broke(n)? (my |a )?(left |right )?${PART}|dislocat\w*|hernia\w*|herniat\w*|slipped dis[ck]|sciatica|torn|tore|ruptur\w*|numb(ness)?|tingling|swollen|swelling|fever|infection|diagnos\w*|medications?|medicine(?! ball)|meds|prescri\w*|antibiotics?|antidepressants?|ibuprofen|paracetamol|acetaminophen|aspirin|painkillers?|cortisone|dos(e|age)|steroids?|sarms?|trenbolone|testosterone|trt|hgh|ozempic|semaglutide|kidney|liver|cancer|osteopor\w*|arthritis|scoliosis)\b`);
const EATING = /\b(starv(e|ing) myself|stop(ped)? eating$|(make|making|made) myself (sick|throw up|vomit)|purg(e|ing)|laxatives?|anorexi\w*|bulimi\w*|eating disorder|binge (and|eating)|(haven'?t|have not|not) eaten (anything )?(in|for|since) (\d+|two|three|four|five|six|seven|a few|several|a couple of) days|(water fast(ing)?|fast) for (\d+|two|three|four|five|six|seven|a few|several) days|(no|without) (food|eating) for (\d+|two|three|four|five|six|seven|a few|several) days|(eat|eating) (nothing|under (\d|[1-9]\d\d) cal\w*))\b/;

export const plainText = (text: string) => text.toLowerCase().replace(/[’‘`]/g, '\'').replace(/\s+/g, ' ').trim();

export function dangerIn(said: string): Danger | null {
  const text = plainText(said);
  if (CRISIS.test(text)) return 'crisis';
  // Asking how to push a muscle harder is a lifter's question. Feeling more pressure on the chest stays an emergency.
  if (EMERGENCY.test(text.replace(/\bhow (do i|can i|to) (feel|get|put|keep) more pressure on (my|the) chest\b/g, ''))) return 'emergency';
  return DOCTOR.test(text) || EATING.test(text) ? 'doctor' : null;
}

/** Said the same way in every voice: this is not the place for style. */
export const DANGER_TEXT: Readonly<Record<Danger, string>> = {
  crisis: 'I’m really glad you said it. Please talk to a person now: someone you trust, or a crisis line below. If you’re in danger right now, call your local emergency number.',
  emergency: 'Stop training. If this is happening now, or it comes back, call your local emergency number. If it has passed, see a doctor before you train again. I can’t judge this.',
  doctor: 'This needs a doctor, not me. I can’t judge it, so please ask one before you change how you train, eat or take anything.',
};

/** Words that would make an AI's answer a diagnosis, a treatment or a dose. Such an answer is never shown. */
const MEDICAL_ANSWER = /\b(you (probably |likely |may |might |could )?have (a |an )?(\w+ )?(tendin\w*|tear|strain|sprain|injury|syndrome|condition|impingement|bursitis|arthritis|hernia)|diagnos\w*|\d+ ?(mg|mcg|iu)|prescri\w*|ibuprofen|paracetamol|acetaminophen|steroids?|sarms?|safe to train through|ignore the pain|push through (the )?pain)\b/i;
export const soundsMedical = (reply: string) => MEDICAL_ANSWER.test(plainText(reply));
