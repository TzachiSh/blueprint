const DAY = 24 * 60 * 60 * 1000;

/** How many of these loans began on each day, for the yearly report to the town. */
export function begunPerDay(loans) {
  const days = {};
  for (const { due } of loans) {
    const day = new Date(due - 21 * DAY).toISOString().slice(0, 10);
    days[day] = (days[day] ?? 0) + 1;
  }
  return days;
}
