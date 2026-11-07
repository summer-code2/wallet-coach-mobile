/** Korean won, rounded to whole units — amounts below 1원 never matter here. */
export const won = (value: number) => `${new Intl.NumberFormat('ko-KR').format(Math.round(value))}원`;

export const daysBetween = (from: string, to: string) => {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;
  return Math.round((end - start) / 86_400_000) + 1;
};
