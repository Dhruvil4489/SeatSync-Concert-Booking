import { useEffect, useMemo, useState } from 'react';

export function useCountdown(expiresAtUtc, serverTimeUtc, createdAtUtc) {
  const clockOffsetMs = useMemo(() => {
    if (!serverTimeUtc) return 0;
    const serverMs = Date.parse(serverTimeUtc);
    if (Number.isNaN(serverMs)) return 0;
    return serverMs - Date.now();
  }, [serverTimeUtc]);

  const totalDurationSeconds = useMemo(() => {
    if (!expiresAtUtc || !createdAtUtc) return 120;
    const diff = Math.round((Date.parse(expiresAtUtc) - Date.parse(createdAtUtc)) / 1000);
    return diff > 0 ? diff : 120;
  }, [expiresAtUtc, createdAtUtc]);

  const computeRemainingMs = () => {
    if (!expiresAtUtc) return 0;
    const expiryMs = Date.parse(expiresAtUtc);
    if (Number.isNaN(expiryMs)) return 0;
    const estimatedServerNow = Date.now() + clockOffsetMs;
    return Math.max(0, expiryMs - estimatedServerNow);
  };

  const [remainingMs, setRemainingMs] = useState(computeRemainingMs);

  useEffect(() => {
    setRemainingMs(computeRemainingMs());
    const timer = setInterval(() => {
      setRemainingMs(computeRemainingMs());
    }, 250);

    return () => clearInterval(timer);
  }, [expiresAtUtc, clockOffsetMs]);

  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const formatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const progressPercent = Math.min(
    100,
    Math.max(0, (remainingMs / (totalDurationSeconds * 1000)) * 100)
  );

  return {
    remainingMs,
    remainingSeconds,
    formatted,
    progressPercent,
    isExpired: remainingMs <= 0,
  };
}
