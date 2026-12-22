// Dansk visningsformat til tal i opskrifter. Selve databaseværdierne
// forbliver numeriske og bruges uændret i beregninger og JSON-LD-data.
const numberFormatter = new Intl.NumberFormat('da-DK', {
  useGrouping: true,
  maximumFractionDigits: 20,
});

export function formatNumberDa(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? '–' : numberFormatter.format(value);
}

// Ketoklar bruger altid procent uden mellemrum: "38%", ikke "38 %".
export function formatPercentDa(value: string): string {
  return value.replace(/(\d)\s+%/g, '$1%');
}

// Til tsk, spsk og dl viser vi en eksakt brøk i stedet for decimaltal.
// Almindelige køkkenbrøker får typografiske tegn; andre bevarer deres
// nøjagtige værdi som tæller/nævner uden at afrunde mængden.
const FRACTION_GLYPHS: Record<string, string> = {
  '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾',
  '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '4/5': '⅘',
  '1/6': '⅙', '5/6': '⅚',
  '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞',
  '1/10': '⅒',
};

function gcd(a: number, b: number): number {
  while (b !== 0) [a, b] = [b, a % b];
  return a;
}

export function formatKitchenFractionDa(amount: number): string {
  if (!Number.isFinite(amount) || Number.isInteger(amount)) return formatNumberDa(amount);

  const sign = amount < 0 ? '-' : '';
  const absolute = Math.abs(amount);
  const whole = Math.floor(absolute);
  const fraction = absolute - whole;
  let numerator = 0;
  let denominator = 1;

  // Genkend også 1/3 osv. når input er lagret som en gentaget decimal.
  for (const candidate of [2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 25, 32, 40, 50, 100, 125, 200, 250, 500, 1000]) {
    const n = Math.round(fraction * candidate);
    if (n > 0 && n < candidate && Math.abs(fraction - n / candidate) < 1e-10) {
      numerator = n;
      denominator = candidate;
      break;
    }
  }

  if (numerator === 0) {
    // Decimalbrøker uden et almindeligt brøktegn vises eksakt, fx 0,07 = 7/100.
    // 12 decimaler er rigeligt til praktiske opskriftsmængder.
    const decimals = Math.min((fraction.toString().split('.')[1] ?? '').length, 12);
    denominator = 10 ** decimals;
    numerator = Math.round(fraction * denominator);
  }

  const divisor = gcd(numerator, denominator);
  numerator /= divisor;
  denominator /= divisor;
  const part = FRACTION_GLYPHS[`${numerator}/${denominator}`] ?? `${numerator}/${denominator}`;
  return `${sign}${whole ? formatNumberDa(whole) : ''}${part}`;
}

export function formatIngredientDa(ingredient: {
  name: string;
  amount: number;
  unit: string;
}): string {
  const name = formatPercentDa(ingredient.name);
  if (!(ingredient.amount > 0)) return name;
  const kitchenUnit = /^(?:tsk|spsk|dl)\.?$/i.test(ingredient.unit.trim());
  const amount = kitchenUnit ? formatKitchenFractionDa(ingredient.amount) : formatNumberDa(ingredient.amount);
  return `${amount}${ingredient.unit ? ` ${ingredient.unit}` : ''} ${name}`;
}
