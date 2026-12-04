import axios from 'axios';
import { router } from 'expo-router';
import { Platform } from 'react-native';
import { storage } from './storage';
import { clearAuthData } from './auth';
import { API_BASE } from './config';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

// Use storage wrapper instead of SecureStore directly.
//
// CRITICAL: this key must match exactly what store/index.ts's setAuth()
// writes to ('vyrn_token'/'vyrn_user'), since that's the only
// place a token is ever stored. This file previously read/deleted
// 'fitai_token'/'fitai_user' — a key that nothing in the app ever wrote
// to — meaning storage.getItem() below always returned null, the
// Authorization header was never attached to any outgoing request, and
// every authenticated endpoint failed with 401 "Not authenticated"
// regardless of whether the user had just registered, just logged in, or
// had been using the app for days. Login/onboarding still appeared to
// "work" because the navigation guards in app/index.tsx and
// app/(tabs)/_layout.tsx correctly checked 'vyrn_token' — only the
// actual API calls were broken.
api.interceptors.request.use(async (config) => {
  const token = await storage.getItem('vyrn_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Single source of truth for "the session is no longer valid." Without
// this, every screen had to handle 401s on its own — which is how you end
// up with the login screen getting pushed on top of the tab navigator
// instead of replacing it, leaving the tab bar visible underneath.
let isRedirectingToLogin = false;

// Login, registration, OAuth hand-offs and password-reset requests are
// public authentication endpoints. A 401 from one of these requests is a
// credentials/provider/recovery error — it is NOT an expired VYRN session.
// Do not clear a previously signed-in session or redirect while an auth form
// is handling its own response.
function isPublicAuthRequest(url?: string): boolean {
  const normalized = (url || '').split('?')[0].replace(/\/+$/, '');
  return [
    '/auth/login',
    '/auth/register',
    '/auth/oauth/start',
    '/auth/oauth/exchange',
    '/auth/password/reset/request',
    '/auth/password/reset/complete',
  ].some((endpoint) => normalized.endsWith(endpoint));
}

// A 401 is not automatically an expired VYRN session. Only clear the device
// session when FastAPI reports a bearer-token failure, not a resource-level
// authorization rejection from an individual endpoint.
function isInvalidSessionResponse(error: any): boolean {
  if (error?.response?.status !== 401) return false;
  const detail = error?.response?.data?.detail;
  if (typeof detail !== 'string') return false;
  const normalized = detail.trim().toLowerCase();
  return (
    normalized.includes('orphaned_session')
    || normalized.includes('invalid or expired token')
    || normalized.includes('not authenticated')
    || normalized.includes('could not validate credentials')
  );
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (
      isInvalidSessionResponse(error)
      && !isPublicAuthRequest(error?.config?.url)
      && !isRedirectingToLogin
    ) {
      // Log the actual server-provided reason before wiping the token, so
      // a forced logout during normal use (e.g. mid-chat) is diagnosable
      // instead of just "it logged me out for no reason." Common causes:
      // ORPHANED_SESSION (the account behind this token no longer exists —
      // e.g. deleted from Supabase Auth while the app still held an old
      // token), "Invalid or expired token" (JWT signature mismatch — most
      // often because the backend's SECRET_KEY changed, which invalidates
      // every previously-issued token at once), or a genuinely expired
      // token (default lifetime is 30 days).
      const reason = error?.response?.data?.detail || '(no detail returned)';
      if (__DEV__) {
        console.warn(`[Auth] Forced logout — server returned 401: ${reason}`);
      }
      isRedirectingToLogin = true;
      await clearAuthData();
      router.replace('/login');
      // Reset the guard on the next tick so a later, legitimate 401
      // (e.g. after a fresh login that itself expires) isn't ignored.
      setTimeout(() => { isRedirectingToLogin = false; }, 1000);
    }
    return Promise.reject(error);
  }
);

// Classifies an axios/network error into a user-facing message and a
// machine-checkable kind, so screens stop collapsing every possible
// failure (no network, wrong API URL, server 500, auth expiry, validation
// error) into one indistinguishable "Connection error" string. Screens
// should prefer this over writing their own ad-hoc err?.response?.status
// checks, so error handling stays consistent across the app.
export type ApiErrorKind = 'network' | 'timeout' | 'auth' | 'server' | 'client' | 'unknown';

export function describeApiError(err: any): { kind: ApiErrorKind; message: string } {
  if (err?.code === 'ECONNABORTED') {
    return {
      kind: 'timeout',
      message: 'The request took too long. The server may be slow or unreachable — please try again.',
    };
  }
  if (!err?.response) {
    // axios sets no `response` when the request never reached a server at
    // all — wrong host/port, device has no network, or CORS rejection.
    return {
      kind: 'network',
      message: `Can't reach the server at ${API_BASE}. Check your network connection and that the backend is running and reachable from this device.`,
    };
  }
  const status = err.response.status;
  if (status === 401) {
    const detail = err.response.data?.detail;
    const detailText = typeof detail === 'string' ? detail.trim() : '';
    const sessionInvalid = isInvalidSessionResponse(err);
    return {
      kind: 'auth',
      message: sessionInvalid
        ? detailText.toLowerCase().includes('orphaned_session')
          ? 'This saved session no longer matches an active account. Please sign in again.'
          : 'Your session is no longer valid. Please sign in again.'
        : detailText || 'This action is not authorized for your account. Please try again.',
    };
  }
  if (status >= 500) {
    return {
      kind: 'server',
      message: err.response.data?.detail || 'The server hit an error processing this request. Please try again shortly.',
    };
  }
  if (status >= 400) {
    return {
      kind: 'client',
      message: err.response.data?.detail || 'That request could not be completed. Please check your input and try again.',
    };
  }
  return { kind: 'unknown', message: 'Something unexpected happened. Please try again.' };
}

export const authApi = {
  // Auth can be the first request after a sleeping Render instance wakes up.
  // Give signup enough time to receive the email-confirmation response.
  register: (data: { email: string; password: string; full_name: string }) =>
    api.post('/auth/register', data, { timeout: 90000 }),
  login: (data: { email: string; password: string }) =>
    api.post('/auth/login', data, { timeout: 60000 }),
  oauthStart: (provider: 'google') =>
    api.post('/auth/oauth/start', { provider }, { timeout: 60000 }),
  oauthExchange: (data: { flow_id: string; client_nonce: string; callback_url: string }) =>
    api.post('/auth/oauth/exchange', data, { timeout: 60000 }),
  requestPasswordReset: (email: string) =>
    api.post('/auth/password/reset/request', { email }, { timeout: 60000 }),
  updatePassword: (new_password: string) =>
    api.post('/auth/password/reset/complete', { new_password }, { timeout: 60000 }),
};

export const profileApi = {
  getMe: () => api.get('/profile/me'),
  updateMe: (data: any) => api.put('/profile/me', data),
  onboard: (data: any) => api.post('/profile/onboard', data),
  saveOnboardingDraft: (data: any) => api.patch('/profile/onboard/draft', data),
  // Live check backing the identity screen's "✓ Available" indicator.
  // Debounce the caller side — this fires one request per call.
  checkUsername: (username: string) =>
    api.get('/profile/username-available', { params: { username } }),
  addInjury: (data: any) => api.post('/profile/injuries', data),
  deleteInjury: (id: string) => api.delete(`/profile/injuries/${id}`),
  upsertPR: (data: any) => api.post('/profile/prs', data),
  getPRs: () => api.get('/profile/prs'),
  uploadAvatar: async (uri: string, mimeType: string) => {
    const form = new FormData();
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const filename = `avatar.${ext}`;

    if (Platform.OS === 'web') {
      // On web, `uri` is a blob:/data: URL string from expo-image-picker,
      // not a native file path. The DOM's real FormData.append() requires
      // an actual Blob/File object — appending a plain {uri, name, type}
      // object here gets silently coerced to the string "[object Object]"
      // as a text field, not a file part. FastAPI's UploadFile then sees a
      // field with no filename/content-type and rejects it with 422
      // Unprocessable Entity on every single upload. We have to resolve
      // the blob URL to real bytes first and append that.
      const blob = await (await fetch(uri)).blob();
      form.append('file', blob, filename);
    } else {
      // React Native's FormData polyfill (iOS/Android) DOES accept this
      // {uri, name, type} shape and turns it into a real multipart file
      // part — this is not a bug on native, only on web.
      form.append('file', {
        uri,
        name: filename,
        type: mimeType,
      } as any);
    }

    // IMPORTANT: do NOT set Content-Type here. Both RN's networking layer
    // and the browser need to generate the multipart boundary themselves
    // (e.g. "multipart/form-data; boundary=..."). Setting a bare
    // 'multipart/form-data' header with no boundary makes the server
    // unable to parse the body into parts at all — FastAPI then sees no
    // 'file' field and returns 422 regardless of the image being valid.
    return api.post('/profile/avatar', form, {
      headers: { 'Content-Type': undefined },
    });
  },
};

export const coachApi = {
  chat: (content: string, session_id?: string) => {
    let timezone = 'UTC';
    try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { /* keep UTC */ }
    return api.post('/coach/chat', { content, session_id, timezone });
  },
  getHistory: (limit = 20, sessionId?: string) =>
    api.get('/coach/history', {
      params: { limit, ...(sessionId ? { session_id: sessionId } : {}) },
    }),
  regenerateWorkout: () => api.post('/coach/regenerate-workout'),
  // Coach Memory panel — real profile/injury/freeform-memory data the
  // coach actually uses on every turn (see GET /coach/memory docstring).
  getMemory: () => api.get('/coach/memory'),
  // Chronological feed of PRs, AI decisions, and program rewrites.
  getTimeline: (limit = 15) => api.get('/coach/coach-timeline', { params: { limit } }),
};

export const workoutApi = {
  createSession: (data: any) => api.post('/workouts/sessions', data, {
    params: { timezone_name: getLocalTimezoneName() },
  }),
  getSessions: (limit = 10) => api.get(`/workouts/sessions?limit=${limit}`),
  getSessionExerciseEvents: (id: string) => api.get(`/workouts/sessions/${id}/exercise-events`),
  getExerciseDetails: (exercise: string) => api.get('/workouts/exercise-details', { params: { exercise } }),
  getExercisePerformance: (exercise: string, targetReps = '8-12', targetLoadKg?: number) =>
    api.get('/workouts/exercise-performance', {
      params: {
        exercise,
        target_reps: targetReps,
        ...(targetLoadKg !== undefined ? { target_load_kg: targetLoadKg } : {}),
      },
    }),
  recordExerciseEvent: (id: string, data: {
    action: 'skip' | 'replace';
    exercise_name: string;
    replacement_exercise?: string;
    client_request_id: string;
    reason?: string;
  }) => api.post(`/workouts/sessions/${id}/exercise-events`, data),
  completeSession: (id: string, feedback?: {
    cns_fatigue_after?: number;
    session_notes?: string;
    mood?: string;
    session_effort?: number;
    energy_level?: number;
    pain_status?: 'none' | 'mild' | 'sharp' | 'worsening';
    pain_notes?: string;
  } | number, legacyMood?: string) => {
    const body = typeof feedback === 'number'
      ? { cns_fatigue_after: feedback, ...(legacyMood ? { mood: legacyMood } : {}) }
      : (feedback || {});
    return api.patch(`/workouts/sessions/${id}/complete`, body, {
      params: { timezone_name: getLocalTimezoneName() },
    });
  },
  transitionSession: (id: string, action: 'pause' | 'resume' | 'abandon', client_request_id?: string) =>
    api.patch(`/workouts/sessions/${id}/state`, { action, ...(client_request_id ? { client_request_id } : {}) }),
  logSet: (sessionId: string, data: any) =>
    api.post(`/workouts/sessions/${sessionId}/logs`, data),
  getSessionLogs: (sessionId: string) =>
    api.get(`/workouts/sessions/${sessionId}/logs`),
  getStrengthProgression: (exercise: string, weeks = 8) =>
    api.get('/workouts/strength-progression', {
      params: { exercise, weeks, timezone_name: getLocalTimezoneName() },
    }),
  getHistory: (limit = 20, offset = 0) =>
    api.get('/workouts/history', { params: { limit, offset } }),
  getSessionDetail: (sessionId: string) =>
    api.get(`/workouts/sessions/${sessionId}/detail`),
};

export const trainingPlanApi = {
  getActive: () => api.get('/training-plans/active'),
  getVersions: (planId: string, limit = 20) =>
    api.get(`/training-plans/${planId}/versions`, { params: { limit } }),
  createDraft: (data: any) => api.post('/training-plans/drafts', data),
  updateDraft: (planId: string, versionId: string, data: any) =>
    api.patch(`/training-plans/${planId}/versions/${versionId}`, data),
  approveVersion: (planId: string, versionId: string) =>
    api.post(`/training-plans/${planId}/versions/${versionId}/approve`),
  rejectVersion: (planId: string, versionId: string) =>
    api.post(`/training-plans/${planId}/versions/${versionId}/reject`),
  rollbackVersion: (planId: string, versionId: string) =>
    api.post(`/training-plans/${planId}/versions/${versionId}/rollback`),
};

export const progressApi = {
  logMetrics: (data: any) => api.post('/progress/metrics', data),
  getMetrics: (limit = 30) => api.get(`/progress/metrics?limit=${limit}`),
  // Same score/headline shown on the dashboard's ConsistencyScoreCard —
  // exposed standalone so the Progress tab can show it too without drift.
  getConsistency: () => api.get('/progress/consistency'),
  logNutrition: (data: any) => api.post('/nutrition/log', data, { params: { timezone_name: getLocalTimezoneName() } }),
  getNutritionTargets: (is_training_day?: boolean) =>
    api.get('/nutrition/targets', {
      params: { timezone_name: getLocalTimezoneName(), ...(is_training_day === undefined ? {} : { is_training_day }) },
    }),
  getNutritionHistory: (limit = 30) =>
    api.get(`/nutrition/history?limit=${limit}`),
};

// Was entirely missing — the backend has had a working FatSecret-backed
// /api/nutrition/search, /quick-log, and /today since this file was last
// touched, but nothing in the frontend could ever call them. Any nutrition
// search UI built against `progressApi`/`nutritionApi` calls that didn't
// exist would throw a plain JS TypeError ("X is not a function") at the
// moment the search input changed — in dev that crashes straight to the
// red error screen, which matches "the app crashes while searching."
export const nutritionApi = {
  // q must be >=2 chars — the backend 400s otherwise. Debounce the caller
  // side; this function itself does no debouncing.
  searchFood: (q: string, maxResults = 8) =>
    api.get('/nutrition/search', { params: { q, max_results: maxResults } }),

  // User-confirmed AI estimate for foods/portions missing from the database.
  estimateFood: (data: { food_name: string; portion: string; preparation?: string }) =>
    api.post('/nutrition/estimate', data),

  // Remaining meals for today, based on live macro gaps, saved food
  // preferences and the user's local time.
  getMealPlan: (isTrainingDay?: boolean, localHour = new Date().getHours()) =>
    api.get('/nutrition/meal-plan', {
      params: {
        local_hour: localHour,
        timezone_name: getLocalTimezoneName(),
        ...(isTrainingDay === undefined ? {} : { is_training_day: isTrainingDay }),
      },
    }),

  // Smart Grocery — weekly shopping quantities from the real weekly protein target.
  getGroceryList: () => api.get('/nutrition/grocery-list', { params: { timezone_name: getLocalTimezoneName() } }),

  // One-tap log: backend fetches the exact macros for `food_id` itself and
  // scales them to `grams`, so the frontend never has to carry/compute
  // macro numbers for a search result.
  quickLog: (food_id: string, grams: number, meal_name?: string) =>
    api.post('/nutrition/quick-log', null, {
      params: { food_id, grams, meal_name, timezone_name: getLocalTimezoneName() },
    }),

  // Single-call "today" dashboard: consumed + targets + remaining + % for
  // every macro, plus today's logged meals — avoids re-deriving any of
  // this client-side from /targets + /history separately.
  getToday: (is_training_day?: boolean) =>
    api.get('/nutrition/today', {
      params: { timezone_name: getLocalTimezoneName(), ...(is_training_day === undefined ? {} : { is_training_day }) },
    }),

  updateLog: (entryId: string, data: Record<string, unknown>) =>
    api.patch(`/nutrition/log/${entryId}`, data, { params: { timezone_name: getLocalTimezoneName() } }),

  deleteLog: (entryId: string) =>
    api.delete(`/nutrition/log/${entryId}`, { params: { timezone_name: getLocalTimezoneName() } }),
};

// Was previously missing entirely — DashboardScreen had no way to call
// GET /api/dashboard/summary, the one endpoint that actually assembles
// mission text, recovery score, AI recommendations, and remaining (not
// just target) calories/protein/water in a single response.
export const dashboardApi = {
  getSummary: () => api.get('/dashboard/summary', { params: { local_hour: new Date().getHours(), timezone_name: getLocalTimezoneName() } }),
};

// Mission API — richer endpoint with proactive AI brief + pattern insights
// Use this instead of dashboardApi.getSummary when you need the full
// Coach Brain output (pattern_insights, proactive_brief, reasoning_steps).
export function getLocalTimezoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const missionApi = {
  getToday: () => api.get('/mission/today', {
    params: { timezone_name: getLocalTimezoneName() },
  }),
};

export const habitApi = {
  getProfile: () => api.get('/habits', {
    params: { timezone_name: getLocalTimezoneName() },
  }),
};

export const recoveryApi = {
  getTodayCheckIn: () => api.get('/recovery/check-in/today', {
    params: { timezone_name: getLocalTimezoneName() },
  }),
  saveTodayCheckIn: (data: {
    sleep_hours?: number;
    soreness_level?: number;
    energy_level?: number;
    notes?: string;
  }) => api.put('/recovery/check-in/today', data, {
    params: { timezone_name: getLocalTimezoneName() },
  }),
};

export const simulationApi = {
  runScenario: (scenarioId: 'protein' | 'missWorkouts' | 'sleep' | 'calSurplus', weeks: number) =>
    api.post('/simulate/scenario', { scenario_id: scenarioId, weeks }),
};

export default api;
// Memory API — "What my coach knows" card, manual remember/forget
export const memoryApi = {
  getAll: () => api.get('/memory'),
  getSettings: () => api.get('/memory/settings'),
  updateSettings: (auto_memory_enabled: boolean) =>
    api.patch('/memory/settings', { auto_memory_enabled }),
  add: (fact: string, category = 'general') =>
    api.post('/memory', { fact, category }),
  delete: (factId: string) => api.delete(`/memory/${factId}`),
};

// Weekly AI Review — GET /api/review/weekly
// Monthly AI Review — GET /api/review/monthly (progress + strengths +
// weaknesses + an actual rewritten program, per the roadmap)
export const reviewApi = {
  getWeekly: (weeksAgo = 0) =>
    api.get('/review/weekly', { params: { weeks_ago: weeksAgo, timezone_name: getLocalTimezoneName() } }),
  getMonthly: (monthsAgo = 0, triggerRewrite = true) =>
    api.get('/review/monthly', { params: { months_ago: monthsAgo, trigger_rewrite: triggerRewrite, timezone_name: getLocalTimezoneName() } }),
};

// Pattern insights — already embedded in /api/mission/today as pattern_insights[]
// Proactive brief — already embedded in /api/mission/today as proactive_brief{}

// Decision History — GET /api/decisions (real persisted ai_decisions rows),
// POST /api/decisions/save (idempotent per-day), accuracy stat, outcome marking.
export const rewardsApi = {
  getSummary: () => api.get('/rewards/summary'),
};

export const decisionsApi = {
  list: (limit = 20) => api.get('/decisions/', { params: { limit } }),
  saveToday: () => api.post('/decisions/save', {}, {
    params: { timezone_name: getLocalTimezoneName() },
  }),
  setOutcome: (decisionId: string, outcome: 'correct' | 'incorrect' | 'partial', note?: string) =>
    api.post(`/decisions/${decisionId}/outcome`, { outcome, outcome_note: note }),
  getAccuracy: () => api.get('/decisions/accuracy'),
};

// Analytics — real chart data computed server-side from exercise_logs /
// workout_sessions / personal_records. No client-side mock generation.
export const analyticsApi = {
  getHeatmap: (weeks = 8) => api.get('/progress/heatmap', {
    params: { weeks, timezone_name: getLocalTimezoneName() },
  }),
  getMuscleBalance: (weeks = 4) => api.get('/progress/muscle-balance', {
    params: { weeks, timezone_name: getLocalTimezoneName() },
  }),
  getPRTimeline: (limit = 20) => api.get('/progress/pr-timeline', { params: { limit } }),
  getWeeklyStats: () => api.get('/progress/weekly-stats', {
    params: { timezone_name: getLocalTimezoneName() },
  }),
  getMuscleRecovery: () => api.get('/progress/muscle-recovery', {
    params: { timezone_name: getLocalTimezoneName() },
  }),
};

// Body Weight — dedicated weight-only read/write over progress_metrics.
export const bodyWeightApi = {
  log: (weight_kg: number, recorded_date?: string, notes?: string) =>
    api.post('/bodyweight/log', { weight_kg, recorded_date, notes }, { params: { timezone_name: getLocalTimezoneName() } }),
  getHistory: (days = 90) => api.get('/bodyweight/history', { params: { days, timezone_name: getLocalTimezoneName() } }),
  deleteEntry: (entryId: string) => api.delete(`/bodyweight/${entryId}`),
};

// Notifications — intelligent, data-grounded notification center.
export const notificationsApi = {
  list: (limit = 20) => api.get('/notifications/', { params: { limit } }),
  generate: () => api.post('/notifications/generate', {}, {
    params: { timezone_name: getLocalTimezoneName() },
  }),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.post('/notifications/read-all'),
  // Device push delivery — registerPushToken is what turns a generated
  // notification row into an actual push while the app is closed.
  registerPushToken: (token: string, platform?: string) =>
    api.post('/notifications/push-token', { token, platform }),
  unregisterPushToken: (token: string) =>
    api.delete('/notifications/push-token', { data: { token } }),
  getPreferences: () => api.get('/notifications/preferences'),
  updatePreferences: (data: Record<string, boolean | string>) =>
    api.patch('/notifications/preferences', data),
  getWellnessPreferences: () => api.get('/notifications/wellness-preferences'),
  updateWellnessPreferences: (data: Record<string, boolean | string | null>) =>
    api.patch('/notifications/wellness-preferences', data),
};

// Workout History — Hevy/Strong-style session history + full set detail.
export const workoutHistoryApi = {
  list: (limit = 20, offset = 0) =>
    api.get('/workouts/history', { params: { limit, offset } }),
  getDetail: (sessionId: string) =>
    api.get(`/workouts/sessions/${sessionId}/detail`),
};

// Program Evolution — version history + on-demand adaptive rewrite.
export const programApi = {
  getVersions: (limit = 10) => api.get('/program/versions', { params: { limit } }),
  getLatest: () => api.get('/program/latest'),
  triggerRewrite: () => api.post('/program/rewrite'),
  proposeRewrite: () => api.post('/program/propose-rewrite'),
};

// Admin — manual trigger for the nightly background job suite (pattern
// detection, memory cleanup, weekly review, morning brief, notifications).
export const adminApi = {
  runJobsNow: () => api.post('/admin/run-jobs-now'),
};

/** Challenges and the self-guided event calendar. Progress is server-derived. */
export const communityApi = {
  getFeed: () => api.get('/community'),
  join: (itemType: 'challenge' | 'event', itemKey: string) =>
    api.post(`/community/${itemType}/${encodeURIComponent(itemKey)}/join`),
  leave: (itemType: 'challenge' | 'event', itemKey: string) =>
    api.delete(`/community/${itemType}/${encodeURIComponent(itemKey)}/join`),
  getGroups: () => api.get('/community/groups'),
  createGroup: (name: string, displayName: string) =>
    api.post('/community/groups', { name, display_name: displayName }),
  joinGroup: (inviteCode: string, displayName: string) =>
    api.post('/community/groups/join', { invite_code: inviteCode, display_name: displayName }),
  getLeaderboard: (groupId: string, period: 'week' | 'month', timezoneName: string) =>
    api.get(`/community/groups/${encodeURIComponent(groupId)}/leaderboard`, {
      params: { period, timezone_name: timezoneName },
    }),
  updateGroupVisibility: (groupId: string, input: { show_on_leaderboard: boolean; display_name?: string }) =>
    api.patch(`/community/groups/${encodeURIComponent(groupId)}/visibility`, input),
  rotateInviteCode: (groupId: string) =>
    api.post(`/community/groups/${encodeURIComponent(groupId)}/invite-code`),
  leaveGroup: (groupId: string) =>
    api.delete(`/community/groups/${encodeURIComponent(groupId)}/membership`),
};


export interface FormAnalysisResult {
  id: string;
  exercise_key: 'squat' | 'deadlift' | 'bench_press' | 'push_up';
  exercise_label: string;
  camera_view: 'side';
  duration_seconds: number;
  sampled_frames: number;
  reps_counted: number;
  movement_score: number | null;
  confidence_pct: number;
  score_label: string;
  metrics: Record<string, number | string | null>;
  coaching_cues: Array<{ kind: string; severity: string; title: string; detail: string }>;
  limitations: string[];
  model_version: string;
  created_at?: string;
}

export const formAnalysisApi = {
  analyze: async (
    video: { uri: string; name: string; type: string },
    exerciseKey: FormAnalysisResult['exercise_key'],
    consentToProcess: boolean,
  ) => {
    if (!consentToProcess) {
      throw new Error('Explicit consent is required before video processing.');
    }
    const body = new FormData();
    if (Platform.OS === 'web') {
      const blob = await (await fetch(video.uri)).blob();
      body.append('video', blob, video.name);
    } else {
      body.append('video', { uri: video.uri, name: video.name, type: video.type } as any);
    }
    body.append('exercise_key', exerciseKey);
    body.append('camera_view', 'side');
    body.append('consent_to_process', consentToProcess ? 'true' : 'false');
    return api.post<FormAnalysisResult>('/form-analysis/analyze', body, {
      timeout: 120000,
      // Let the platform add the multipart boundary; a bare content type
      // causes UploadFile parsing to fail on React Native networking.
      headers: { 'Content-Type': undefined },
    });
  },
  history: (limit = 10) => api.get<{ items: FormAnalysisResult[] }>('/form-analysis/history', { params: { limit } }),
  delete: (id: string) => api.delete('/form-analysis/history/' + encodeURIComponent(id)),
};
