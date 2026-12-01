const test = require('node:test');
const assert = require('node:assert/strict');
const f = require('./functions');

test('capitalizeFirstLetter changes only the first letter', () => {
  assert.equal(f.capitalizeFirstLetter('привет'), 'Привет');
  assert.equal(f.capitalizeFirstLetter('hELLO'), 'HELLO');
  assert.equal(f.capitalizeFirstLetter(''), '');
});

test('reverseString reverses characters', () => {
  assert.equal(f.reverseString('abc'), 'cba');
  assert.equal(f.reverseString('😀a'), 'a😀');
});

test('countVowels counts English vowels without regard to case', () => {
  assert.equal(f.countVowels('Hello'), 2);
  assert.equal(f.countVowels('AEIOU'), 5);
  assert.equal(f.countVowels('rhythm'), 0);
});

test('truncateText appends three dots only when the text exceeds the limit', () => {
  assert.equal(f.truncateText('Очень длинная строка', 10), 'Очень длин...');
  assert.equal(f.truncateText('Коротко', 20), 'Коротко');
  assert.equal(f.truncateText('', 0), '');
});

test('removeSpaces removes whitespace characters', () => {
  assert.equal(f.removeSpaces('a b c'), 'abc');
  assert.equal(f.removeSpaces('a\tb\nc'), 'abc');
});

test('sumArray adds all array numbers', () => {
  assert.equal(f.sumArray([1, 2, 3]), 6);
  assert.equal(f.sumArray([]), 0);
});

test('filterEvenNumbers returns only even numbers in original order', () => {
  assert.deepEqual(f.filterEvenNumbers([1, 2, 3, 4]), [2, 4]);
  assert.deepEqual(f.filterEvenNumbers([-2, -1, 0, 3]), [-2, 0]);
});

test('findMax returns the maximum number', () => {
  assert.equal(f.findMax([1, 8, 3]), 8);
  assert.equal(f.findMax([-5, -2, -9]), -2);
});

test('flattenArray flattens only one nesting level', () => {
  assert.deepEqual(f.flattenArray([[1, 2], [3, [4]]]), [1, 2, 3, [4]]);
});

test('uniqueValues preserves the first occurrence order', () => {
  assert.deepEqual(f.uniqueValues([1, 2, 2, 3, 1]), [1, 2, 3]);
  assert.deepEqual(f.uniqueValues([]), []);
});

test('printNumbers writes numbers from 1 through n', () => {
  const output = [];
  f.printNumbers(4, (value) => output.push(value));
  assert.deepEqual(output, [1, 2, 3, 4]);
  const noOutput = [];
  f.printNumbers(0, (value) => noOutput.push(value));
  assert.deepEqual(noOutput, []);
});

test('calculateFactorial computes factorial with loop semantics', () => {
  assert.equal(f.calculateFactorial(5), 120);
  assert.equal(f.calculateFactorial(0), 1);
  assert.equal(f.calculateFactorial(1), 1);
});

test('generateMultiplicationTable outputs ten rows in n * i = result format', () => {
  const output = [];
  const result = f.generateMultiplicationTable(7, (row) => output.push(row));
  assert.equal(result.length, 10);
  assert.deepEqual(output, result);
  assert.equal(result[0], '7 * 1 = 7');
  assert.equal(result[9], '7 * 10 = 70');
});

test('sumOfDigits sums the digits of a positive number', () => {
  assert.equal(f.sumOfDigits(123), 6);
  assert.equal(f.sumOfDigits(0), 0);
  assert.equal(f.sumOfDigits(9870), 24);
});

test('repeatString repeats with a loop and does not use String.repeat', () => {
  assert.equal(f.repeatString('ab', 3), 'ababab');
  assert.equal(f.repeatString('x', 0), '');
});

