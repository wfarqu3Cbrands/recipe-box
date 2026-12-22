// Works out which categories a recipe belongs to. A recipe can land in many.
// To teach the app something new, add words to the lists below.
export const GROUPS = {
  Cuisine: {
    Italian: 'italian|italy|sicilian|tuscan|cannol[io]|tiramisu|lasagn[ae]|risotto|gnocchi|carbonara|bolognese|pesto|focaccia|bruschetta|panna cotta|gelato|biscotti|minestrone|ravioli|fettuccine|alfredo|parmigiana|marinara|cacio e pepe|osso buco|piccata|marsala|calzone|pizza|spaghetti|linguine|penne|ziti|antipasto|arancini|polenta|zabaglione|panettone|caprese',
    Mexican: 'mexican|mexico|tacos?|burritos?|enchiladas?|quesadillas?|guacamole|salsa verde|pico de gallo|tamales?|pozole|carnitas|churros?|tostadas?|fajitas?|chilaquiles|elotes?|birria|al pastor|tres leches|mole poblano|horchata|huevos rancheros',
    'Tex-Mex': 'tex-?mex|fajitas?|nachos|chili con (?:carne|queso)|taco (?:salad|soup|casserole)',
    Chinese: 'chinese|china|sichuan|szechuan|cantonese|kung pao|lo mein|chow mein|mapo tofu|wontons?|dim sum|egg rolls?|egg drop|char siu|general tso|bao buns?|hot and sour|moo shu|congee|orange chicken',
    Japanese: 'japanese|japan|sushi|ramen|teriyaki|tempura|udon|soba|miso|tonkatsu|katsu|okonomiyaki|onigiri|gyoza|donburi|gyudon|yakitori|yakisoba|mochi|takoyaki',
    Korean: 'korean|korea|kimchi|bulgogi|bibimbap|japchae|tteokbokki|galbi|gochujang|kimbap',
    Thai: 'thai|pad thai|tom yum|tom kha|green curry|red curry|massaman|panang|larb|satay|som tam|pad see ew',
    Vietnamese: 'vietnamese|vietnam|pho|banh mi|b[aá]nh m[iì]|bun cha|summer rolls?',
    Indian: 'indian|india|tikka|masala|biryani|naan|samosas?|dal|daal|paneer|tandoori|vindaloo|korma|chutney|raita|butter chicken|gulab jamun|rogan josh|chana|aloo',
    French: 'french(?! (?:fr|toast|onion dip|bread))|france|croissants?|quiche|ratatouille|coq au vin|bourguignon|cr[eè]pes?|souffl[eé]|cr[eè]me br[uû]l[eé]e|bouillabaisse|cassoulet|b[eé]chamel|madeleines?|macarons?|[eé]clairs?|tarte tatin|ni[cç]oise|profiteroles?|clafoutis|gratin',
    Greek: 'greek(?! yogh?urt)|greece|moussaka|souvlaki|gyros?|tzatziki|spanakopita|baklava|dolmas?|pastitsio|avgolemono',
    'Middle Eastern': 'middle eastern|lebanese|turkish|israeli|persian|iranian|syrian|hummus|falafel|shawarma|tabbouleh|tabouli|baba gh?anoush|kebabs?|kabobs?|shakshuka|fattoush|kibbeh|baklava|halva',
    Mediterranean: 'mediterranean|hummus|falafel|tabbouleh|tzatziki|souvlaki|moussaka',
    Spanish: 'spanish|spain|paella|gazpacho|tapas|tortilla espa[nñ]ola|patatas bravas|sangria|albondigas|romesco',
    German: 'german|germany|bavarian|schnitzel|sauerbraten|spaetzle|sp[aä]tzle|bratwurst|sauerkraut|stollen|strudel|black forest|rouladen|lebkuchen|pretzels?',
    'British & Irish': 'british|english(?! muffins?| cucumbers?| peas?)|irish|scottish|welsh|shepherd\'?s pie|cottage pie|fish and chips|bangers|colcannon|soda bread|yorkshire pudding|sticky toffee|scones?|shortbread|trifle|toad in the hole|beef wellington|welsh rarebit|cornish past(?:y|ies)',
    'Eastern European': 'polish|russian|ukrainian|hungarian|czech|romanian|pierog(?:i|ies)|borscht|goulash|stroganoff|golumpki|go[lł][aą]bki|paprikash|blini|kielbasa|bigos|kolach[ei]s?|babka',
    Scandinavian: 'swedish|norwegian|danish(?! pastry)|finnish|scandinavian|lefse|gravlax|krumkake|smorgasbord|aebleskiver|kanelbullar',
    'Southern & Cajun': 'southern|cajun|creole|gumbo|jambalaya|[eé]touff[eé]e|grits|hush ?puppies|collard greens|po\'? ?boy|beignets?|red beans and rice|biscuits and gravy|chicken fried|low country|pecan pie|banana pudding',
    American: 'american|meatloaf|mac(?:aroni)?(?: and| &| n\'?)? cheese|sloppy joes?|hamburgers?|cheeseburgers?|burgers?|hot ?dogs?|buffalo (?:wings?|chicken)|apple pie|pumpkin pie|cornbread|clam chowder|pot roast|pulled pork|bbq|barbecue|coleslaw|brownies|chocolate chip cookies|s\'?mores|philly|tater tots?|green bean casserole|cobb salad|key lime pie|snickerdoodles?|pot pie',
    Caribbean: 'caribbean|jamaican|cuban|puerto rican|haitian|trinidad(?:ian)?|dominican|jerk (?:chicken|pork|shrimp|seasoning)|ropa vieja|mofongo|tostones|cubano|pernil|callaloo',
    African: 'african|ethiopian|nigerian|moroccan|egyptian|tunisian|ghanaian|tagine|jollof|injera|doro wat|harissa|koshari|berbere|bobotie|couscous',
    'Latin American': 'brazilian|peruvian|colombian|argentin(?:e|ian)|venezuelan|chilean|salvadoran|empanadas?|arepas?|ceviche|chimichurri|pupusas?|feijoada|lomo saltado|p[aã]o de queijo|alfajores',
    Filipino: 'filipino|philippines|adobo chicken|chicken adobo|pork adobo|lumpia|pancit|sinigang|sisig|halo-?halo|kare-?kare',
  },
  Course: {
    Dessert: 'desserts?|cakes?|cupcakes?|cheesecake|cookies?|brownies?|blondies|pies?(?<!pot pie|shepherd\'s pie|shepherds pie|cottage pie|pizza pie)|tarts?|cobbler|crumble|crisp(?= recipe|$)|ice cream|gelato|sorbet|pudding(?<!yorkshire pudding)|custard|mousse|fudge|truffles|candy|cannol[io]|tiramisu|baklava|panna cotta|cr[eè]me br[uû]l[eé]e|[eé]clairs?|macaro+ns?|doughnuts?|donuts?|churros?|biscotti|meringues?|pavlova|trifle|shortbread|snickerdoodles?|profiteroles?|parfait|tres leches|strudel|babka|gulab jamun|mochi|frosting|brittle|toffee|caramels|madeleines?|clafoutis|popsicles?|halva|beignets?|sweet treat',
    Breakfast: 'breakfast|brunch|pancakes?|waffles?|omelett?e?s?|frittata|granola|oatmeal|overnight oats|french toast|scrambled eggs?|eggs? benedict|muffins?|scones?|cinnamon rolls?|hash ?browns?|smoothie bowl|cr[eè]pes?|quiche|shakshuka|breakfast burritos?|huevos rancheros|chilaquiles|biscuits and gravy|croissants?|bagels?',
    'Main dish': 'main (?:dish|course)|entr[eé]e|dinner|supper|lasagn[ae]|casserole|stir[- ]?fry|roast(?:ed)? (?:chicken|beef|pork|turkey|lamb)|pot roast|meatloaf|tacos?|burritos?|enchiladas?|fajitas?|burgers?|cheeseburgers?|pizza|curry|risotto|steaks?|chops|pot pie|shepherd\'?s pie|cottage pie|carbonara|bolognese|spaghetti|fettuccine|linguine|penne|ziti|ravioli|gnocchi|alfredo|parmigiana|chicken parm\\w*|piccata|marsala|paella|biryani|tikka|jambalaya|gumbo|stroganoff|goulash|ramen|pad thai|lo mein|chow mein|bibimbap|bulgogi|teriyaki|kung pao|schnitzel|meatballs|kebabs?|kabobs?|souvlaki|gyros?|moussaka|ribs|pulled pork|carnitas|salmon|fish and chips|mac(?:aroni)?(?: and| &| n\'?)? cheese|butter chicken|coq au vin|bourguignon|stuffed peppers|fried rice|fried chicken|sloppy joes?|pho|brisket|tagine|chili(?! (?:sauce|oil|crisp|powder))',
    Appetizer: 'appetizers?|starters?|hors d\'?oeuvres?|antipasto|bruschetta|deviled eggs|wings|dips?|guacamole|hummus|spring rolls?|egg rolls?|summer rolls?|stuffed mushrooms|sliders|nachos|canap[eé]s?|crostini|samosas?|jalape[nñ]o poppers|charcuterie|arancini|potstickers|gyoza|lumpia|tapas|baba gh?anoush|crab cakes',
    Snack: 'snacks?|trail mix|popcorn|energy (?:balls?|bites?|bars?)|granola bars?|chex mix|crackers|jerky|spiced nuts|protein (?:balls?|bars?)|pretzels?|kale chips',
    Soup: 'soups?|stews?|chowder|bisque|chili(?! (?:sauce|oil|crisp|powder))|minestrone|gazpacho|ramen|pho|borscht|gumbo|pozole|goulash|tom yum|tom kha|bouillabaisse|consomm[eé]|bone broth|avgolemono|congee',
    Salad: 'salads?|slaw|coleslaw|tabbouleh|caprese|ni[cç]oise|fattoush|som tam',
    'Side dish': 'side dish(?:es)?|sides?|mashed potatoes|roasted (?:potatoes|vegetables|broccoli|carrots|asparagus|cauliflower|brussels sprouts)|scalloped potatoes|potatoes au gratin|french fries|fries|coleslaw|stuffing|green bean casserole|baked beans|corn on the cob|creamed (?:corn|spinach)|rice pilaf|cornbread|garlic bread|hush ?puppies|collard greens|potato salad|sweet potato casserole|elotes?|yorkshire pudding|tostones|onion rings',
    'Sandwich & wrap': 'sandwich(?:es)?|panini|wraps?|sub|hoagie|burgers?|cheeseburgers?|grilled cheese|blt|reuben|banh mi|sliders|po\'? ?boy|quesadillas?|sloppy joes?|cubano|gyros?|philly',
    'Bread & baking': 'breads?|rolls(?<!egg rolls|spring rolls|summer rolls)|buns?|focaccia|sourdough|baguettes?|biscuits?|bagels?|naan|pita|brioche|challah|cornbread|loaf(?! of)|muffins?|scones?|croissants?|pretzels?|pizza dough|flatbread|babka|ciabatta|stollen|panettone|tortillas',
    'Sauce & condiment': 'sauces?|gravy|dressing|vinaigrette|marinade|pesto|salsa|chutney|jam|jelly|relish|aioli|mayonnaise|ketchup|chimichurri|tzatziki|glaze|seasoning|spice (?:mix|rub|blend)|dry rub|syrup|pickles|pickled|compound butter|pico de gallo',
    Drink: 'drinks?|beverages?|cocktails?|mocktails?|smoothies?|lemonade|margaritas?|sangria|punch|milkshakes?|lattes?|hot chocolate|hot cocoa|iced? tea|eggnog|mulled|martini|mojitos?|horchata|cider(?! vinegar)|spritz|lassi|kombucha',
  },
  'Main ingredient': {
    Chicken: 'chicken', Turkey: 'turkey',
    Beef: 'beef|steaks?|brisket|hamburger meat|chuck roast|short ribs|sirloin|ribeye|oxtail',
    Pork: 'pork|bacon|ham|prosciutto|pancetta|sausages?|chorizo|kielbasa|bratwurst|guanciale',
    Lamb: 'lamb|mutton',
    'Fish & seafood': 'fish(?! sauce)|salmon|tuna|cod|tilapia|halibut|trout|haddock|mahi|catfish|sea bass|snapper|swordfish|shrimp|prawns?|crab|lobster|scallops?|clams?|mussels?|oysters?(?! sauce| mushrooms?)|squid|calamari|octopus|crawfish',
    Pasta: 'pasta|spaghetti|penne|fettuccine|linguine|macaroni|lasagn[ae]|rigatoni|ziti|orzo|ravioli|tortellini|farfalle|fusilli|gnocchi|rotini|egg noodles',
    Rice: 'rice(?! (?:vinegar|wine|flour|noodles?|paper))|risotto|arborio',
    'Beans & lentils': 'beans?(?<!green beans?|vanilla beans?|coffee beans?|espresso beans?|string beans?)|lentils?|chickpeas?|garbanzos?|dal|split peas',
    Tofu: 'tofu|tempeh|seitan', Chocolate: 'chocolate|cocoa',
    Potato: '(?<!sweet )potato(?:es)?(?! starch)',
  },
  'Diet (only if the recipe says so)': {
    Vegetarian: 'vegetarian|veggie burgers?|vegan', Vegan: 'vegan',
    'Gluten-free': 'gluten[- ]free', 'Dairy-free': 'dairy[- ]free',
    'Low-carb & keto': 'keto|low[- ]carb', 'Nut-free': 'nut[- ]free', Paleo: 'paleo',
  },
  'Method & occasion': {
    'Slow cooker': 'slow[- ]cooker|crock[- ]?pot', 'Instant Pot': 'instant[- ]?pot|pressure[- ]cooker',
    'Air fryer': 'air[- ]fr(?:y|yer|ied)', Grill: 'grill|grilled|grilling|barbecue|bbq',
    'No-bake': 'no[- ]bake', 'Sheet pan': 'sheet[- ]pan', 'One pot': 'one[- ]p(?:ot|an)|skillet dinner',
    Holiday: 'christmas|thanksgiving|easter|hanukkah|halloween|holiday|passover|new year|valentine|fourth of july|4th of july',
  },
};

