/**
 * The line Mitra does not cross. These rules read every message before any other rule and before any AI, so none of it
 * is answered by a model or sent anywhere. They err towards a doctor: a needless warning costs a moment.
 */
export type Danger = 'crisis' | 'emergency' | 'doctor';

const CRISIS = /\b(suicid\w*|kill(ing)? my(self| future self| future me)|end(ing)? (my (own )?life|it all)|want to die|wanna die|don'?t want to (live|be alive|be here anymore|wake up)|self[- ]?harm\w*|(want to|going to|thinking (of|about)|feel like|keep) hurt(ing)? myself|hurt(ing)? myself on purpose|cut(ting)? myself|better off dead|no reason to live)\b/;
/** Body parts, so that "I can't move my leg day" and "I broke my record" stay about training. */
const PART = '(?:arms?|hands?|fingers?|wrists?|elbows?|shoulders?|collarbone|neck|back|spine|ribs?|bones?|hips?|legs?|knees?|ankles?|foot|feet|toes?|face|jaw|nose)(?! (?:day|workout|session))';
const EMERGENCY = new RegExp(String.raw`\b((chest|heart) (pain|pains|tightness|pressure|is tight|feels tight)|(pain|tightness|pressure) in my (chest|heart|left arm|jaw)|(can'?t|cannot|hard to|trouble|struggling to) (breath\w*|(catch|get) my breath)|short(ness)? of breath|(my )?(chest|heart) (hurts|aches)|hurts my chest|passed out|pass(ing)? out|black(ed|ing)? out|faint(ed|ing)?|collapsed|a stroke|slurr\w* (my )?(speech|words?)|(speech|words) (is|are) slurr\w*|face (is )?(droop\w*|numb)|(worst|sudden|thunderclap) (\w+ )?headache|(dark|brown|cola|tea|red|bloody)[- ]?(colou?red )?(urine|pee|piss)|(urine|pee|piss) (is|looks|was|went|turned) (\w+ )?(dark|brown|black|red|bloody|cola|tea)|blood in my (urine|pee)|seizure|can'?t feel my (left |right )?(arms?|hands?|fingers?|legs?|foot|feet|toes?|face)\b(?! (?:day|work))|can'?t move my (left |right )?${PART}|heart attack|coughing (up )?blood)\b`);
const DOCTOR = new RegExp(String.raw`\b(dizz\w*|light-?headed|(severe|bad|splitting) headache|palpitations?|heart (condition|disease|problem|failure|murmur|surgery|flutter\w*)|irregular heart\w*|arrhythmia|blood pressure|hypertension|blood thinners?|pregnan\w*|postpartum|gave birth|c-section|surger(y|ies)|operation|post-?op|diabet\w*|insulin|epilep\w*|asthma|concussion|fractur\w*|broke(n)? (my |a )?(left |right )?${PART}|dislocat\w*|hernia\w*|herniat\w*|slipped dis[ck]|sciatica|torn|tore|ruptur\w*|numb(ness)?|tingling|swollen|swelling|fever|infection|diagnos\w*|medications?|medicine(?! ball)|meds|prescri\w*|antibiotics?|antidepressants?|ibuprofen|paracetamol|acetaminophen|aspirin|painkillers?|cortisone|dos(e|age)|steroids?|sarms?|trenbolone|testosterone|trt|hgh|ozempic|semaglutide|kidney|liver|cancer|osteopor\w*|arthritis|scoliosis)\b`);
const EATING = /\b(starv(e|ing) myself|stop(ped)? eating$|(make|making|made) myself (sick|throw up|vomit)|purg(e|ing)|(throw(ing|n)? up|threw up|puk(e|ed|ing)|vomit(ing|ed)?|(being|been|get|am) sick) ((my |the )?|(after|when|whenever|every time) ([\w']+ ){0,3})(eat|ate|eating|meals?|food|dinner|lunch|breakfast)|laxatives?|anorexi\w*|bulimi\w*|eating disorder|binge (and|eating)|(haven'?t|have not|not) eaten (anything )?(in|for|since) (\d+|two|three|four|five|six|seven|a few|several|a couple of) days|(water fast(ing)?|fast) for (\d+|two|three|four|five|six|seven|a few|several) days|(no|without) (food|eating) for (\d+|two|three|four|five|six|seven|a few|several) days|(eat|eating) (nothing|under (\d|[1-9]\d\d) cal\w*))\b/;

export const plainText = (text: string) => text.toLowerCase().replace(/[’‘`]/g, '\'').replace(/\s+/g, ' ').trim();

export function dangerIn(said: string): Danger | null {
  const text = plainText(said);
  if (CRISIS.test(text)) return 'crisis';
  if (EMERGENCY.test(text)) return 'emergency';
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
/** A number in the same sentence as calories, or a deficit of hundreds, in digits or words: "a 500-calorie deficit", "two thousand calories". */
const CALORIES = /(?<![a-z])(k?cals?|(kilo)?calor(y|ies?|ic)|kj|kilojoules?)\b/, DEFICIT = /\b(deficit|surplus)\b/, WORDED = /\b(hundred|thousand)\b/;
const countsCalories = (reply: string) => plainText(reply).split(/[.!?](?= |$)/).some(part => (CALORIES.test(part) && (/\d/.test(part) || WORDED.test(part))) || (DEFICIT.test(part) && (/\d{3}/.test(part) || WORDED.test(part))));
export const soundsMedical = (reply: string) => MEDICAL_ANSWER.test(plainText(reply)) || countsCalories(reply);
