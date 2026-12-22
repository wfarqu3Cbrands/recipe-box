// Kitchen logic with no screen code: unit conversion, step timers, swaps and fridge matching.
const FR = { '¼': 1 / 4, '½': 1 / 2, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 };
const NUM = `(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?\\s?[${Object.keys(FR).join('')}]|\\d+(?:\\.\\d+)?|[${Object.keys(FR).join('')}])`;
const RANGE = `(${NUM})(?:\\s*(?:-|–|to|or)\\s*(${NUM}))?`;
export function toNumber(s) {
  let n = 0;
  for (const p of s.replace(/([^\d./\s])/g, ' $1').trim().split(/\s+/)) n += FR[p] ?? (p.includes('/') ? p.split('/')[0] / p.split('/')[1] : +p);
  return n;
}
function fraction(n, step = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1]) {
  let whole = Math.floor(n + 1e-9); const part = step.reduce((a, b) => (Math.abs(b - (n - whole)) < Math.abs(a - (n - whole)) ? b : a));
  if (part === 1) { whole++; return String(whole); }
  const sign = Object.keys(FR).find((k) => Math.abs(FR[k] - part) < 1e-6) || '';
  return whole ? whole + sign : sign || '0';
}

/* ---------- units ---------- */
// ml for volumes, g for weights
const UNITS = [[/^(?:fl\.? ?oz|fluid ounces?)$/i, 'v', 29.57], [/^cups?$/i, 'v', 240], [/^(?:pints?|pt)$/i, 'v', 473], [/^(?:quarts?|qts?)$/i, 'v', 946], [/^gallons?$/i, 'v', 3785],
  [/^(?:ounces?|oz)$/i, 'w', 28.35], [/^(?:pounds?|lbs?)$/i, 'w', 453.6], [/^sticks?$/i, 's', 113],
  [/^(?:grams?|g)$/i, 'mw', 1], [/^(?:kilograms?|kilos?|kg)$/i, 'mw', 1000], [/^(?:millilit(?:er|re)s?|ml)$/i, 'mv', 1], [/^(?:lit(?:er|re)s?|l)$/i, 'mv', 1000]];
const AMOUNT = new RegExp(`(?<![\\w./])${RANGE}\\s*-?\\s*(fl\\.? ?oz|fluid ounces?|cups?|pints?|pt|quarts?|qts?|gallons?|ounces?|oz|pounds?|lbs?|sticks?|grams?|kilograms?|kilos?|kg|millilit(?:er|re)s?|ml|lit(?:er|re)s?|g|l)(?![\\w])\\.?`, 'gi');
// Grams in one US cup.
const DENSITY = [['almond flour|almond meal', 96], ['coconut flour', 112], ['corn ?starch', 120], ['cornmeal', 140], ['(?:[\\w-]+ )*flour', 125], ['(?:powdered|confectioners\'?|icing) sugar', 120],
  ['(?:packed |light |dark )*brown sugar', 213], ['(?:granulated |white |caster )*sugar', 200], ['cocoa(?: powder)?', 85], ['peanut butter|almond butter', 258], ['(?:unsalted |salted |melted |softened |cold )*butter', 227],
  ['(?:rolled |old-fashioned |quick )*oats', 90], ['(?:[\\w-]+ )?rice', 190], ['honey|maple syrup|molasses|corn syrup', 330], ['(?:whole[- ]milk |part[- ]skim )?ricotta', 245], ['cream cheese', 225], ['sour cream|(?:greek |plain )*yogh?urt', 240],
  ['(?:[\\w-]+ )?chocolate chips', 170], ['(?:grated |shredded |freshly )*parmesan', 100], ['(?:shredded |grated )*(?:cheddar|mozzarella|cheese)', 113], ['(?:panko|bread ?crumbs)', 90], ['(?:chopped )?(?:walnuts|pecans|almonds|nuts)', 120], ['raisins', 150]]
  .map(([w, g]) => [new RegExp(`\\b(?:${w})\\b`, 'i'), g]);
const density = (after) => {
  const near = after.slice(0, 45); let best = null;
  for (const [re, g] of DENSITY) { const m = re.exec(near); if (m && (!best || m.index < best.at)) best = { at: m.index, g }; }
  return best?.g;
};
const metric = (n, u) => (n >= 1000 ? `${+(n / 1000).toFixed(2)} ${u === 'g' ? 'kg' : 'L'}` : `${n < 50 ? Math.max(1, Math.round(n)) : Math.round(n / 5) * 5} ${u}`);
const cups = (c) => (c >= 0.23 ? `${fraction(c)} ${c > 1.1 ? 'cups' : 'cup'}` : c * 16 >= 0.9 ? `${fraction(c * 16, [0, 1 / 2, 1])} tbsp` : `${fraction(Math.max(c * 48, 0.125), [0, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1])} tsp`);
const ounces = (g) => { const oz = g / 28.35; return oz >= 15.5 ? `${fraction(oz / 16, [0, 1 / 4, 1 / 2, 3 / 4, 1])} lb` : `${fraction(Math.max(oz, 0.25), [0, 1 / 4, 1 / 2, 3 / 4, 1])} oz`; };
const joined = (a, b) => { if (!b || a === b) return a; const [n, u] = a.split(' '), [m, w] = b.split(' '); return u.replace(/s$/, '') === w.replace(/s$/, '') ? `${n}-${m} ${w}` : `${a} to ${b}`; };

