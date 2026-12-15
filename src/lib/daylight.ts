const DAY = 86_400_000;
/** Solar noon in Copenhagen, in hours UTC. */
const SOLAR_NOON = 11.17;
/** Copenhagen: 7 hours of daylight at midwinter, 17.5 at midsummer. */
const daylightHours = (dayOfYear: number) => 12.25 + 5.25 * Math.sin((2 * Math.PI * (dayOfYear - 80)) / 365);

/** When the sun rises and sets on a day, in minutes since that day's midnight. Same approximation as `sky`. */
export function sunTimes(iso: string, offset = -new Date(`${iso}T12:00:00`).getTimezoneOffset() / 60): { rise: number; set: number } {
  const [y, m, d] = iso.split("-").map(Number);
  const length = daylightHours((Date.UTC(y, m - 1, d, 12) - Date.UTC(y, 0, 1)) / DAY);
  const noon = SOLAR_NOON + offset;
  return { rise: Math.round((noon - length / 2) * 60), set: Math.round((noon + length / 2) * 60) };
}

/**
 * Is the sun up in Denmark, and how far across the sky is it (or the moon, at night)?
 * An approximation good to about a quarter of an hour, which is plenty for a picture.
 * `offset` is the clock's distance from UTC in hours.
 */
export function sky(now: Date, offset = -now.getTimezoneOffset() / 60): { day: boolean; t: number } {
  const local = new Date(now.getTime() + offset * 3_600_000);
  const hour = local.getUTCHours() + local.getUTCMinutes() / 60;
  const dayOfYear = (local.getTime() - Date.UTC(local.getUTCFullYear(), 0, 1)) / DAY;
  const length = daylightHours(dayOfYear);
  const sinceRise = (((hour - (SOLAR_NOON + offset - length / 2)) % 24) + 24) % 24;
  return sinceRise < length ? { day: true, t: sinceRise / length } : { day: false, t: (sinceRise - length) / (24 - length) };
}
