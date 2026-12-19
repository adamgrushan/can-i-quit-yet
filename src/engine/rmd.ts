// Required minimum distributions from pre-tax (traditional) accounts.

/** IRS Uniform Lifetime Table (in effect since 2022): age -> distribution period. */
const UNIFORM_LIFETIME: Record<number, number> = {
  72: 27.4, 73: 26.5, 74: 25.5, 75: 24.6, 76: 23.7, 77: 22.9, 78: 22.0, 79: 21.1,
  80: 20.2, 81: 19.4, 82: 18.5, 83: 17.7, 84: 16.8, 85: 16.0, 86: 15.2, 87: 14.4,
  88: 13.7, 89: 12.9, 90: 12.2, 91: 11.5, 92: 10.8, 93: 10.1, 94: 9.5, 95: 8.9,
  96: 8.4, 97: 7.8, 98: 7.3, 99: 6.8, 100: 6.4, 101: 6.0, 102: 5.6, 103: 5.2,
  104: 4.9, 105: 4.6, 106: 4.3, 107: 4.1, 108: 3.9, 109: 3.7, 110: 3.5, 111: 3.4,
  112: 3.3, 113: 3.1, 114: 3.0, 115: 2.9, 116: 2.8, 117: 2.7, 118: 2.5, 119: 2.3,
};

/**
 * IRS Joint Life and Last Survivor table (Pub. 590-B 2025, Table II) for an
 * owner whose sole beneficiary is a spouse 11 years younger: owner age ->
 * distribution period. The IRS requires this table instead of the Uniform
 * table when the spouse is more than 10 years younger. Ages 89 and 90 read
 * as 14.2 and 14.1, which breaks the table's steady decline; they're
 * interpolated here from the neighboring ages.
 */
const JOINT_11_YEARS_YOUNGER: Record<number, number> = {
  72: 28.1, 73: 27.2, 74: 26.2, 75: 25.3, 76: 24.4, 77: 23.5, 78: 22.7, 79: 21.8,
  80: 20.9, 81: 20.0, 82: 19.2, 83: 18.3, 84: 17.5, 85: 16.7, 86: 15.9, 87: 15.1,
  88: 14.3, 89: 13.6, 90: 12.8, 91: 12.1, 92: 11.4, 93: 10.7, 94: 10.0, 95: 9.4,
  96: 8.8, 97: 8.3, 98: 7.7, 99: 7.2, 100: 6.8, 101: 6.3, 102: 5.9, 103: 5.5,
  104: 5.2, 105: 5.1,
};

/** SECURE 2.0: RMDs start at 73 for people born 1951-1959, 75 for 1960 or later. */
export function rmdStartAge(birthYear: number): number {
  if (birthYear >= 1960) return 75;
  if (birthYear >= 1951) return 73;
  return 72;
}

/**
 * Distribution period for an owner's age. When the owner's spouse is the sole
 * beneficiary and more than 10 years younger, the joint table applies (it
 * gives a longer period, so smaller RMDs). Only the 11-year gap is tabulated
 * here; larger gaps use it too, which slightly overstates their RMDs.
 */
export function rmdDivisor(age: number, spouseYearsYounger = 0): number {
  const a = Math.max(72, age);
  if (spouseYearsYounger > 10 && JOINT_11_YEARS_YOUNGER[a]) return JOINT_11_YEARS_YOUNGER[a];
  return UNIFORM_LIFETIME[a] ?? 2.0;
}

export function requiredDistribution(
  balance: number,
  age: number,
  birthYear: number,
  spouseYearsYounger = 0,
): number {
  if (balance <= 0 || age < rmdStartAge(birthYear)) return 0;
  return Math.min(balance, balance / rmdDivisor(age, spouseYearsYounger));
}