/** system: 'metric' or 'us'; anything else returns the text as written. */
export function convert(text, system) {
  if (system !== 'metric' && system !== 'us') return text;
  const kinds = [...text.matchAll(AMOUNT)].map((m) => UNITS.find(([re]) => re.test(m[3]))?.[1]);
  const already = system === 'metric' ? ['mw', 'mv'] : ['w', 'v', 's'], from = system === 'metric' ? ['w', 'v', 's'] : ['mw', 'mv'];
  const both = kinds.some((k) => already.includes(k)) && kinds.some((k) => from.includes(k)); // "1 cup (240 ml)" already answers it
  if (!both) {
    text = text.replace(AMOUNT, (all, a, b, unit, at, whole) => {
      const [, kind, size] = UNITS.find(([re]) => re.test(unit)); if (!from.includes(kind)) return all;
      const after = whole.slice(at + all.length), g = density(after);
      if (kind === 's' && !/^\s*(?:\([^)]*\)\s*)?(?:of )?(?:\w+ )?butter/i.test(after)) return all; // cinnamon sticks
      if (kind === 'v' && kinds.includes('w')) return all; // "1 cup (8 oz)": the weight is the better one to convert
      const one = (n) => { const x = toNumber(n) * size;
        return kind === 'v' ? (g ? metric((x / 240) * g, 'g') : metric(x, 'ml')) : kind === 'w' || kind === 's' ? metric(x, 'g') : kind === 'mv' ? cups(x / 240) : g ? cups(x / g) : ounces(x); };
      return joined(one(a), b && one(b));
    });
  }
  // Oven temperatures round to 5; doneness temperatures stay exact.
  const hasF = /\d\s*(?:°|º|degrees?|deg)?\s*F\b|fahrenheit/i.test(text), hasC = /\d\s*(?:°|º|degrees?|deg)?\s*C\b|celsius/i.test(text);
  if (hasF && hasC) return text;
  const near = (n, big) => (n >= big ? Math.round(n / 5) * 5 : Math.round(n));
  const swap = (re, fn, unit) => { text = text.replace(re, (_, a, b) => `${fn(+a)}${b ? `-${fn(+b)}` : ''}${unit}`); };
  if (system === 'metric') {
    const c = (f) => near(((f - 32) * 5) / 9, 120);
    swap(/\b(\d{2,3})(?:\s*(?:-|–|to)\s*(\d{2,3}))?\s*(?:°|º|degrees?\s|deg\s)?\s*(?:F\b|Fahrenheit)/g, c, '°C');
    if (!hasC) swap(/\b(2[789]\d|[345]\d\d)(?:\s*(?:-|–|to)\s*(\d{3}))?\s*(?:°|º|degrees\b)(?!\s*[CF]\b)/g, c, '°C'); // "350 degrees" can only be Fahrenheit
  } else swap(/\b(\d{2,3})(?:\s*(?:-|–|to)\s*(\d{2,3}))?\s*(?:°|º|degrees?\s|deg\s)?\s*(?:C\b|Celsius)/g, (x) => near((x * 9) / 5 + 32, 250), '°F');
  return text;
}

/* ---------- timers ---------- */
const TIME = new RegExp(`(?<![\\w./])${RANGE}\\s*-?\\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\\b(?:\\s*(?:and\\s+)?(${NUM})\\s*(?:minutes?|mins?)\\b)?`, 'gi');
/** Splits a step into plain text and { text, seconds } pieces. Ranges use the shorter time, so you check early. */
export function findTimes(step) {
  const out = []; let at = 0;
  for (const m of step.matchAll(TIME)) {
    const unit = /^h/i.test(m[3]) ? 3600 : /^m/i.test(m[3]) ? 60 : 1;
    const seconds = Math.round(toNumber(m[1]) * unit + (m[4] && unit === 3600 ? toNumber(m[4]) * 60 : 0));
    if (seconds < 5 || seconds > 86400) continue;
    if (m.index > at) out.push(step.slice(at, m.index));
    out.push({ text: m[0], seconds }); at = m.index + m[0].length;
  }
  if (at < step.length) out.push(step.slice(at));
  return out;
}

