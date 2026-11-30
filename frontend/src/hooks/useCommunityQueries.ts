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