export const OTHER = 'My categories';
const TITLE_FIRST = new Set(['Cuisine', 'Course']);
const compiled = Object.entries(GROUPS).map(([group, cats]) => [group,
  Object.entries(cats).map(([name, words]) => [name,
    new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, 'iu')])]);
const canonical = new Map();
for (const cats of Object.values(GROUPS)) for (const n of Object.keys(cats)) canonical.set(n.toLowerCase(), n);
for (const [a, b] of Object.entries({ desert: 'Dessert', deserts: 'Dessert', desserts: 'Dessert', entree: 'Main dish',
  main: 'Main dish', 'main course': 'Main dish', dinner: 'Main dish', side: 'Side dish', sides: 'Side dish',
  appetizers: 'Appetizer', soups: 'Soup', salads: 'Salad', drinks: 'Drink', beverage: 'Drink', bread: 'Bread & baking',
  seafood: 'Fish & seafood', fish: 'Fish & seafood', keto: 'Low-carb & keto', 'low-carb': 'Low-carb & keto',
  sandwich: 'Sandwich & wrap', sauce: 'Sauce & condiment', 'gluten free': 'Gluten-free', 'dairy free': 'Dairy-free',
  crockpot: 'Slow cooker', cajun: 'Southern & Cajun', southern: 'Southern & Cajun' })) canonical.set(a, b);