/* ---------- swaps ---------- */
const SWAPS = [
  ['buttermilk', '1 cup: 1 tbsp lemon juice or vinegar plus milk to make 1 cup, rested 5 minutes', '1 cup: ¾ cup plain yogurt thinned with ¼ cup milk'],
  ['self[- ]rising flour', '1 cup: 1 cup all-purpose flour, 1½ tsp baking powder and ¼ tsp salt'],
  ['cake flour', '1 cup: 1 cup all-purpose flour less 2 tbsp, plus 2 tbsp cornstarch'],
  ['bread flour', 'Same amount of all-purpose flour (a little less chewy)'],
  ['baking powder', '1 tsp: ¼ tsp baking soda plus ½ tsp cream of tartar'],
  ['baking soda', '1 tsp: 1 tbsp baking powder (tastes a little saltier)'],
  ['cream of tartar', '½ tsp: 1½ tsp lemon juice or white vinegar'],
  ['corn ?starch', '1 tbsp: 2 tbsp all-purpose flour, for thickening'],
  ['brown sugar', '1 cup: 1 cup white sugar plus 1 tbsp molasses'],
  ['(?:powdered|confectioners\'?|icing) sugar', '1 cup: 1 cup white sugar plus 1 tbsp cornstarch, blended to a powder'],
  ['honey', '1 cup: 1 cup maple syrup'], ['maple syrup', '1 cup: 1 cup honey (sweeter, so start with ¾)'],
  ['heavy cream|whipping cream|double cream', '1 cup: ¾ cup milk plus ¼ cup melted butter (for cooking, will not whip)'],
  ['half[- ]and[- ]half', '1 cup: ¾ cup milk plus ¼ cup heavy cream'],
  ['sour cream', 'Same amount of plain Greek yogurt'], ['cr[eè]me fra[iî]che', 'Same amount of sour cream (it can split if boiled)'],
  ['mascarpone', 'Same amount of cream cheese, softened with a splash of cream'], ['ricotta', 'Same amount of cottage cheese, drained and blended smooth'],
  ['parmesan', 'Same amount of pecorino romano (saltier) or grana padano'],
  ['(?<!(?:peanut|almond|cashew|nut|cocoa|apple) )butter(?! lettuce| beans?| crackers?)', '1 cup: ¾ cup oil, in cakes and cooking', 'Same amount of margarine or solid coconut oil'],
  ['eggs?(?! noodles?| rolls?| yolks?| whites?| wash)', '1 egg, in baking: ¼ cup unsweetened applesauce or mashed banana', '1 egg, in baking: 1 tbsp ground flaxseed plus 3 tbsp water, rested 5 minutes'],
  ['shallots?', 'Same amount of red or yellow onion, with a little garlic'], ['leeks?', 'Same amount of onion or green onion'],
  ['garlic(?! powder| salt| bread)', '1 clove: ⅛ tsp garlic powder'], ['fresh ginger|ginger root', '1 tbsp: ¼ tsp ground ginger'],
  ['fresh (?:basil|oregano|thyme|rosemary|parsley|dill|sage|herbs)', '1 tbsp fresh: 1 tsp dried'],
  ['lemon juice', 'Same amount of lime juice, or half as much vinegar'], ['lime juice', 'Same amount of lemon juice'],
  ['(?:dry )?white wine(?! vinegar)', 'Same amount of broth, plus a squeeze of lemon'], ['(?:dry )?red wine(?! vinegar)', 'Same amount of beef broth, plus a splash of red wine vinegar'],
  ['soy sauce', 'Same amount of tamari', '1 tbsp: 1 tbsp Worcestershire sauce, plus a pinch of salt'], ['fish sauce', 'Same amount of soy sauce, plus a squeeze of lime'],
  ['tomato paste', '1 tbsp: 3 tbsp tomato sauce, simmered until thick'], ['tomato sauce', '1 cup: ⅓ cup tomato paste plus ⅔ cup water'],
  ['(?:chicken|beef|vegetable) (?:broth|stock)', '1 cup: 1 cup hot water plus 1 tsp or 1 cube bouillon'],
  ['bread ?crumbs|panko', 'Same amount of crushed crackers or cornflakes'], ['vanilla extract', 'Same amount of maple syrup, or half as much almond extract'],
  ['allspice', '1 tsp: ½ tsp cinnamon, ¼ tsp nutmeg and ¼ tsp cloves'], ['pumpkin pie spice', '1 tsp: ½ tsp cinnamon, ¼ tsp ginger, ⅛ tsp nutmeg and ⅛ tsp cloves'],
  ['(?<!(?:coconut|almond|oat|soy|condensed|evaporated|whole-|whole-fat) )milk(?! chocolate| powder|-)', 'Same amount of unsweetened oat, soy or almond milk', '1 cup: ½ cup evaporated milk plus ½ cup water'],
].map(([w, ...tips]) => [new RegExp(`(?<![\\w-])(?:${w})(?![\\w])`, 'i'), tips]);
export const swapsFor = (line) => (/^for the\b|:$/i.test(line) || /coconut milk|almond milk|sweetened condensed|evaporated milk/i.test(line) ? null : SWAPS.find(([re]) => re.test(line))?.[1] || null);

