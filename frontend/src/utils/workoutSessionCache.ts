import AsyncStorage from '@react-native-async-storage/async-storage';

export interface ActiveWorkoutSnapshot {
  version: 1;
  ownerId: string;
  session: Record<string, any> & { id: string; logs?: any[] };
  exercises: any[];
  activeIdx: number;
  isSessionPaused: boolean;
  // Optional for backward compatibility with snapshots written before timer persistence.
  restStartedAt?: number | null;
  restTotal?: number;
  savedAt: string;
}

type SnapshotInput = Pick<ActiveWorkoutSnapshot, 'session' | 'exercises' | 'activeIdx' | 'isSessionPaused'> & Partial<Pick<ActiveWorkoutSnapshot, 'restStartedAt' | 'restTotal'>>;

const STORAGE_KEY_PREFIX = 'vyrn_active_workout_snapshot_v1:';

function storageKey(ownerId: string): string {
  return STORAGE_KEY_PREFIX + encodeURIComponent(ownerId);
}
const MAX_SNAPSHOT_CHARS = 250_000;
let writeChain: Promise<unknown> = Promise.resolve();

function isSnapshot(value: unknown): value is ActiveWorkoutSnapshot {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, any>;
  return item.version === 1
    && typeof item.ownerId === 'string'
    && item.ownerId.length > 0
    && item.session
    && typeof item.session === 'object'
    && typeof item.session.id === 'string'
    && item.session.id.length > 0
    && Array.isArray(item.exercises)
    && Number.isInteger(item.activeIdx)
    && item.activeIdx >= 0
    && typeof item.isSessionPaused === 'boolean'
    && (item.restStartedAt === undefined || item.restStartedAt === null || (typeof item.restStartedAt === 'number' && Number.isFinite(item.restStartedAt) && item.restStartedAt >= 0))
    && (item.restTotal === undefined || (typeof item.restTotal === 'number' && Number.isInteger(item.restTotal) && item.restTotal >= 1 && item.restTotal <= 3600))
    && typeof item.savedAt === 'string';
}

function enqueueWrite<T>(operation: () => Promise<T>): Promise<T> {
  const next = writeChain.then(operation);
  writeChain = next.then(() => undefined, () => undefined);
  return next;
}

async function readStoredSnapshot(ownerId: string): Promise<ActiveWorkoutSnapshot | null> {
  const raw = await AsyncStorage.getItem(storageKey(ownerId));
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('The saved workout snapshot is unreadable. Do not clear app data; reconnect and recover the server session.');
  }
  if (!isSnapshot(parsed)) {
    throw new Error('The saved workout snapshot is invalid. Do not clear app data; reconnect and recover the server session.');
  }
  return parsed;
}

export async function getActiveWorkoutSnapshot(ownerId: string): Promise<ActiveWorkoutSnapshot | null> {
  await writeChain;
  const snapshot = await readStoredSnapshot(ownerId);
  if (!snapshot || snapshot.ownerId !== ownerId) return null;
  return snapshot;
}

export function saveActiveWorkoutSnapshot(ownerId: string, input: SnapshotInput): Promise<void> {
  return enqueueWrite(async () => {
    if (!ownerId || !input.session?.id) {
      throw new Error('Only an authenticated workout session with a durable local identity can be cached.');
    }
    // Preserve unreadable snapshots rather than overwriting a potentially
    // recoverable workout after a storage/JSON failure.
    const existing = await readStoredSnapshot(ownerId);
    if (existing && existing.ownerId !== ownerId) {
      throw new Error('The saved workout snapshot owner does not match this account.');
    }
    const snapshot: ActiveWorkoutSnapshot = {
      version: 1,
      ownerId,
      session: input.session,
      exercises: input.exercises,
      activeIdx: Math.max(0, Math.floor(input.activeIdx)),
      isSessionPaused: input.isSessionPaused,
      restStartedAt: input.restStartedAt ?? null,
      restTotal: Number.isInteger(input.restTotal) && Number(input.restTotal) >= 1 && Number(input.restTotal) <= 3600
        ? Number(input.restTotal)
        : 90,
      savedAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(snapshot);
    if (serialized.length > MAX_SNAPSHOT_CHARS) {
      throw new Error('The active workout is too large to cache safely on this device.');
    }
    await AsyncStorage.setItem(storageKey(ownerId), serialized);
  });
}

export function clearActiveWorkoutSnapshot(ownerId: string, sessionId: string): Promise<void> {
  return enqueueWrite(async () => {
    const snapshot = await readStoredSnapshot(ownerId);
    if (!snapshot || snapshot.ownerId !== ownerId || snapshot.session.id !== sessionId) return;
    await AsyncStorage.removeItem(storageKey(ownerId));
  });
}
