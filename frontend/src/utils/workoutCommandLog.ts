import AsyncStorage from '@react-native-async-storage/async-storage';

export type WorkoutCommandType = 'create_session' | 'set_log' | 'exercise_event' | 'transition' | 'complete_session';
export type WorkoutCommandState = 'pending' | 'blocked';

export interface WorkoutCommand {
  sequence: number;
  localSessionId: string;
  type: WorkoutCommandType;
  clientRequestId: string;
  payload: Record<string, any>;
  createdAt: string;
  state: WorkoutCommandState;
  attempts: number;
  lastError?: string;
}
export interface OfflineWorkoutSession {
  localSessionId: string;
  serverSessionId: string | null;
  createPayload: Record<string, any>;
  /** Device-restorable UI/session data; optional for legacy metadata rows. */
  localSession?: Record<string, any>;
  status: 'active' | 'paused' | 'completion_pending' | 'abandon_pending';
  createdAt: string;
}
interface WorkoutCommandStore {
  version: 1;
  ownerId: string;
  nextSequence: number;
  sessions: OfflineWorkoutSession[];
  commands: WorkoutCommand[];
}

const STORAGE_PREFIX = 'vyrn_workout_command_log_v1:';
const LEGACY_SET_KEY = 'vyrn_pending_workout_sets_v1';
const MAX_COMMANDS = 1500;
const MAX_STORE_CHARS = 1_000_000;
let writeChain: Promise<unknown> = Promise.resolve();
const keyFor = (ownerId: string) => STORAGE_PREFIX + encodeURIComponent(ownerId);

function isCommand(v: any): v is WorkoutCommand {
  return !!v && Number.isInteger(v.sequence) && v.sequence > 0
    && typeof v.localSessionId === 'string' && v.localSessionId.length > 0
    && ['create_session', 'set_log', 'exercise_event', 'transition', 'complete_session'].includes(v.type)
    && typeof v.clientRequestId === 'string' && v.clientRequestId.length > 0
    && !!v.payload && typeof v.payload === 'object'
    && typeof v.createdAt === 'string' && ['pending', 'blocked'].includes(v.state)
    && Number.isInteger(v.attempts) && v.attempts >= 0;
}
function isOfflineSession(v: any): v is OfflineWorkoutSession {
  return !!v && typeof v.localSessionId === 'string' && v.localSessionId.length > 0
    && (v.serverSessionId === null || typeof v.serverSessionId === 'string')
    && !!v.createPayload && typeof v.createPayload === 'object'
    && (v.localSession === undefined || (!!v.localSession && typeof v.localSession === 'object'))
    && ['active', 'paused', 'completion_pending', 'abandon_pending'].includes(v.status)
    && typeof v.createdAt === 'string';
}
function isStore(v: any, ownerId: string): v is WorkoutCommandStore {
  return !!v && v.version === 1 && v.ownerId === ownerId
    && Number.isInteger(v.nextSequence) && v.nextSequence > 0
    && Array.isArray(v.sessions) && v.sessions.every(isOfflineSession)
    && Array.isArray(v.commands) && v.commands.every(isCommand);
}
async function readStore(ownerId: string): Promise<WorkoutCommandStore> {
  const raw = await AsyncStorage.getItem(keyFor(ownerId));
  if (!raw) return { version: 1, ownerId, nextSequence: 1, sessions: [], commands: [] };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); }
  catch { throw new Error('The saved workout command log is unreadable. Do not clear app data; reconnect and recover the saved workout.'); }
  if (!isStore(parsed, ownerId)) {
    throw new Error('The saved workout command log is invalid or belongs to another account. It has not been changed.');
  }
  return parsed;
}
async function writeStore(store: WorkoutCommandStore): Promise<void> {
  const raw = JSON.stringify(store);
  if (raw.length > MAX_STORE_CHARS) throw new Error('The offline workout queue is full. Reconnect and sync before making more changes.');
  await AsyncStorage.setItem(keyFor(store.ownerId), raw);
}
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeChain.then(fn);
  writeChain = next.then(() => undefined, () => undefined);
  return next;
}
function queueCommand(
  store: WorkoutCommandStore, localSessionId: string, type: WorkoutCommandType,
  payload: Record<string, any>, clientRequestId: string, createdAt = new Date().toISOString(),
): WorkoutCommand {
  const existing = store.commands.find((c) => c.clientRequestId === clientRequestId);
  if (existing) {
    if (existing.localSessionId !== localSessionId || existing.type !== type
      || JSON.stringify(existing.payload) !== JSON.stringify(payload)) {
      throw new Error('This workout request ID is already queued with different details.');
    }
    return existing;
  }
  if (store.commands.length >= MAX_COMMANDS) throw new Error('The offline workout queue is full. Reconnect and sync before continuing.');
  const command: WorkoutCommand = {
    sequence: store.nextSequence++, localSessionId, type, clientRequestId,
    payload, createdAt, state: 'pending', attempts: 0,
  };
  store.commands.push(command);
  return command;
}

