export function moneyToMinorUnits(value: string | number): number {
  const parsed = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(parsed)) {
    throw new Error('Invalid monetary value');
  }

  return Math.round(parsed * 100);
}

export function monetaryValuesMatch(expected: string | number, actual: string | number): boolean {
  return moneyToMinorUnits(expected) === moneyToMinorUnits(actual);
}
