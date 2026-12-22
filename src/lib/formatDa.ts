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

export function formatIngredientDa(ingredient: {
  name: string;
  amount: number;
  unit: string;
}): string {
  const name = formatPercentDa(ingredient.name);
  if (!(ingredient.amount > 0)) return name;
  return `${formatNumberDa(ingredient.amount)}${ingredient.unit ? ` ${ingredient.unit}` : ''} ${name}`;
}