/** Upgrade legacy set-only outbox entries into this ordered queue before new commands are appended. */
async function migrateLegacySets(ownerId: string, localSessionId: string): Promise<void> {
  await serialize(async () => {
    const raw = await AsyncStorage.getItem(LEGACY_SET_KEY);
    if (!raw) return;
    let legacy: any;
    try { legacy = JSON.parse(raw); }
    catch { throw new Error('The previous workout set queue is unreadable. It has been preserved; do not clear app data.'); }
    if (!Array.isArray(legacy) || legacy.some((x) => !x || typeof x.sessionId !== 'string'
      || typeof x.client_request_id !== 'string' || typeof x.exercise_name !== 'string'
      || !Number.isInteger(x.set_number) || !Number.isFinite(x.weight_kg) || !Number.isInteger(x.reps))) {
      throw new Error('The previous workout set queue is invalid. It has been preserved; do not clear app data.');
    }
    const matches = legacy.filter((x) => x.sessionId === localSessionId)
      .sort((a, b) => String(a.queued_at || '').localeCompare(String(b.queued_at || '')));
    if (!matches.length) return;
    const store = await readStore(ownerId);
    if (!store.sessions.some((s) => s.localSessionId === localSessionId)) {
      store.sessions.push({
        localSessionId, serverSessionId: localSessionId, createPayload: {},
        localSession: { id: localSessionId, status: 'active', logs: [] },
        status: 'active', createdAt: matches[0].queued_at || new Date().toISOString(),
      });
    }
    for (const item of matches) {
      queueCommand(store, localSessionId, 'set_log', {
        exercise_name: item.exercise_name, set_number: item.set_number,
        weight_kg: item.weight_kg, reps: item.reps,
        ...(item.rpe !== undefined ? { rpe: item.rpe } : {}),
      }, item.client_request_id, item.queued_at || new Date().toISOString());
    }
    await writeStore(store);
    const remaining = legacy.filter((x) => x.sessionId !== localSessionId);
    if (remaining.length) await AsyncStorage.setItem(LEGACY_SET_KEY, JSON.stringify(remaining));
    else await AsyncStorage.removeItem(LEGACY_SET_KEY);
  });
}

