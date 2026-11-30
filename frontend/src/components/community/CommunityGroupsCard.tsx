import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import {
  useCommunityGroups,
  useCommunityLeaderboard,
  useCreateCommunityGroup,
  useJoinCommunityGroup,
  useLeaveCommunityGroup,
  useRotateCommunityInviteCode,
  useUpdateCommunityGroupVisibility,
} from '../../hooks/useCommunityQueries';
import PressableScale from '../ui/PressableScale';

export default function CommunityGroupsCard() {
  const { data, isPending, error } = useCommunityGroups();
  const groups = data?.groups || [];
  const [groupName, setGroupName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [period, setPeriod] = useState<'week' | 'month'>('week');

  const selectedGroup = useMemo(
    () => groups.find((group) => group.id === selectedGroupId) || groups[0] || null,
    [groups, selectedGroupId],
  );
  const leaderboardQuery = useCommunityLeaderboard(selectedGroup?.id || null, period);
  const create = useCreateCommunityGroup();
  const join = useJoinCommunityGroup();
  const updateVisibility = useUpdateCommunityGroupVisibility();
  const rotateCode = useRotateCommunityInviteCode();
  const leave = useLeaveCommunityGroup();

  useEffect(() => {
    if (!selectedGroup && groups.length) setSelectedGroupId(groups[0].id);
  }, [groups, selectedGroup]);

  const showInviteCode = (code: string) => {
    Alert.alert(
      'Copy your group invite code',
      code + '\n\nShare it only with people you want in this private group. The code is shown once; VYRN stores only its hash.',
    );
  };

  const createGroup = async () => {
    if (groupName.trim().length < 2) {
      Alert.alert('Add a group name', 'Use at least two characters.');
      return;
    }
    try {
      const response = await create.mutateAsync({
        name: groupName.trim(),
        displayName: displayName.trim() || 'Athlete',
      });
      setGroupName('');
      setSelectedGroupId(response.data?.group?.id || null);
      showInviteCode(response.data?.invite_code || '');
    } catch (err: any) {
      Alert.alert('Could not create group', err?.response?.data?.detail || err?.message || 'Please try again.');
    }
  };

  const joinGroup = async () => {
    if (inviteCode.trim().length !== 10) {
      Alert.alert('Check the invite code', 'Enter the 10-character code shared by the group owner.');
      return;
    }
    try {
      const response = await join.mutateAsync({
        inviteCode: inviteCode.trim().toUpperCase(),
        displayName: displayName.trim() || 'Athlete',
      });
      setInviteCode('');
      setSelectedGroupId(response.data?.group?.id || null);
    } catch (err: any) {
      Alert.alert('Could not join group', err?.response?.data?.detail || err?.message || 'Check the code and try again.');
    }
  };

  const toggleLeaderboard = (enabled: boolean) => {
    if (!selectedGroup) return;
    Alert.alert(
      enabled ? 'Show me on this group leaderboard?' : 'Hide me from this leaderboard?',
      enabled
        ? 'Your chosen display name and completed workout counts will be visible to group members. Body metrics, nutrition and exercise logs stay private.'
        : 'You will be removed from this group leaderboard. Your group membership remains active.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: enabled ? 'Opt in' : 'Hide me',
          onPress: () => updateVisibility.mutate({
            groupId: selectedGroup.id,
            showOnLeaderboard: enabled,
            displayName: displayName.trim() || selectedGroup.display_name,
          }),
        },
      ],
    );
  };

  const handleRotateCode = async () => {
    if (!selectedGroup || selectedGroup.role !== 'owner') return;
    try {
      const response = await rotateCode.mutateAsync(selectedGroup.id);
      showInviteCode(response.data?.invite_code || '');
    } catch (err: any) {
      Alert.alert('Could not rotate invite code', err?.response?.data?.detail || err?.message || 'Please retry.');
    }
  };

  const handleLeave = () => {
    if (!selectedGroup) return;
    Alert.alert(
      'Leave this group?',
      selectedGroup.role === 'owner' && selectedGroup.member_count > 1
        ? 'Ownership will transfer to the earliest remaining member before you leave.'
        : 'You will no longer see this group or its leaderboard.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave group',
          style: 'destructive',
          onPress: () => leave.mutate(selectedGroup.id, {
            onSuccess: () => setSelectedGroupId(null),
            onError: (err: any) => Alert.alert('Could not leave group', err?.response?.data?.detail || 'Please try again.'),
          }),
        },
      ],
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <View style={styles.headingIcon}><Ionicons name="people-outline" size={17} color={COLORS.primaryGreen} /></View>
        <View style={styles.headingCopy}>
          <Text style={styles.eyebrow}>PRIVATE COMPETITION</Text>
          <Text style={styles.title}>Training groups</Text>
          <Text style={styles.subtitle}>Invite people you know. Compete on consistency, not body metrics.</Text>
        </View>
      </View>

      {isPending ? (
        <View style={styles.loading}><ActivityIndicator color={COLORS.primaryGreen} /></View>
      ) : null}
      {error ? <Text style={styles.errorText}>Groups are unavailable. Apply migration v19 and retry.</Text> : null}

      {groups.length > 0 ? (
        <>
          <View style={styles.groupSelector}>
            {groups.map((group) => (
              <PressableScale
                key={group.id}
                style={[styles.groupChip, selectedGroup?.id === group.id && styles.groupChipActive]}
                onPress={() => setSelectedGroupId(group.id)}
              >
                <Text style={[styles.groupChipText, selectedGroup?.id === group.id && styles.groupChipTextActive]}>{group.name}</Text>
              </PressableScale>
            ))}
          </View>
          {selectedGroup ? (
            <>
              <View style={styles.groupInfo}>
                <View style={styles.groupInfoIcon}><Ionicons name="shield-checkmark-outline" size={16} color={COLORS.primaryGreen} /></View>
                <View style={styles.groupInfoCopy}>
                  <Text style={styles.groupName}>{selectedGroup.name}</Text>
                  <Text style={styles.groupMeta}>{selectedGroup.member_count} members · {selectedGroup.role === 'owner' ? 'Owner' : 'Member'}</Text>
                </View>
                {selectedGroup.role === 'owner' ? (
                  <PressableScale style={styles.iconButton} onPress={() => void handleRotateCode()} disabled={rotateCode.isPending}>
                    {rotateCode.isPending ? <ActivityIndicator size="small" color={COLORS.primaryGreen} /> : <Ionicons name="refresh-outline" size={16} color={COLORS.primaryGreen} />}
                  </PressableScale>
                ) : null}
              </View>

              <View style={styles.privacyRow}>
                <View style={styles.privacyCopy}>
                  <Text style={styles.privacyTitle}>Appear on this leaderboard</Text>
                  <Text style={styles.privacyText}>Off by default. Only your display name and completed workout counts are shared.</Text>
                </View>
                <Switch
                  value={selectedGroup.show_on_leaderboard}
                  onValueChange={toggleLeaderboard}
                  disabled={updateVisibility.isPending}
                  trackColor={{ false: COLORS.borderLight, true: alpha(COLORS.primaryGreen, 0.4) }}
                  thumbColor={selectedGroup.show_on_leaderboard ? COLORS.primaryGreen : COLORS.textMuted}
                />
              </View>

              <View style={styles.periodRow}>
                <Text style={styles.leaderboardTitle}>Consistency leaderboard</Text>
                <View style={styles.periodButtons}>
                  <PressableScale style={[styles.periodButton, period === 'week' && styles.periodButtonActive]} onPress={() => setPeriod('week')}>
                    <Text style={[styles.periodText, period === 'week' && styles.periodTextActive]}>WEEK</Text>
                  </PressableScale>
                  <PressableScale style={[styles.periodButton, period === 'month' && styles.periodButtonActive]} onPress={() => setPeriod('month')}>
                    <Text style={[styles.periodText, period === 'month' && styles.periodTextActive]}>MONTH</Text>
                  </PressableScale>
                </View>
              </View>

              {leaderboardQuery.isFetching ? (
                <View style={styles.loading}><ActivityIndicator color={COLORS.primaryGreen} /></View>
              ) : leaderboardQuery.data?.leaderboard.length ? (
                leaderboardQuery.data.leaderboard.slice(0, 10).map((member) => (
                  <View key={member.rank + member.display_name} style={styles.leaderRow}>
                    <View style={[styles.rankBadge, member.rank === 1 && styles.rankBadgeFirst]}>
                      <Text style={[styles.rankText, member.rank === 1 && styles.rankTextFirst]}>{member.rank}</Text>
                    </View>
                    <View style={styles.leaderCopy}>
                      <Text style={styles.leaderName}>{member.display_name}</Text>
                      <Text style={styles.leaderMeta}>{member.active_days} active days</Text>
                    </View>
                    <Text style={styles.leaderScore}>{member.sessions_completed}</Text>
                    <Text style={styles.leaderScoreLabel}>WORKOUTS</Text>
                  </View>
                ))
              ) : (
                <Text style={styles.emptyText}>No opted-in members have completed a workout in this period yet. You can still keep your place private.</Text>
              )}
              <Text style={styles.periodNote}>{leaderboardQuery.data?.start_date || '—'} to {leaderboardQuery.data?.end_date || '—'} · Completed sessions only</Text>
              <PressableScale style={styles.leaveButton} onPress={handleLeave} disabled={leave.isPending}>
                {leave.isPending ? <ActivityIndicator color={COLORS.recoveryLow} /> : <Ionicons name="exit-outline" size={14} color={COLORS.recoveryLow} />}
                <Text style={styles.leaveText}>{leave.isPending ? 'LEAVING…' : 'LEAVE GROUP'}</Text>
              </PressableScale>
            </>
          ) : null}
        </>
      ) : (
        <Text style={styles.emptyText}>Create a private group or join one with an invite code. Your leaderboard visibility always starts off.</Text>
      )}

      <View style={styles.formDivider} />
      <Text style={styles.formTitle}>Create a group</Text>
      <TextInput value={groupName} onChangeText={setGroupName} placeholder="e.g. The 6 AM Crew" placeholderTextColor={COLORS.textDim} style={styles.input} maxLength={48} />
      <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Display name (optional)" placeholderTextColor={COLORS.textDim} style={styles.input} maxLength={40} />
      <PressableScale style={styles.primaryAction} onPress={() => void createGroup()} disabled={create.isPending}>
        {create.isPending ? <ActivityIndicator color={COLORS.background} /> : <Ionicons name="add" size={17} color={COLORS.background} />}
        <Text style={styles.primaryActionText}>{create.isPending ? 'CREATING…' : 'CREATE PRIVATE GROUP'}</Text>
      </PressableScale>

      <View style={styles.formDivider} />
      <Text style={styles.formTitle}>Join a group</Text>
      <TextInput value={inviteCode} onChangeText={setInviteCode} placeholder="10-character invite code" placeholderTextColor={COLORS.textDim} style={styles.input} autoCapitalize="characters" maxLength={10} />
      <PressableScale style={styles.secondaryAction} onPress={() => void joinGroup()} disabled={join.isPending}>
        {join.isPending ? <ActivityIndicator color={COLORS.primaryGreen} /> : <Ionicons name="enter-outline" size={16} color={COLORS.primaryGreen} />}
        <Text style={styles.secondaryActionText}>{join.isPending ? 'JOINING…' : 'JOIN WITH CODE'}</Text>
      </PressableScale>

      <Text style={styles.footer}>No public directory or global ranking. Group members only see athletes who choose to appear; completed workout counts are not a measure of strength or health.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.card, borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, padding: 15, marginTop: 24, marginBottom: 18, gap: 11 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headingIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(COLORS.primaryGreen, 0.09), borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.2) },
  headingCopy: { flex: 1, gap: 3 },
  eyebrow: { color: COLORS.primaryBlue, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.1 },
  title: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 18 },
  subtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14 },
  loading: { alignItems: 'center', paddingVertical: 14 },
  errorText: { color: COLORS.recoveryMed, fontFamily: FONTS.medium, fontSize: 10, lineHeight: 14 },
  groupSelector: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingBottom: 12 },
  groupChip: { maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.background },
  groupChipActive: { borderColor: alpha(COLORS.primaryGreen, 0.45), backgroundColor: alpha(COLORS.primaryGreen, 0.07) },
  groupChipText: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 10 },
  groupChipTextActive: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold },
  groupInfo: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  groupInfoIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(COLORS.primaryGreen, 0.08) },
  groupInfoCopy: { flex: 1, gap: 2 },
  groupName: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 12 },
  groupMeta: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10 },
  iconButton: { width: 31, height: 31, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.border },
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11, borderRadius: 13, backgroundColor: COLORS.backgroundTop },
  privacyCopy: { flex: 1, gap: 3 },
  privacyTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  privacyText: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 13 },
  periodRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  leaderboardTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 12 },
  periodButtons: { flexDirection: 'row', gap: 5 },
  periodButton: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border },
  periodButtonActive: { backgroundColor: alpha(COLORS.primaryGreen, 0.1), borderColor: alpha(COLORS.primaryGreen, 0.35) },
  periodText: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.6 },
  periodTextActive: { color: COLORS.primaryGreen },
  leaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 43, borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 6 },
  rankBadge: { width: 25, height: 25, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.backgroundTop },
  rankBadgeFirst: { backgroundColor: alpha(COLORS.primaryGreen, 0.15) },
  rankText: { color: COLORS.textMuted, fontFamily: FONTS.numericBold, fontSize: 11 },
  rankTextFirst: { color: COLORS.primaryGreen },
  leaderCopy: { flex: 1, gap: 2 },
  leaderName: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  leaderMeta: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10 },
  leaderScore: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 14 },
  leaderScoreLabel: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.5 },
  emptyText: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15 },
  periodNote: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10 },
  leaveButton: { minHeight: 34, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, borderRadius: 9, borderWidth: 1, borderColor: alpha(COLORS.recoveryLow, 0.2), backgroundColor: alpha(COLORS.recoveryLow, 0.04) },
  leaveText: { color: COLORS.recoveryLow, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.7 },
  formDivider: { height: 1, backgroundColor: COLORS.border, marginVertical: 3 },
  formTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  input: { minHeight: 43, borderRadius: 11, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.background, paddingHorizontal: 11, color: COLORS.text, fontFamily: FONTS.regular, fontSize: 11 },
  primaryAction: { minHeight: 43, borderRadius: 11, backgroundColor: COLORS.primaryGreen, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryActionText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.7 },
  secondaryAction: { minHeight: 43, borderRadius: 11, backgroundColor: alpha(COLORS.primaryGreen, 0.08), borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.28), paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryActionText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.7 },
  footer: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 13 },
});
