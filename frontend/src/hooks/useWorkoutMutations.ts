// VYRN — durable, ordered workout command synchronization.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { workoutApi } from '../utils/api';
import { actions } from '../store';
import { qk } from '../lib/queryKeys';
import {
  acknowledgeWorkoutCommand, blockWorkoutCommand, clearWorkoutCommandSession,
  enqueueWorkoutCommand, getPendingWorkoutCommands, getWorkoutCommandSession,
  markWorkoutCommandAttempt, resolveWorkoutSessionId, setWorkoutCommandSessionStatus,
} from '../utils/workoutCommandLog';
import { clearActiveWorkoutSnapshot } from '../utils/workoutSessionCache';

export type PendingSyncResult = {
  synced: number; remaining: number; blocked: boolean; status?: number; errorMessage?: string;
  serverSessionId?: string; completed?: boolean; completionSummary?: any; abandoned?: boolean;
};
function getHttpStatus(error: any): number | undefined {
  const status = Number(error?.response?.status);
  return Number.isInteger(status) && status >= 400 ? status : undefined;
}
function isPermanentClientError(status?: number): boolean {
  return status !== undefined && status >= 400 && status < 500 && ![408, 425, 429].includes(status);
}
function getApiErrorMessage(error: any): string {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const messages = detail.map((item) => typeof item?.msg === 'string' ? item.msg : null).filter(Boolean);
    if (messages.length) return messages.join('; ');
  }
  const message = error?.response?.data?.message || error?.message;
  return typeof message === 'string' && message.trim() ? message : 'The workout change is waiting to sync.';
}

const pendingSyncs = new Map<string, Promise<PendingSyncResult>>();
async function performWorkoutCommandSync(ownerId: string, localSessionId: string): Promise<PendingSyncResult> {
  const session = await getWorkoutCommandSession(ownerId, localSessionId);
  if (!session) throw new Error('The offline workout session could not be found.');
  let serverSessionId = session.serverSessionId || undefined;
  let synced = 0, blocked = false, status: number | undefined, errorMessage: string | undefined;
  let completed = false, completionSummary: any, abandoned = false;

  const commands = await getPendingWorkoutCommands(ownerId, localSessionId);
  for (const command of commands) {
    if (command.state === 'blocked') {
      blocked = true;
      errorMessage = command.lastError || 'An earlier workout command needs attention before later changes can sync.';
      break;
    }
    await markWorkoutCommandAttempt(ownerId, command.clientRequestId);
    try {
      switch (command.type) {
        case 'create_session': {
          const response = await workoutApi.createSession({
            ...command.payload, client_request_id: command.clientRequestId,
          });
          const created = response.data;
          if (!created?.id) throw new Error('The server did not return the created workout session ID.');
          serverSessionId = String(created.id);
          await resolveWorkoutSessionId(ownerId, localSessionId, serverSessionId);
          actions.remapActiveSessionId(localSessionId, serverSessionId, created);
          break;
        }
        case 'set_log': {
          if (!serverSessionId) throw new Error('The session must be created before its sets can sync.');
          const response = await workoutApi.logSet(serverSessionId, {
            ...command.payload, client_request_id: command.clientRequestId,
          });
          actions.replaceLogInSession(
            { ...command.payload, client_request_id: command.clientRequestId },
            response.data,
            serverSessionId,
          );
          break;
        }
        case 'exercise_event': {
          if (!serverSessionId) throw new Error('The session must be created before exercise changes can sync.');
          const event = command.payload as {
            action: 'skip' | 'replace';
            exercise_name: string;
            replacement_exercise?: string;
            reason?: string;
          };
          await workoutApi.recordExerciseEvent(serverSessionId, {
            ...event,
            client_request_id: command.clientRequestId,
          });
          break;
        }
        case 'transition': {
          if (!serverSessionId) throw new Error('The session must be created before its state can sync.');
          const response = await workoutApi.transitionSession(
            serverSessionId, command.payload.action, command.clientRequestId,
          );
          const current = actions.getActiveSession();
          if (current?.id === serverSessionId) actions.setActiveSession({ ...current, ...response.data });
          break;
        }
        case 'complete_session': {
          if (!serverSessionId) throw new Error('The session must be created before it can finish.');
          const response = await workoutApi.completeSession(serverSessionId, command.payload);
          completionSummary = response.data;
          completed = true;
          break;
        }
      }
      await acknowledgeWorkoutCommand(ownerId, localSessionId, command.clientRequestId);
      synced += 1;

      if (command.type === 'transition' && command.payload.action === 'abandon') {
        abandoned = true;
        await clearWorkoutCommandSession(ownerId, localSessionId);
        await clearActiveWorkoutSnapshot(ownerId, localSessionId).catch(() => undefined);
        if (serverSessionId !== localSessionId) await clearActiveWorkoutSnapshot(ownerId, serverSessionId!).catch(() => undefined);
        const current = actions.getActiveSession();
        if (current?.id === localSessionId || current?.id === serverSessionId) actions.setActiveSession(null);
        break;
      }
      if (command.type === 'complete_session') {
        await clearWorkoutCommandSession(ownerId, localSessionId);
        await clearActiveWorkoutSnapshot(ownerId, localSessionId).catch(() => undefined);
        if (serverSessionId !== localSessionId) await clearActiveWorkoutSnapshot(ownerId, serverSessionId!).catch(() => undefined);
        const current = actions.getActiveSession();
        if (current?.id === localSessionId || current?.id === serverSessionId) actions.setActiveSession(null);
        break;
      }
    } catch (error: any) {
      status = getHttpStatus(error);
      errorMessage = getApiErrorMessage(error);
      blocked = isPermanentClientError(status);
      if (blocked) await blockWorkoutCommand(ownerId, command.clientRequestId, errorMessage);
      break;
    }
  }
  const remaining = (await getPendingWorkoutCommands(ownerId, localSessionId)).length;
  if (!remaining && !completed && !abandoned) {
    const latest = await getWorkoutCommandSession(ownerId, localSessionId);
    if (latest) await setWorkoutCommandSessionStatus(ownerId, localSessionId, latest.status);
  }
  return {
    synced, remaining, blocked,
    ...(status !== undefined ? { status } : {}),
    ...(errorMessage ? { errorMessage } : {}),
    ...(serverSessionId ? { serverSessionId } : {}),
    ...(completed ? { completed, completionSummary } : {}),
    ...(abandoned ? { abandoned } : {}),
  };
}