export async function createOfflineWorkoutSession(
  ownerId: string,
  input: { localSessionId: string; createPayload: Record<string, any>; createRequestId: string; localSession: Record<string, any> },
): Promise<OfflineWorkoutSession> {
  if (!ownerId || !input.localSessionId || !input.createRequestId) throw new Error('An authenticated owner and stable session request ID are required.');
  return serialize(async () => {
    const store = await readStore(ownerId);
    const existing = store.sessions.find((s) => s.localSessionId === input.localSessionId);
    if (existing) return existing;
    const createdAt = new Date().toISOString();
    const session: OfflineWorkoutSession = {
      localSessionId: input.localSessionId, serverSessionId: null,
      createPayload: input.createPayload, localSession: input.localSession, status: 'active', createdAt,
    };
    store.sessions.push(session);
    queueCommand(store, input.localSessionId, 'create_session', input.createPayload, input.createRequestId, createdAt);
    await writeStore(store);
    return session;
  });
}
export async function enqueueWorkoutCommand(
  ownerId: string, localSessionId: string,
  type: Exclude<WorkoutCommandType, 'create_session'>,
  payload: Record<string, any>, clientRequestId: string,
): Promise<WorkoutCommand> {
  await migrateLegacySets(ownerId, localSessionId);
  return serialize(async () => {
    const store = await readStore(ownerId);
    let session = store.sessions.find((s) => s.localSessionId === localSessionId);
    if (!session && !localSessionId.startsWith('local:')) {
      session = {
        localSessionId, serverSessionId: localSessionId, createPayload: {},
        localSession: { id: localSessionId, status: 'active', logs: [] },
        status: 'active', createdAt: new Date().toISOString(),
      };
      store.sessions.push(session);
    }
    if (!session) throw new Error('This workout session is not registered in the durable offline session log.');
    const existing = store.commands.find((c) => c.clientRequestId === clientRequestId);
    if (!existing && (session.status === 'completion_pending' || session.status === 'abandon_pending')) {
      throw new Error('This workout is finishing and no new workout changes can be added.');
    }
    const command = queueCommand(store, localSessionId, type, payload, clientRequestId);
    if (type === 'complete_session') session.status = 'completion_pending';
    if (type === 'transition' && payload.action === 'abandon') session.status = 'abandon_pending';
    if (type === 'transition' && payload.action === 'pause') session.status = 'paused';
    if (type === 'transition' && payload.action === 'resume') session.status = 'active';
    await writeStore(store);
    return command;
  });
}
export async function getWorkoutCommandSessions(ownerId: string): Promise<OfflineWorkoutSession[]> {
  await writeChain; return (await readStore(ownerId)).sessions;
}
export async function getWorkoutCommandSession(ownerId: string, localSessionId: string): Promise<OfflineWorkoutSession | null> {
  await writeChain; return (await readStore(ownerId)).sessions.find((s) => s.localSessionId === localSessionId) || null;
}
export async function getPendingWorkoutCommands(ownerId: string, localSessionId?: string): Promise<WorkoutCommand[]> {
  if (localSessionId) await migrateLegacySets(ownerId, localSessionId);
  await writeChain;
  return (await readStore(ownerId)).commands
    .filter((c) => !localSessionId || c.localSessionId === localSessionId)
    .sort((a, b) => a.sequence - b.sequence);
}
export async function markWorkoutCommandAttempt(ownerId: string, requestId: string): Promise<void> {
  await serialize(async () => {
    const store = await readStore(ownerId);
    const command = store.commands.find((c) => c.clientRequestId === requestId);
    if (command) { command.attempts += 1; command.state = 'pending'; delete command.lastError; }
    await writeStore(store);
  });
}
export async function blockWorkoutCommand(ownerId: string, requestId: string, message: string): Promise<void> {
  await serialize(async () => {
    const store = await readStore(ownerId);
    const command = store.commands.find((c) => c.clientRequestId === requestId);
    if (command) { command.state = 'blocked'; command.lastError = message; }
    await writeStore(store);
  });
}
/** Explicit user retry clears the first blocked command without changing its payload or request ID. */
export async function retryBlockedWorkoutCommand(ownerId: string, localSessionId: string): Promise<boolean> {
  return serialize(async () => {
    const store = await readStore(ownerId);
    const command = store.commands
      .filter((item) => item.localSessionId === localSessionId && item.state === 'blocked')
      .sort((a, b) => a.sequence - b.sequence)[0];
    if (!command) return false;
    command.state = 'pending';
    delete command.lastError;
    await writeStore(store);
    return true;
  });
}

export async function acknowledgeWorkoutCommand(ownerId: string, localSessionId: string, requestId: string): Promise<void> {
  await serialize(async () => {
    const store = await readStore(ownerId);
    store.commands = store.commands.filter((c) => !(c.localSessionId === localSessionId && c.clientRequestId === requestId));
    await writeStore(store);
  });
}
export async function resolveWorkoutSessionId(ownerId: string, localSessionId: string, serverSessionId: string): Promise<void> {
  await serialize(async () => {
    const store = await readStore(ownerId);
    const session = store.sessions.find((s) => s.localSessionId === localSessionId);
    if (!session) throw new Error('The offline workout session could not be found.');
    if (session.serverSessionId && session.serverSessionId !== serverSessionId) {
      throw new Error('The server returned a different ID for an already-resolved workout session.');
    }
    session.serverSessionId = serverSessionId;
    await writeStore(store);
  });
}
export async function setWorkoutCommandSessionStatus(
  ownerId: string, localSessionId: string, status: OfflineWorkoutSession['status'],
): Promise<void> {
  await serialize(async () => {
    const store = await readStore(ownerId);
    const session = store.sessions.find((s) => s.localSessionId === localSessionId);
    if (session) session.status = status;
    await writeStore(store);
  });
}
export async function clearWorkoutCommandSession(ownerId: string, localSessionId: string): Promise<void> {
  await serialize(async () => {
    const store = await readStore(ownerId);
    store.sessions = store.sessions.filter((s) => s.localSessionId !== localSessionId);
    store.commands = store.commands.filter((c) => c.localSessionId !== localSessionId);
    await writeStore(store);
  });
}
export async function getPendingWorkoutCommandCount(ownerId: string, localSessionId: string): Promise<number> {
  return (await getPendingWorkoutCommands(ownerId, localSessionId)).length;
}
