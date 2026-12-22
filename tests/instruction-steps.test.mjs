import test from 'node:test';
import assert from 'node:assert/strict';
import { splitInstructionsIntoSteps } from '../src/lib/ingredientCategory.ts';

test('numbered paragraphs keep multiple sentences together', () => {
  const input = [
    '1. Rør mandeldrik, yoghurt og krydderier glat. Drys chiafrøene i under omrøring.',
    '',
    '2. Lad skålen stå i 5 minutter, og rør grundigt igen.',
    '',
    '3. Fordel i to glas med låg. Stil i køleskabet i mindst 8 timer.',
    '',
    '4. Hak mandlerne groft. Rør hver grød igennem, og server kold.',
  ].join('\n');

  assert.deepEqual(splitInstructionsIntoSteps(input), [
    'Rør mandeldrik, yoghurt og krydderier glat. Drys chiafrøene i under omrøring.',
    'Lad skålen stå i 5 minutter, og rør grundigt igen.',
    'Fordel i to glas med låg. Stil i køleskabet i mindst 8 timer.',
    'Hak mandlerne groft. Rør hver grød igennem, og server kold.',
  ]);
});

test('accepts numbered steps on single lines with CRLF and closing parentheses', () => {
  assert.deepEqual(
    splitInstructionsIntoSteps('1) Rør i 1.5 minutter.\r\n2) Bag i 20 minutter.\r\n3) Server.'),
    ['Rør i 1.5 minutter.', 'Bag i 20 minutter.', 'Server.'],
  );
});

test('unnumbered paragraphs preserve all sentences in each step', () => {
  assert.deepEqual(
    splitInstructionsIntoSteps('Tænd ovnen. Smør formen.\n\nPisk æggene. Hæld dejen i formen.'),
    ['Tænd ovnen. Smør formen.', 'Pisk æggene. Hæld dejen i formen.'],
  );
});

test('single newlines also separate unnumbered steps', () => {
  assert.deepEqual(splitInstructionsIntoSteps('Hak løget.\nSteg løget.'), ['Hak løget.', 'Steg løget.']);
});

test('older single-paragraph recipes retain sentence splitting', () => {
  assert.deepEqual(splitInstructionsIntoSteps('Pisk æggene. Bag ved 180 grader. Server straks.'),
    ['Pisk æggene.', 'Bag ved 180 grader.', 'Server straks.']);
});

test('empty input yields no steps', () => {
  assert.deepEqual(splitInstructionsIntoSteps('  \n\r\n  '), []);
});