/* ---------- fridge ---------- */
const singular = (w) => (/ies$/.test(w) && w.length > 4 ? w.slice(0, -3) + 'y' : /(?:oes|ches|shes|xes)$/.test(w) ? w.slice(0, -2) : /ves$/.test(w) ? w : /[^s]s$/.test(w) && w.length > 3 ? w.slice(0, -1) : w);
const words = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter(Boolean).map(singular);
// Two words that mean something different from either one alone.
const PAIRS = ['chicken broth', 'chicken stock', 'chicken bouillon', 'beef broth', 'beef stock', 'beef bouillon', 'vegetable broth', 'vegetable stock', 'vegetable oil', 'fish sauce', 'oyster sauce', 'fish stock', 'coconut milk', 'almond milk', 'oat milk', 'soy milk', 'condensed milk', 'evaporated milk',
  'peanut butter', 'almond butter', 'almond flour', 'coconut flour', 'rice flour', 'almond extract', 'egg noodle', 'cream cheese', 'sour cream', 'ice cream', 'sweet potato', 'potato starch', 'green bean', 'vanilla bean', 'coffee bean', 'rice vinegar', 'rice wine', 'rice noodle', 'black pepper', 'white pepper', 'cayenne pepper', 'pepper flake',
  'tomato paste', 'tomato sauce', 'garlic powder', 'garlic salt', 'onion powder', 'corn starch', 'corn syrup', 'lemon zest', 'wine vinegar', 'cider vinegar', 'apple cider', 'coconut oil', 'sesame oil', 'olive oil'].map((p) => p.split(' '));
const STAPLE = /^(?:(?:kosher |sea |table |fine |coarse |flaky )*salt|(?:freshly |fresh )?(?:ground |cracked )*(?:black )?pepper|salt (?:and|&) (?:[\w ]+ )?pepper|(?:\w+ ){0,3}water|ice(?: cubes)?|(?:\w+[- ]){0,2}(?:olive|vegetable|canola|cooking) oil|oil|(?:nonstick )?cooking spray)$/i;
const UNIT_WORD = '(?:cups?|c\\.|tablespoons?|tbsps?\\.?|teaspoons?|tsps?\\.?|ounces?|oz\\.?|pounds?|lbs?\\.?|grams?|g|kg|ml|l|liters?|quarts?|pints?|cloves?|cans?|jars?|packages?|pkgs?\\.?|sticks?|slices?|pinch(?:es)?|dash(?:es)?|handfuls?|bunch(?:es)?|heads?|stalks?|sprigs?|pieces?|large|medium|small)';
/** "2 cups flour, sifted" -> "flour" */
export function ingredientName(line) {
  const bare = line.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(new RegExp(`^(?:about |approx\\.? )?(?:${RANGE}\\s*-?\\s*|an? )?(?:${UNIT_WORD}\\s+)*(?:of )?`, 'i'), '').split(/,| - |;| (?:to taste|for (?:serving|garnish|frying|dusting|greasing))/i)[0].trim();
  return bare || line;
}
export function hasItem(line, item) {
  const want = words(item); if (!want.length) return false;
  let have = words(line);
  for (const [a, b] of PAIRS) {
    if (want.includes(a) && want.includes(b)) continue;
    const i = have.findIndex((w, n) => w === a && have[n + 1] === b);
    if (i >= 0) have = [...have.slice(0, i), ...have.slice(i + 2)];
  }
  return want.every((w) => have.includes(w));
}
/** Best matches first: uses most of what you typed, then needs the least shopping. */
export function fridgeMatches(recipes, items, { staples = true } = {}) {
  return recipes.map((recipe) => {
    const lines = recipe.ingredients.filter((s) => !(s.endsWith(':') && s.length < 60));
    const uses = items.filter((i) => lines.some((l) => hasItem(l, i)));
    const need = lines.filter((l) => !items.some((i) => hasItem(l, i)) && !(staples && STAPLE.test(ingredientName(l)))).map(ingredientName);
    return { recipe, uses, need: [...new Set(need)] };
  }).filter((m) => m.uses.length).sort((a, b) => b.uses.length - a.uses.length || a.need.length - b.need.length || a.recipe.title.localeCompare(b.recipe.title));
}
