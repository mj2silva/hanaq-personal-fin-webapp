export function fixedExpenseActiveInPeriod(
  changes: { period_year_month: string; is_active: boolean }[],
  period: string,
): boolean {
  const latest = changes.reduce<typeof changes[number] | undefined>((result, change) =>
    change.period_year_month <= period && (!result || change.period_year_month > result.period_year_month) ? change : result, undefined);
  return latest?.is_active ?? false;
}