import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { communityApi } from '../utils/api';
import { qk, STALE } from '../lib/queryKeys';

export interface CommunityChallenge {
  key: string;
  title: string;
  eyebrow: string;
  description: string;
  duration_days: number;
  target_workouts: number;
  difficulty: string;
  reward_label: string;
  icon: string;
  joined: boolean;
  joined_at: string | null;
  ends_on: string | null;
  completed_workouts: number;
  progress_pct: number;
  status: 'not_joined' | 'active' | 'completed' | 'ended';
}

export interface CommunityEvent {
  key: string;
  title: string;
  description: string;
  starts_on: string;
  time_label: string;
  duration_minutes: number;
  format: 'SELF-GUIDED';
  icon: string;
  rsvped: boolean;
  rsvp_status: string;
}

export interface CommunityFeed {
  challenges: CommunityChallenge[];
  events: CommunityEvent[];
  updated_at: string;
}

export function useCommunityFeed() {
  return useQuery<CommunityFeed>({
    queryKey: qk.community.feed(),
    queryFn: async () => (await communityApi.getFeed()).data,
    staleTime: STALE.short,
  });
}

export function useJoinCommunityItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { itemType: 'challenge' | 'event'; itemKey: string }) =>
      communityApi.join(input.itemType, input.itemKey),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.community.feed() }),
  });
}

export function useLeaveCommunityItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { itemType: 'challenge' | 'event'; itemKey: string }) =>
      communityApi.leave(input.itemType, input.itemKey),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.community.feed() }),
  });
}


export interface CommunityGroup {
  id: string;
  name: string;
  role: 'owner' | 'member';
  display_name: string;
  show_on_leaderboard: boolean;
  member_count: number;
}

export interface CommunityLeaderboard {
  group: { id: string; name: string };
  period: 'week' | 'month';
  start_date: string;
  end_date: string;
  member_count: number;
  opted_in_count: number;
  my_leaderboard_opt_in: boolean;
  leaderboard: Array<{ display_name: string; sessions_completed: number; active_days: number; rank: number }>;
  privacy: string;
}

export function useCommunityGroups() {
  return useQuery<{ groups: CommunityGroup[] }>({
    queryKey: qk.community.groups(),
    queryFn: async () => (await communityApi.getGroups()).data,
    staleTime: STALE.short,
  });
}

export function useCommunityLeaderboard(groupId: string | null, period: 'week' | 'month') {
  return useQuery<CommunityLeaderboard>({
    queryKey: groupId ? qk.community.leaderboard(groupId, period) : [...qk.community.all, 'leaderboard', 'none', period],
    queryFn: async () => {
      if (!groupId) throw new Error('Choose a training group first.');
      const timezoneName = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      return (await communityApi.getLeaderboard(groupId, period, timezoneName)).data;
    },
    enabled: Boolean(groupId),
    staleTime: STALE.short,
  });
}

export function useCreateCommunityGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; displayName: string }) => communityApi.createGroup(input.name, input.displayName),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: qk.community.groups() }),
  });
}

export function useJoinCommunityGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { inviteCode: string; displayName: string }) => communityApi.joinGroup(input.inviteCode, input.displayName),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: qk.community.groups() }),
  });
}

export function useUpdateCommunityGroupVisibility() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { groupId: string; showOnLeaderboard: boolean; displayName?: string }) =>
      communityApi.updateGroupVisibility(input.groupId, {
        show_on_leaderboard: input.showOnLeaderboard,
        ...(input.displayName ? { display_name: input.displayName } : {}),
      }),
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: qk.community.groups() });
      await queryClient.invalidateQueries({ queryKey: [...qk.community.all, 'leaderboard', variables.groupId] });
    },
  });
}

export function useRotateCommunityInviteCode() {
  return useMutation({
    mutationFn: (groupId: string) => communityApi.rotateInviteCode(groupId),
  });
}

export function useLeaveCommunityGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (groupId: string) => communityApi.leaveGroup(groupId),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: qk.community.groups() }),
  });
}