export function syncPendingWorkoutSets(ownerId: string, localSessionId: string): Promise<PendingSyncResult> {
  const key = ownerId + ':' + localSessionId;
  const existing = pendingSyncs.get(key);
  if (existing) return existing;
  const operation = performWorkoutCommandSync(ownerId, localSessionId).finally(() => {
    if (pendingSyncs.get(key) === operation) pendingSyncs.delete(key);
  });
  pendingSyncs.set(key, operation);
  return operation;
}

export interface SetLogInput {
  ownerId: string; sessionId: string; exercise_name: string; set_number: number;
  weight_kg: number; reps: number; rpe?: number; client_request_id: string;
}
export function useLogSet() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (log: SetLogInput) => {
      const result = await syncPendingWorkoutSets(log.ownerId, log.sessionId);
      return {
        optimistic: log, pending: result.remaining > 0, blocked: result.blocked,
        status: result.status, errorMessage: result.errorMessage,
      };
    },
    onMutate: async (log) => {
      const { ownerId, sessionId, ...payload } = log;
      await enqueueWorkoutCommand(ownerId, sessionId, 'set_log', {
        exercise_name: payload.exercise_name, set_number: payload.set_number,
        weight_kg: payload.weight_kg, reps: payload.reps,
        ...(payload.rpe !== undefined ? { rpe: payload.rpe } : {}),
      }, payload.client_request_id);
      actions.addLogToSession({
        exercise_name: payload.exercise_name, set_number: payload.set_number,
        weight_kg: payload.weight_kg, reps: payload.reps,
        rpe: payload.rpe ?? 8, client_request_id: payload.client_request_id,
      });
      return { loggedData: payload, sessionId };
    },
    onError: (_error, _log, context) => {
      actions.removeLogFromSession(context?.loggedData, context?.sessionId);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: qk.analytics.weeklyStats() });
      queryClient.invalidateQueries({ queryKey: qk.analytics.all });
    },
  });
}
export interface WorkoutFeedbackInput {
  mood?: 'great' | 'good' | 'okay' | 'bad';
  session_effort?: number;
  energy_level?: number;
  pain_status?: 'none' | 'mild' | 'sharp' | 'worsening';
  pain_notes?: string;
  session_notes?: string;
}
export function useCompleteSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sessionId, feedback }: { sessionId: string; feedback?: WorkoutFeedbackInput }) =>
      workoutApi.completeSession(sessionId, feedback),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.dashboard.all });
      queryClient.invalidateQueries({ queryKey: qk.analytics.all });
      queryClient.invalidateQueries({ queryKey: qk.workout.all });
      queryClient.invalidateQueries({ queryKey: qk.rewards.all });
      queryClient.invalidateQueries({ queryKey: qk.habits.all });
    },
  });
}
