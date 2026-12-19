// A small in-memory limit for /api/monitoring: so many reports a minute from one address. Each server
// instance counts for itself, which is enough to stop one caller filling the route; there is no
// database or network behind it. Memory is bounded: when full, expired addresses go first, then the
// oldest.

export interface AddressLimiter {
  allow(address: string | null): boolean;
}

const UNKNOWN = 'unknown';

export function createAddressLimiter({
  limit,
  windowMs,
  mostAddresses = 1_000,
  clock = () => Date.now(),
}: {
  limit: number;
  windowMs: number;
  mostAddresses?: number;
  clock?: () => number;
}): AddressLimiter {
  // In the order each window began.
  const windows = new Map<string, { count: number; endsAt: number }>();

  function makeRoom(at: number): void {
    for (const [address, { endsAt }] of windows) if (endsAt <= at) windows.delete(address);
    while (windows.size >= mostAddresses) {
      const [oldest] = windows.keys();
      if (oldest === undefined) return;
      windows.delete(oldest);
    }
  }

  return {
    allow(address) {
      const key = address || UNKNOWN;
      const at = clock();
      const current = windows.get(key);
      if (current && current.endsAt > at) {
        current.count += 1;
        return current.count <= limit;
      }
      windows.delete(key);
      if (windows.size >= mostAddresses) makeRoom(at);
      windows.set(key, { count: 1, endsAt: at + windowMs });
      return true;
    },
  };
}
