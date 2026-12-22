// Simpel, ordbogsbaseret kategorisering af ingredienser til indkøbslisten.
// Ingen ændring af selve datamodellen nødvendig, virker på alle opskrifter,
// gamle som nye, ud fra navnet på ingrediensen.

export type IngredientCategory = 'Mejeri og æg' | 'Kød og fisk' | 'Frugt og grønt' | 'Kolonial' | 'Frost' | 'Andet';

const CATEGORY_ORDER: IngredientCategory[] = ['Kød og fisk', 'Mejeri og æg', 'Frugt og grønt', 'Kolonial', 'Frost', 'Andet'];

const KEYWORDS: Record<Exclude<IngredientCategory, 'Andet'>, string[]> = {
  'Kød og fisk': [
    'kylling', 'oksemørbrad', 'flæskesteg', 'bacon', 'laks', 'tun', 'roastbeef',
    'kyllingebryst', 'kyllingelårfilet', 'mørbrad', 'oksekød', 'svinekød', 'skinke', 'pølse',
  ],
  'Mejeri og æg': [
    'æg', 'æggehvide', 'mælk', 'fløde', 'smør', 'ost', 'feta', 'flødeost', 'yoghurt', 'skyr', 'parmesan',
  ],
  'Frugt og grønt': [
    'broccoli', 'spinat', 'avocado', 'citron', 'grønkål', 'blomkål', 'spidskål', 'salat', 'romainesalat',
    'løg', 'hvidløg', 'tomat', 'agurk', 'peberfrugt', 'bær', 'æble',
  ],
  Kolonial: [
    'mel', 'kokosmel', 'sødemiddel', 'karry', 'salt', 'peber', 'mayo', 'remoulade', 'chokolade', 'kakao',
    'nødder', 'valnødder', 'peanutbutter', 'kokosolie', 'olie', 'eddike', 'bouillon', 'chiafrø', 'kanel',
  ],
  Frost: ['frost', 'frosne', 'is'],
};

export function categorizeIngredient(name: string): IngredientCategory {
  const lower = name.toLowerCase();
  for (const category of CATEGORY_ORDER) {
    if (category === 'Andet') continue;
    const words = KEYWORDS[category as Exclude<IngredientCategory, 'Andet'>];
    if (words.some((w) => lower.includes(w))) {
      return category;
    }
  }
  return 'Andet';
}

export type Ingredient = { name: string; amount: number; unit: string };

export function groupIngredientsByCategory(ingredients: Ingredient[]): Array<{ category: IngredientCategory; items: Ingredient[] }> {
  const groups = new Map<IngredientCategory, Ingredient[]>();
  for (const ing of ingredients) {
    const cat = categorizeIngredient(ing.name);
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat)!.push(ing);
  }
  return CATEGORY_ORDER.filter((c) => groups.has(c)).map((c) => ({ category: c, items: groups.get(c)! }));
}

// Opskrifter findes i flere formater: nummererede trin, afsnit og ældre
// instruktionstekster med ét trin pr. sætning. Bevar forfatterens egne trin,
// så "1." aldrig bliver vist som et separat trin, og flere sætninger i samme
// afsnit forbliver samlet.
export function splitInstructionsIntoSteps(instructions: string): string[] {
  const text = instructions.replace(/\r\n?/g, '\n').trim();
  if (!text) return [];

  const cleanStep = (step: string) => step.replace(/\s*\n\s*/g, ' ').trim();

  // Nummerering må kun stå først på en linje, ellers risikerer vi at
  // forveksle tal, måleenheder eller sætninger med nye trin.
  const markers = [...text.matchAll(/(?:^|\n)[ \t]*\d+[.)][ \t]+/g)];
  if (markers.length > 0 && markers[0].index === 0) {
    return markers
      .map((marker, index) => {
        const start = marker.index! + marker[0].length;
        const end = markers[index + 1]?.index ?? text.length;
        return cleanStep(text.slice(start, end));
      })
      .filter(Boolean);
  }

  // Nyere opskrifter uden numre har ét trin pr. afsnit.
  const paragraphs = text.split(/\n\s*\n/).map(cleanStep).filter(Boolean);
  if (paragraphs.length > 1) return paragraphs;

  // Også enkeltstående linjeskift kan markere trin.
  const lines = text.split(/\n+/).map(cleanStep).filter(Boolean);
  if (lines.length > 1) return lines;

  // Bagudkompatibilitet med de ældre, ikke-opdelte opskriftstekster.
  return text.split(/(?<=\.)\s+/).map((step) => step.trim()).filter(Boolean);
}
