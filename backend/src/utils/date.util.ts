import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import { format, addDays } from 'date-fns';

export function getBusinessDateString(date: Date, timezone: string): string {
  const zonedTime = toZonedTime(date, timezone);
  return format(zonedTime, 'yyyy-MM-dd');
}

export function getBusinessDateBoundaries(
  dateOrBusinessDateStr: Date | string,
  timezone: string,
): { startUtc: Date; endUtc: Date; businessDate: string } {
  const businessDate =
    typeof dateOrBusinessDateStr === 'string'
      ? dateOrBusinessDateStr
      : getBusinessDateString(dateOrBusinessDateStr, timezone);

  const startUtc = fromZonedTime(`${businessDate}T00:00:00.000`, timezone);
  const nextDateZoned = addDays(toZonedTime(startUtc, timezone), 1);
  const nextBusinessDateStr = format(nextDateZoned, 'yyyy-MM-dd');
  const endUtc = fromZonedTime(`${nextBusinessDateStr}T00:00:00.000`, timezone);

  return { startUtc, endUtc, businessDate };
}
