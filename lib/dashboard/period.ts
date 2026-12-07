export function dashboardPeriods(current: string, records: (string | null | undefined)[]): string[] {
  const valid = records.map((record) => record?.slice(0, 7)).filter((period): period is string =>
    !!period && /^\d{4}-(0[1-9]|1[0-2])$/.test(period) && period >= '0001-01' && period <= current
  );
  const first = valid.reduce((earliest, period) => period < earliest ? period : earliest, current);
  const periods: string[] = [];
  let year = Number(current.slice(0, 4));
  let month = Number(current.slice(5, 7));
  while (true) {
    const period = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
    periods.push(period);
    if (period === first) break;
    if (--month === 0) { month = 12; year--; }
  }
  return periods;
}

export function resolveDashboardPeriod(value: string | string[] | undefined, periods: string[]): string {
  return typeof value === 'string' && periods.includes(value) ? value : periods[0];
}