import { useEffect, useState } from 'react';
import { formatScanDate } from '../../utils/format-scan-date';

const minute = 60_000;
const day = 24 * 60;

function relativeTime(elapsed: number) {
  const minutes = Math.floor(Math.abs(elapsed) / minute);
  if (minutes === 0) return 'just now';
  const days = Math.floor(minutes / day);
  let duration;
  if (days >= 365) duration = `${Math.floor(days / 365)} yr`;
  else if (days >= 30) duration = `${Math.floor(days / 30)} mo`;
  else if (days >= 7) duration = `${Math.floor(days / 7)} wk`;
  else if (days > 0) duration = `${days} day${days === 1 ? '' : 's'}`;
  else if (minutes >= 60) duration = `${Math.floor(minutes / 60)} hr`;
  else duration = `${minutes} min`;
  return elapsed < 0 ? `in ${duration}` : `${duration} ago`;
}

export function RelativeTime({ value }: { value: string | null }) {
  const timestamp = value ? Date.parse(value) : NaN;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!Number.isFinite(timestamp)) return;
    let timer: number;
    function refresh() {
      const current = Date.now();
      setNow(current);
      const elapsed = current - timestamp;
      const delay = elapsed < 0 ? (-elapsed % minute) + 1 : minute - (elapsed % minute);
      timer = window.setTimeout(refresh, delay);
    }
    refresh();
    return () => window.clearTimeout(timer);
  }, [timestamp]);

  if (!value || !Number.isFinite(timestamp)) return <>Unknown date</>;
  return (
    <time dateTime={value} title={formatScanDate(value)}>
      {relativeTime(now - timestamp)}
    </time>
  );
}
