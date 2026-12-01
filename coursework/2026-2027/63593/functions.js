function capitalizeFirstLetter(str) {
  return str.length === 0 ? str : str[0].toLocaleUpperCase() + str.slice(1);
}

function reverseString(str) {
  return Array.from(str).reverse().join('');
}

function countVowels(str) {
  return (str.match(/[aeiou]/gi) || []).length;
}

function truncateText(str, maxLength) {
  if (str.length <= maxLength) return str;
  return `${str.slice(0, maxLength)}...`;
}

function removeSpaces(str) {
  return str.replace(/\s/g, '');
}

function sumArray(arr) {
  return arr.reduce((sum, value) => sum + value, 0);
}

function filterEvenNumbers(arr) {
  return arr.filter((value) => value % 2 === 0);
}

function findMax(arr) {
  return Math.max(...arr);
}

function flattenArray(arr) {
  return arr.flat(1);
}

function uniqueValues(arr) {
  return [...new Set(arr)];
}

function printNumbers(n, log = console.log) {
  for (let value = 1; value <= n; value += 1) log(value);
}

function calculateFactorial(n) {
  let result = 1;
  for (let value = 2; value <= n; value += 1) result *= value;
  return result;
}

function generateMultiplicationTable(n, log = console.log) {
  const rows = [];
  for (let value = 1; value <= 10; value += 1) {
    const row = `${n} * ${value} = ${n * value}`;
    rows.push(row);
    log(row);
  }
  return rows;
}

function sumOfDigits(num) {
  let value = num;
  let sum = 0;
  while (value > 0) {
    sum += value % 10;
    value = Math.floor(value / 10);
  }
  return sum;
}

function repeatString(str, count) {
  let result = '';
  for (let index = 0; index < count; index += 1) result += str;
  return result;
}

module.exports = {
  capitalizeFirstLetter,
  reverseString,
  countVowels,
  truncateText,
  removeSpaces,
  sumArray,
  filterEvenNumbers,
  findMax,
  flattenArray,
  uniqueValues,
  printNumbers,
  calculateFactorial,
  generateMultiplicationTable,
  sumOfDigits,
  repeatString,
};

