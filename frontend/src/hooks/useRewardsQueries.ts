import { useQuery } from '@tanstack/react-query';
import { rewardsApi } from '../utils/api';
import { qk, STALE } from '../lib/queryKeys';

export interface RewardActivity {
  id: string;
  event_type: string;
  title: string;
  detail: string;
  points: number;
  created_at: string;
  metadata?: Record<string, unknown>;
}

export interface RewardAchievement {
  id: string;
  title: string;
  description: string;
  event_type: string;
  target: number;
  current: number;
  unlocked: boolean;
  progress_pct: number;
  icon: string;
}

export interface RewardRule {
  event_type: string;
  title: string;
  detail: string;
  points: number;
}

export interface RewardsSummary {
  total_points: number;
  level: number;
  level_title: string;
  current_level_min: number;
  next_level_min: number | null;
  next_level_title: string | null;
  points_into_level: number;
  points_to_next_level: number;
  level_progress_pct: number;
  recent_activity: RewardActivity[];
  achievements: RewardAchievement[];
  earning_rules: RewardRule[];
  disclaimer: string;
}

export function useRewardsSummary() {
  return useQuery<RewardsSummary>({
    queryKey: qk.rewards.summary(),
    queryFn: async () => (await rewardsApi.getSummary()).data as RewardsSummary,
    staleTime: STALE.short,
    retry: 1,
  });
}
