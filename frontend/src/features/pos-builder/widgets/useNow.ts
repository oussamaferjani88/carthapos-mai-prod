import { useEffect, useState } from 'react';

/** The current time, refreshed every second, or often enough for the minute to be right. */
export function useNow(seconds: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), seconds ? 1000 : 10_000);
    return () => clearInterval(timer);
  }, [seconds]);
  return now;
}
