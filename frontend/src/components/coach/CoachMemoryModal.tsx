// Coach Memory — explicit, user-controlled memory centre.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { coachApi, describeApiError, memoryApi } from '../../utils/api';
import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import PressableScale from '../ui/PressableScale';

interface MemoryData {
  known_preferences: {
    goal?: string | null;
    experience_level?: string | null;
    workout_time_preference?: string | null;
    equipment?: string[];
    food_preference?: string | null;
  };
  injuries: { body_part: string; issue_type: string; severity: number }[];
  freeform_memories: string[];
}
type MemoryFact = { id: string; fact: string; category: string };

function cap(s?: string | null): string {
  if (!s) return '';
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function CoachMemoryModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [factsError, setFactsError] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [preferenceError, setPreferenceError] = useState<string | null>(null);
  const [data, setData] = useState<MemoryData | null>(null);
  const [memoryFacts, setMemoryFacts] = useState<MemoryFact[]>([]);
  const [autoMemoryEnabled, setAutoMemoryEnabled] = useState(false);
  const [savingPreference, setSavingPreference] = useState(false);
  const [memoryDraft, setMemoryDraft] = useState('');
  const [savingMemory, setSavingMemory] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingMemoryId, setDeletingMemoryId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    setFactsError(null);
    setSettingsError(null);
    setPreferenceError(null);
    try {
      const coachResult = await coachApi.getMemory();
      setData(coachResult.data || null);
      const [factsResult, settingsResult] = await Promise.allSettled([
        memoryApi.getAll(),
        memoryApi.getSettings(),
      ]);
      if (factsResult.status === 'fulfilled') {
        setMemoryFacts(Array.isArray(factsResult.value.data?.facts) ? factsResult.value.data.facts : []);
      } else {
        setMemoryFacts([]);
        setFactsError(describeApiError(factsResult.reason).message);
      }
      if (settingsResult.status === 'fulfilled') {
        setAutoMemoryEnabled(Boolean(settingsResult.value.data?.auto_memory_enabled));
      } else {
        setAutoMemoryEnabled(false);
        setSettingsError(describeApiError(settingsResult.reason).message);
      }
    } catch (err: any) {
      setErrorMsg(describeApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (visible) void load(); }, [visible, load]);

  const prefs = data?.known_preferences;
  const hasAnyPrefs = !!(prefs && (
    prefs.goal || prefs.experience_level || prefs.workout_time_preference
    || prefs.food_preference || prefs.equipment?.length
  ));

  const updateAutoMemory = async (enabled: boolean) => {
    if (savingPreference || enabled === autoMemoryEnabled) return;
    const previous = autoMemoryEnabled;
    setAutoMemoryEnabled(enabled);
    setSavingPreference(true);
    setPreferenceError(null);
    setSettingsError(null);
    try {
      const result = await memoryApi.updateSettings(enabled);
      setAutoMemoryEnabled(Boolean(result.data?.auto_memory_enabled));
    } catch (err: any) {
      setAutoMemoryEnabled(previous);
      const detail = err?.response?.data?.detail;
      const message = typeof detail === 'string' ? detail : describeApiError(err).message;
      setPreferenceError(
        err?.response?.status === 503
          ? message + ' Apply MIGRATION_v15_coach_memory_consent.sql in your Supabase SQL Editor, then try again.'
          : message
      );
    } finally {
      setSavingPreference(false);
    }
  };

  const saveManualMemory = async () => {
    const fact = memoryDraft.trim();
    if (fact.length < 3 || savingMemory) return;
    setSavingMemory(true);
    try {
      const result = await memoryApi.add(fact);
      setMemoryFacts((current) => [...current, {
        id: result.data.id, fact: result.data.fact, category: result.data.category || 'general',
      }]);
      setMemoryDraft('');
      setFactsError(null);
    } catch (err: any) {
      setFactsError('Could not save this fact: ' + describeApiError(err).message);
    } finally {
      setSavingMemory(false);
    }
  };

  const forgetMemory = async (fact: MemoryFact) => {
    if (deletingMemoryId) return;
    setDeletingMemoryId(fact.id);
    setFactsError(null);
    try {
      await memoryApi.delete(fact.id);
      setMemoryFacts((current) => current.filter((item) => item.id !== fact.id));
      setPendingDeleteId(null);
    } catch (err: any) {
      setFactsError('Could not forget this fact: ' + describeApiError(err).message);
    } finally {
      setDeletingMemoryId(null);
    }
  };

  const memoryStatusLabel = savingPreference ? 'SAVING' : autoMemoryEnabled ? 'ON' : 'OFF';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <Ionicons name="bookmark-outline" size={20} color={COLORS.primaryGreen} />
          <View style={styles.headerTitleWrap}>
            <Text style={styles.title}>Training context</Text>
            <Text style={styles.headerSubtitle}>Preferences and facts used in future coaching</Text>
          </View>
          <PressableScale onPress={onClose} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close Coach memory">
            <Ionicons name="close" size={19} color={COLORS.textSecondary} />
          </PressableScale>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={COLORS.actionGradientStart} size="large" />
            <Text style={styles.stateText}>Loading what Coach remembers…</Text>
          </View>
        ) : errorMsg ? (
          <View style={styles.center}>
            <Ionicons name="cloud-offline-outline" size={28} color={COLORS.textMuted} />
            <Text style={styles.stateText}>{errorMsg}</Text>
            <PressableScale style={styles.retryButton} onPress={() => void load()}>
              <Text style={styles.retryText}>Try again</Text>
            </PressableScale>
          </View>
        ) : (
          <ScrollView
            style={styles.flexFill}
            contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 12) + 28 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.introTextBlock}>
              <Text style={styles.introTitle}>A record you control.</Text>
              <Text style={styles.introText}>Vern can use these saved details when they are relevant to a workout, recovery or nutrition question. They are not a complete record of every conversation.</Text>
            </View>

            <Text style={styles.sectionLabel}>MEMORY PERMISSION</Text>
            <PressableScale
              style={[styles.preferenceCard, savingPreference && styles.preferenceDisabled]}
              onPress={() => void updateAutoMemory(!autoMemoryEnabled)}
              disabled={savingPreference}
              accessibilityRole="switch"
              accessibilityLabel="Automatically remember useful facts"
              accessibilityState={{ checked: autoMemoryEnabled, disabled: savingPreference }}
            >
              <View style={styles.preferenceCopy}>
                <View style={styles.preferenceTitleRow}>
                  <Text style={styles.preferenceTitle}>Automatically remember useful facts</Text>
                  <Text style={[styles.statusPillText, autoMemoryEnabled && styles.statusPillTextOn]}>
                    {memoryStatusLabel === 'SAVING' ? 'SAVING' : autoMemoryEnabled ? 'ON' : 'OFF'}
                  </Text>
                </View>
                <Text style={styles.preferenceDescription}>
                  {autoMemoryEnabled
                    ? 'Coach can save durable preferences and training constraints from future conversations. You can review or delete them below.'
                    : 'Off. Turn this on to let Coach retain useful preferences you share in conversation.'}
                </Text>
                {settingsError ? <Text style={styles.inlineError}>{settingsError}</Text> : null}
                {preferenceError ? <Text style={styles.inlineError}>{preferenceError}</Text> : null}
              </View>
              <View style={[styles.toggleTrack, autoMemoryEnabled && styles.toggleTrackOn]}>
                {savingPreference ? <ActivityIndicator size="small" color={COLORS.background} /> : (
                  <View style={[styles.toggleThumb, autoMemoryEnabled && styles.toggleThumbOn]} />
                )}
              </View>
            </PressableScale>
            <Text style={styles.privacyNote}>You can switch this off or remove any saved fact at any time.</Text>

            <Text style={styles.sectionLabel}>PROFILE CONTEXT</Text>
            {hasAnyPrefs ? (
              <View style={styles.card}>
                {!!prefs?.goal && <MemoryRow icon="flag-outline" label="Goal" value={cap(prefs.goal)} />}
                {!!prefs?.experience_level && <MemoryRow icon="trending-up-outline" label="Experience" value={cap(prefs.experience_level)} />}
                {!!prefs?.workout_time_preference && <MemoryRow icon="time-outline" label="Preferred time" value={cap(prefs.workout_time_preference)} />}
                {!!prefs?.food_preference && <MemoryRow icon="nutrition-outline" label="Diet" value={cap(prefs.food_preference)} />}
                {!!prefs?.equipment?.length && <MemoryRow icon="barbell-outline" label="Equipment" value={prefs.equipment.map(cap).join(', ')} last />}
              </View>
            ) : (
              <View style={styles.card}><Text style={styles.emptyHint}>No profile preferences yet. Add your goal, available equipment and preferred training time to personalise Coach.</Text></View>
            )}

            <Text style={styles.sectionLabel}>TRAINING RESTRICTIONS</Text>
            {data?.injuries?.length ? (
              <View style={styles.card}>
                {data.injuries.map((inj, i) => (
                  <MemoryRow key={i} icon="shield-checkmark-outline" label={cap(inj.body_part)}
                    value={cap(inj.issue_type) + ' · ' + inj.severity + '/10'}
                    last={i === data.injuries.length - 1}
                    valueColor={inj.severity >= 7 ? COLORS.recoveryLow : COLORS.recoveryMed} />
                ))}
              </View>
            ) : (
              <View style={styles.card}><Text style={styles.emptyHint}>No injuries are recorded. Add current pain or exercise restrictions so Coach can take them into account.</Text></View>
            )}

            <Text style={styles.sectionLabel}>ADD A FACT</Text>
            <Text style={styles.privacyNote}>Save durable training preferences here. Keep medical details, injuries, diagnoses, medication and allergies in the structured profile controls instead.</Text>
            <View style={styles.card}>
              <TextInput value={memoryDraft} onChangeText={setMemoryDraft}
                placeholder="Example: I prefer training after work."
                placeholderTextColor={COLORS.textMuted} maxLength={500} multiline
                textAlignVertical="top" style={styles.memoryInput}
                accessibilityLabel="Write a fact for your coach to remember" />
              <PressableScale onPress={() => void saveManualMemory()}
                disabled={savingMemory || memoryDraft.trim().length < 3}
                style={styles.saveMemoryButton} accessibilityRole="button" accessibilityLabel="Save memory">
                {savingMemory ? <ActivityIndicator color={COLORS.background} /> : <Ionicons name="bookmark-outline" size={16} color={COLORS.background} />}
                <Text style={styles.saveMemoryText}>{savingMemory ? 'Saving…' : 'Save fact'}</Text>
              </PressableScale>
            </View>

            <Text style={styles.sectionLabel}>STORED MEMORIES ({memoryFacts.length})</Text>
            {factsError ? <Text style={styles.inlineError}>{factsError}</Text> : null}
            {memoryFacts.length > 0 ? (
              <View style={styles.card}>
                {memoryFacts.map((fact, i) => (
                  <View key={fact.id} style={[styles.freeformRow, i === memoryFacts.length - 1 && styles.lastRow]}>
                    <View style={styles.memoryBullet}><Ionicons name="bookmark-outline" size={14} color={COLORS.textMuted} /></View>
                    <View style={styles.memoryCopy}>
                      <Text style={styles.freeformText}>{fact.fact}</Text>
                      <Text style={styles.memoryCategory}>{cap(fact.category)}</Text>
                    </View>
                    {pendingDeleteId === fact.id ? (
                      <View style={styles.deleteConfirm}>
                        <PressableScale
                          onPress={() => setPendingDeleteId(null)}
                          accessibilityRole="button"
                          accessibilityLabel="Cancel forgetting this fact"
                        >
                          <Text style={styles.cancelDeleteText}>Keep</Text>
                        </PressableScale>
                        <PressableScale
                          onPress={() => void forgetMemory(fact)}
                          disabled={deletingMemoryId === fact.id}
                          accessibilityRole="button"
                          accessibilityLabel="Confirm forget saved memory"
                        >
                          <Text style={styles.confirmDeleteText}>
                            {deletingMemoryId === fact.id ? 'Forgetting…' : 'Forget'}
                          </Text>
                        </PressableScale>
                      </View>
                    ) : (
                      <PressableScale
                        onPress={() => setPendingDeleteId(fact.id)}
                        disabled={Boolean(deletingMemoryId)}
                        accessibilityRole="button"
                        accessibilityLabel="Forget saved memory"
                        style={styles.forgetButton}
                      >
                        <Ionicons name="trash-outline" size={16} color={COLORS.recoveryLow} />
                      </PressableScale>
                    )}
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.card}><Text style={styles.emptyHint}>No saved facts yet. Add one above, or enable automatic memory.</Text></View>
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

function MemoryRow({ icon, label, value, last, valueColor }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; value: string; last?: boolean; valueColor?: string;
}) {
  return (
    <View style={[styles.row, last && styles.lastRow]}>
      <View style={styles.rowLeft}>
        <Ionicons name={icon} size={15} color={COLORS.textMuted} />
        <Text style={styles.rowLabel}>{label}</Text>
      </View>
      <Text style={[styles.rowValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  flexFill: { flex: 1, minHeight: 0 },
  header: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 13, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  headerTitleWrap: { flex: 1, gap: 2 },
  title: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 20, lineHeight: 25 },
  headerSubtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14 },
  closeButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 28 },
  stateText: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  retryButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: COLORS.primaryGreen },
  retryText: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold, fontSize: 12 },
  list: { paddingHorizontal: 20, paddingTop: 18 },
  introTextBlock: { gap: 5, paddingBottom: 17, marginBottom: 18, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  introTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 17, lineHeight: 22 },
  introText: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 17 },
  sectionLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 7, marginTop: 14 },
  preferenceCard: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, marginBottom: 4, borderBottomWidth: 1, borderBottomColor: COLORS.border, backgroundColor: 'transparent' },
  preferenceDisabled: { opacity: 0.75 },
  preferenceCopy: { flex: 1, minWidth: 0, gap: 7 },
  preferenceTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  preferenceTitle: { flex: 1, minWidth: 140, color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 13, lineHeight: 18 },
  preferenceDescription: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15 },
  statusPillText: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8 },
  statusPillTextOn: { color: COLORS.primaryGreen },
  toggleTrack: { width: 48, height: 28, borderRadius: 999, backgroundColor: COLORS.borderLight, padding: 3, justifyContent: 'center', alignItems: 'flex-start' },
  toggleTrackOn: { backgroundColor: alpha(COLORS.primaryGreen, 0.28), alignItems: 'flex-end' },
  toggleThumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: COLORS.textSecondary },
  toggleThumbOn: { backgroundColor: COLORS.primaryGreen },
  inlineError: { color: COLORS.recoveryLow, fontFamily: FONTS.medium, fontSize: 10, lineHeight: 15, marginTop: 6 },
  privacyNote: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15, marginBottom: 14, marginLeft: 2 },
  card: { backgroundColor: 'transparent', borderRadius: 0, borderWidth: 0, padding: 0, marginBottom: 18 },
  emptyHint: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 17, paddingVertical: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  lastRow: { borderBottomWidth: 0 },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1, minWidth: 0 },
  rowLabel: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 12 },
  rowValue: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 12, maxWidth: '58%', textAlign: 'right' },
  memoryInput: { minHeight: 78, marginTop: 4, color: COLORS.text, fontFamily: FONTS.regular, fontSize: 13, lineHeight: 19, paddingHorizontal: 0, paddingVertical: 11, backgroundColor: 'transparent', borderRadius: 0, borderWidth: 0, borderBottomWidth: 1, borderBottomColor: COLORS.border, textAlignVertical: 'top' },
  saveMemoryButton: { minHeight: 44, marginTop: 12, marginBottom: 8, paddingHorizontal: 15, borderRadius: 10, backgroundColor: COLORS.primaryGreen, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'flex-start' },
  saveMemoryText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 11 },
  freeformRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  memoryBullet: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  memoryCopy: { flex: 1, minWidth: 0, gap: 4 },
  freeformText: { color: COLORS.text, fontFamily: FONTS.medium, fontSize: 12, lineHeight: 18 },
  memoryCategory: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.7 },
  forgetButton: { width: 34, height: 34, borderRadius: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  deleteConfirm: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  cancelDeleteText: { color: COLORS.textMuted, fontFamily: FONTS.semibold, fontSize: 10 },
  confirmDeleteText: { color: COLORS.recoveryLow, fontFamily: FONTS.bold, fontSize: 10 },
});
