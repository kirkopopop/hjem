const DAY = 86_400_000;

/**
 * Is the sun up in Denmark, and how far across the sky is it (or the moon, at night)?
 * An approximation good to about a quarter of an hour, which is plenty for a picture.
 * `offset` is the clock's distance from UTC in hours.
 */
export function sky(now: Date, offset = -now.getTimezoneOffset() / 60): { day: boolean; t: number } {
  const local = new Date(now.getTime() + offset * 3_600_000);
  const hour = local.getUTCHours() + local.getUTCMinutes() / 60;
  const dayOfYear = (local.getTime() - Date.UTC(local.getUTCFullYear(), 0, 1)) / DAY;
  // Copenhagen: 7 hours of daylight at midwinter, 17.5 at midsummer; noon is at about 11:10 UTC.
  const length = 12.25 + 5.25 * Math.sin((2 * Math.PI * (dayOfYear - 80)) / 365);
  const sinceRise = (((hour - (11.17 + offset - length / 2)) % 24) + 24) % 24;
  return sinceRise < length ? { day: true, t: sinceRise / length } : { day: false, t: (sinceRise - length) / (24 - length) };
}
