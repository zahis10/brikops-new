import { defectNumber, matchesDefectNumber } from '../defectNumber';

describe('defectNumber', () => {
  test.each([
    [{ display_number: 12 }, '#12'],
    [{ display_number: 1 }, '#1'],
    [{ display_number: 4170 }, '#4170'],
    [{ display_number: 0 }, ''],
    [{ display_number: -3 }, ''],
    [{ display_number: null }, ''],
    [{ display_number: '12' }, ''],
    [{ display_number: 1.5 }, ''],
    [{}, ''],
    [null, ''],
    [undefined, ''],
  ])('%j -> %j', (task, expected) => {
    expect(defectNumber(task)).toBe(expected);
  });
});

describe('matchesDefectNumber', () => {
  const task = { display_number: 12 };
  test.each([
    ['12', true],
    ['#12', true],
    [' #12 ', true],
    ['# 12', true],
    ['012', true],
    ['1', false],
    ['2', false],
    ['120', false],
    ['#', false],
    ['', false],
    [null, false],
    [undefined, false],
    ['12a', false],
    ['אריח 12', false],
    ['12 ', true],
  ])('typing %j -> %j', (query, expected) => {
    expect(matchesDefectNumber(task, query)).toBe(expected);
  });

  test('a defect without a number never matches', () => {
    expect(matchesDefectNumber({}, '12')).toBe(false);
    expect(matchesDefectNumber({ display_number: null }, '12')).toBe(false);
    expect(matchesDefectNumber({ display_number: 0 }, '0')).toBe(false);
    expect(matchesDefectNumber(null, '12')).toBe(false);
  });
});