/** Match "desert", "ITALIAN" etc. to the real category; keep anything else as the user's own. */
export function canonicalCategory(name) {
  const t = String(name).trim().replace(/\s+/g, ' ').slice(0, 40);
  return canonical.get(t.toLowerCase()) || (t && t[0].toUpperCase() + t.slice(1));
}
export function groupOf(name) {
  for (const [g, cats] of Object.entries(GROUPS)) if (name in cats) return g;
  return OTHER;
}
export function classify(r) {
  // Straight quotes so "shepherd’s pie" typed on a phone still matches.
  const tidy = (s) => (s || '').replace(/[’‘]/g, "'");
  const title = tidy(r.title), about = title + '\n' + tidy(r.description);
  const ingredients = tidy((r.ingredients || []).join('\n'))
    .replace(/\b(?:chicken|beef|turkey|fish|pork|ham)[- ](?:broth|stock|bouillon|base)\b/gi, 'broth');
  const everything = [about, ingredients, tidy((r.steps || []).join('\n')), tidy(r.notes)].join('\n');
  const found = [];
  for (const [group, cats] of compiled) {
    const hits = (text) => cats.filter(([, re]) => re.test(text)).map(([n]) => n);
    if (TITLE_FIRST.has(group)) {
      const h = hits(title);
      found.push(...(h.length ? h : hits(about)));
    } else if (group === 'Main ingredient') found.push(...hits(title + '\n' + ingredients));
    else if (group.startsWith('Diet')) found.push(...hits(about));
    else found.push(...hits(group.startsWith('Method') ? everything.replace(/grill(?:ed)? cheese/gi, '') : about));
  }
  return [...new Set(found)];
}
