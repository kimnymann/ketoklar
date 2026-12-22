import test from 'node:test';
import assert from 'node:assert/strict';
import { formatNumberDa, formatIngredientDa, formatPercentDa, formatKitchenFractionDa } from '../src/lib/formatDa.ts';

test('decimal separator is a comma, preserving ingredient precision', () => {
  assert.equal(formatNumberDa(0.5), '0,5');
  assert.equal(formatNumberDa(0.125), '0,125');
  assert.equal(formatNumberDa(4.2), '4,2');
  assert.equal(formatNumberDa(0.25), '0,25');
});

test('thousands separator and integer formatting follow da-DK', () => {
  assert.equal(formatNumberDa(1250), '1.250');
  assert.equal(formatNumberDa(1234.5), '1.234,5');
  assert.equal(formatNumberDa(1234567.89), '1.234.567,89');
  assert.equal(formatNumberDa(75), '75');
});

test('optional database fields display a dash rather than null', () => {
  assert.equal(formatNumberDa(null), '–');
  assert.equal(formatNumberDa(undefined), '–');
});

test('ingredient amounts use the Danish locale without modifying units', () => {
  assert.equal(formatIngredientDa({ amount: 0.125, unit: 'tsk', name: 'stødt kardemomme' }), '⅛ tsk stødt kardemomme');
  assert.equal(formatIngredientDa({ amount: 300, unit: 'ml', name: 'mandeldrik' }), '300 ml mandeldrik');
  assert.equal(formatIngredientDa({ amount: 0, unit: '', name: 'salt og peber' }), 'salt og peber');
});

test('percentages never have a space before the percent sign', () => {
  assert.equal(formatIngredientDa({ amount: 100, unit: 'ml', name: 'piskefløde, 38 %' }), '100 ml piskefløde, 38%');
  assert.equal(formatIngredientDa({ amount: 150, unit: 'g', name: 'græsk yoghurt 10 %' }), '150 g græsk yoghurt 10%');
  assert.equal(formatPercentDa('8-12 % fedt og 38% fløde'), '8-12% fedt og 38% fløde');
});

test('fractional teaspoons, tablespoons and decilitres display as kitchen fractions', () => {
  const cases = [
    [0.5, 'tsk', '½ tsk'],
    [0.25, 'dl', '¼ dl'],
    [1.5, 'spsk', '1½ spsk'],
    [0.125, 'tsk', '⅛ tsk'],
    [0.75, 'spsk', '¾ spsk'],
    [2.375, 'dl', '2⅜ dl'],
    [0.3333333333333333, 'tsk', '⅓ tsk'],
    [0.07, 'tsk', '7/100 tsk'],
    [2, 'dl', '2 dl'],
    [0.6, 'dl', '⅗ dl'],
  ];
  for (const [amount, unit, expected] of cases) {
    assert.equal(formatIngredientDa({ amount, unit, name: 'vand' }), `${expected} vand`);
  }
  assert.equal(formatKitchenFractionDa(1250), '1.250');
});

test('other units retain Danish decimal comma and nonstandard unit names are not converted', () => {
  assert.equal(formatIngredientDa({ amount: 0.5, unit: 'g', name: 'salt' }), '0,5 g salt');
  assert.equal(formatIngredientDa({ amount: 0.25, unit: 'ml', name: 'vand' }), '0,25 ml vand');
  assert.equal(formatIngredientDa({ amount: 0.5, unit: 'stk', name: 'avocado' }), '0,5 stk avocado');
  assert.equal(formatIngredientDa({ amount: 1.5, unit: 'tsk.', name: 'vanilje' }), '1½ tsk. vanilje');
});
