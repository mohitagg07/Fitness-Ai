import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import { qk, STALE } from '../../lib/queryKeys';
import { notificationsApi } from '../../utils/api';
import PressableScale from '../ui/PressableScale';

type NotificationPreferences = {
  push_enabled: boolean;
  workout_reminders: boolean;
  recovery_alerts: boolean;
  nutrition_reminders: boolean;
  challenge_updates: boolean;
  weekly_review: boolean;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  timezone_name: string;
};

const preferenceRows: Array<{ key: keyof NotificationPreferences; title: string; detail: string }> = [
  { key: 'workout_reminders', title: 'Training and PR reminders', detail: 'Upcoming training windows, missed sessions and supported lift milestones' },
  { key: 'recovery_alerts', title: 'Recovery alerts', detail: 'Recovery changes and high fatigue signals' },
  { key: 'nutrition_reminders', title: 'Nutrition reminders', detail: 'Protein and nutrition log check-ins' },
  { key: 'challenge_updates', title: 'Challenge updates', detail: 'Group and challenge progress messages' },
  { key: 'weekly_review', title: 'Weekly AI review', detail: 'Your evidence-based weekly performance summary' },
];

function cleanClock(value: string): string {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : '';
}

export default function NotificationPreferencesCard() {
  const queryClient = useQueryClient();
  const [start, setStart] = useState('22:00');
  const [end, setEnd] = useState('07:00');
  const query = useQuery<NotificationPreferences>({
    queryKey: qk.notifications.preferences(),
    queryFn: async () => (await notificationsApi.getPreferences()).data,
    staleTime: STALE.medium,
  });
  const mutation = useMutation({
    mutationFn: (changes: Record<string, boolean | string>) => notificationsApi.updatePreferences(changes),
    onSuccess: async (response) => {
      queryClient.setQueryData(qk.notifications.preferences(), response.data);
      await queryClient.invalidateQueries({ queryKey: qk.notifications.preferences() });
    },
    onError: (error: any) => {
      Alert.alert('Preferences not saved', error?.response?.data?.detail || 'Your notification settings could not be saved.');
    },
  });
  React.useEffect(() => {
    if (!query.data) return;
    setStart(String(query.data.quiet_hours_start || '22:00').slice(0, 5));
    setEnd(String(query.data.quiet_hours_end || '07:00').slice(0, 5));
  }, [query.data?.quiet_hours_start, query.data?.quiet_hours_end]);

  const preferences = query.data;
  const deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  React.useEffect(() => {
    if (!preferences || preferences.timezone_name === deviceTimezone || mutation.isPending) return;
    mutation.mutate({ timezone_name: deviceTimezone });
  }, [preferences?.timezone_name, deviceTimezone]);

  const updateToggle = (key: keyof NotificationPreferences, value: boolean) => {
    mutation.mutate({ [key]: value, timezone_name: deviceTimezone });
  };
  const saveQuietHours = () => {
    const from = cleanClock(start);
    const to = cleanClock(end);
    if (!from || !to) {
      Alert.alert('Check quiet-hour times', 'Use 24-hour HH:MM format, for example 22:30 and 07:00.');
      return;
    }
    mutation.mutate({
      quiet_hours_start: from,
      quiet_hours_end: to,
      timezone_name: deviceTimezone,
      quiet_hours_enabled: preferences?.quiet_hours_enabled ?? true,
    });
  };

  if (query.isPending) {
    return <View style={styles.loading}><ActivityIndicator color={COLORS.primaryGreen} /></View>;
  }
  if (query.isError || !preferences) {
    return (
      <View style={styles.errorRow}>
        <Text style={styles.errorText}>Notification preferences could not be loaded. Apply migration v20.</Text>
        <PressableScale onPress={() => void query.refetch()}><Text style={styles.actionText}>Retry</Text></PressableScale>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.masterRow}>
        <View style={styles.masterCopy}>
          <Text style={styles.masterTitle}>Allow VYRN push notifications</Text>
          <Text style={styles.detail}>Master switch for remote push delivery on all registered devices.</Text>
        </View>
        <Switch
          value={preferences.push_enabled}
          onValueChange={(value) => updateToggle('push_enabled', value)}
          disabled={mutation.isPending}
          trackColor={{ false: COLORS.borderLight, true: alpha(COLORS.primaryGreen, 0.42) }}
          thumbColor={preferences.push_enabled ? COLORS.primaryGreen : COLORS.textMuted}
        />
      </View>
      {preferenceRows.map((row) => (
        <View key={row.key} style={styles.row}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>{row.title}</Text>
            <Text style={styles.detail}>{row.detail}</Text>
          </View>
          <Switch
            value={Boolean(preferences[row.key])}
            onValueChange={(value) => updateToggle(row.key, value)}
            disabled={mutation.isPending}
            trackColor={{ false: COLORS.borderLight, true: alpha(COLORS.primaryGreen, 0.42) }}
            thumbColor={preferences[row.key] ? COLORS.primaryGreen : COLORS.textMuted}
          />
        </View>
      ))}
      <View style={styles.quietBlock}>
        <View style={styles.quietHeader}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Quiet hours</Text>
            <Text style={styles.detail}>Pushes wait until your quiet window ends. In-app notifications remain available.</Text>
          </View>
          <Switch
            value={preferences.quiet_hours_enabled}
            onValueChange={(value) => updateToggle('quiet_hours_enabled', value)}
            disabled={mutation.isPending}
            trackColor={{ false: COLORS.borderLight, true: alpha(COLORS.primaryGreen, 0.42) }}
            thumbColor={preferences.quiet_hours_enabled ? COLORS.primaryGreen : COLORS.textMuted}
          />
        </View>
        <View style={styles.clockRow}>
          <View style={styles.clockField}>
            <Text style={styles.clockLabel}>FROM</Text>
            <TextInput value={start} onChangeText={setStart} placeholder="22:00" placeholderTextColor={COLORS.textDim} keyboardType="numbers-and-punctuation" maxLength={5} style={styles.clockInput}/>
          </View>
          <View style={styles.clockField}>
            <Text style={styles.clockLabel}>UNTIL</Text>
            <TextInput value={end} onChangeText={setEnd} placeholder="07:00" placeholderTextColor={COLORS.textDim} keyboardType="numbers-and-punctuation" maxLength={5} style={styles.clockInput}/>
          </View>
          <PressableScale style={styles.saveButton} onPress={saveQuietHours} disabled={mutation.isPending}>
            {mutation.isPending ? <ActivityIndicator size="small" color={COLORS.background} /> : <Text style={styles.saveText}>SAVE</Text>}
          </PressableScale>
        </View>
        <Text style={styles.timezone}>Timezone: {preferences.timezone_name || 'UTC'} · Preferences sync across devices</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 0 },
  loading: { paddingVertical: 16, alignItems: 'center' },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  errorText: { flex: 1, color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14 },
  actionText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10 },
  masterRow: { minHeight: 61, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 9 },
  masterCopy: { flex: 1, gap: 3 },
  masterTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  row: { minHeight: 57, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 8 },
  rowCopy: { flex: 1, gap: 3 },
  rowTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  detail: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 13 },
  quietBlock: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10, gap: 8 },
  quietHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  clockRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  clockField: { flex: 1, gap: 4 },
  clockLabel: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8 },
  clockInput: { minHeight: 38, paddingHorizontal: 9, borderRadius: 9, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, fontFamily: FONTS.medium, fontSize: 11 },
  saveButton: { minHeight: 38, minWidth: 65, borderRadius: 9, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primaryGreen },
  saveText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8 },
  timezone: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10 },
});
