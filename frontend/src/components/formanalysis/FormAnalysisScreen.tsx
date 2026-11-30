import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import PressableScale from '../ui/PressableScale';
import Reveal from '../shared/Reveal';
import ExerciseMuscleScene from '../coach/ExerciseMuscleScene';

type Movement = {
  key: string;
  name: string;
  equipment: string;
  muscles: string[];
  phases: Array<{ key: string; label: string; cue: string; detail: string }>;
  checkpoints: string[];
  coachPrompt: string;
};

const MOVEMENTS: Movement[] = [
  {
    key: 'squat',
    name: 'Barbell squat',
    equipment: 'Barbell · Rack',
    muscles: ['quads', 'glutes', 'hamstrings', 'core'],
    phases: [
      { key: 'setup', label: 'Set up', cue: 'Build a stable base.', detail: 'Set your stance, brace your trunk and keep the bar balanced over the mid-foot before you move.' },
      { key: 'lower', label: 'Descend', cue: 'Move with control.', detail: 'Bend hips and knees together. Let the knees track in the same direction as the toes.' },
      { key: 'bottom', label: 'Bottom', cue: 'Keep the brace.', detail: 'Stay balanced through the whole foot. Use only the depth you can control without losing position.' },
      { key: 'drive', label: 'Stand', cue: 'Drive the floor away.', detail: 'Push through the floor and return to standing without letting the knees collapse inward.' },
    ],
    checkpoints: ['Tripod foot stays grounded', 'Knees track with the toes', 'Brace stays firm through the descent', 'No forced depth or painful range'],
    coachPrompt: 'Coach, help me refine my barbell squat setup, depth and knee tracking using my current training plan and injury profile.',
  },
  {
    key: 'deadlift',
    name: 'Conventional deadlift',
    equipment: 'Barbell',
    muscles: ['back', 'lats', 'glutes', 'hamstrings', 'core'],
    phases: [
      { key: 'setup', label: 'Set up', cue: 'Bring the bar close.', detail: 'Place the bar over the mid-foot, bring your shins close, hinge at the hips and brace before lifting.' },
      { key: 'lower', label: 'Break floor', cue: 'Push through the floor.', detail: 'Keep the bar close to your legs while the hips and shoulders rise together.' },
      { key: 'bottom', label: 'Knee pass', cue: 'Keep the trunk organised.', detail: 'Maintain a braced trunk and keep the bar path close instead of drifting forward.' },
      { key: 'drive', label: 'Lock out', cue: 'Stand tall, not backward.', detail: 'Finish with hips and knees extended. Avoid leaning back or shrugging to complete the rep.' },
    ],
    checkpoints: ['Bar begins over the mid-foot', 'Lats stay engaged and bar stays close', 'Hips and shoulders rise together', 'Finish tall without lumbar overextension'],
    coachPrompt: 'Coach, review the deadlift technique cues for my current strength level and available equipment.',
  },
  {
    key: 'bench',
    name: 'Barbell bench press',
    equipment: 'Bench · Barbell',
    muscles: ['chest', 'shoulders', 'triceps'],
    phases: [
      { key: 'setup', label: 'Set up', cue: 'Create a stable platform.', detail: 'Set your upper back against the bench, plant your feet and grip the bar evenly.' },
      { key: 'lower', label: 'Lower', cue: 'Control the bar path.', detail: 'Lower smoothly toward the lower chest while keeping wrists stacked above the forearms.' },
      { key: 'bottom', label: 'Touch', cue: 'Pause without collapsing.', detail: 'Keep the shoulder position stable. Use a touch point that feels controlled and pain-free.' },
      { key: 'drive', label: 'Press', cue: 'Press back and up.', detail: 'Drive the bar smoothly toward the start position without bouncing it off the chest.' },
    ],
    checkpoints: ['Shoulder blades stay set', 'Wrists stack over forearms', 'Elbows remain controlled', 'No bouncing or painful shoulder range'],
    coachPrompt: 'Coach, help me check my bench press setup, grip and bar path against my logged training history.',
  },
  {
    key: 'pushup',
    name: 'Push-up',
    equipment: 'Bodyweight',
    muscles: ['chest', 'shoulders', 'triceps', 'core'],
    phases: [
      { key: 'setup', label: 'Set up', cue: 'Make one straight line.', detail: 'Stack hands under the shoulders and brace the abdomen so hips do not sag.' },
      { key: 'lower', label: 'Lower', cue: 'Move as one unit.', detail: 'Bend the elbows under control while the chest and hips travel together.' },
      { key: 'bottom', label: 'Bottom', cue: 'Keep shoulder control.', detail: 'Stop at the deepest position you can own without losing trunk alignment.' },
      { key: 'drive', label: 'Press', cue: 'Push the floor away.', detail: 'Press back to the start while keeping ribs and hips connected.' },
    ],
    checkpoints: ['Hands stay under the shoulder line', 'Ribs and hips move together', 'Elbows do not flare uncontrollably', 'Use an incline if the full variation is not controlled'],
    coachPrompt: 'Coach, help me progress my push-up variation safely and choose a suitable rep target.',
  },
];

const PHASES = ['setup', 'lower', 'bottom', 'drive'] as const;

export default function FormAnalysisScreen() {
  const insets = useSafeAreaInsets();
  const responsive = useResponsiveLayout();
  const [movementKey, setMovementKey] = useState('squat');
  const [phaseKey, setPhaseKey] = useState<(typeof PHASES)[number]>('setup');
  const movement = useMemo(() => MOVEMENTS.find((item) => item.key === movementKey) || MOVEMENTS[0], [movementKey]);
  const phase = movement.phases.find((item) => item.key === phaseKey) || movement.phases[0];

  const askCoach = () => {
    router.push({
      pathname: '/(tabs)/coach',
      params: { prompt: movement.coachPrompt },
    } as any);
  };

  return (
    <View style={styles.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 14,
            paddingBottom: Math.max(insets.bottom, 18) + 34,
            paddingHorizontal: responsive.gutter,
            maxWidth: responsive.pageMaxWidth,
          },
        ]}
      >
        <View style={styles.header}>
          <Text style={styles.eyebrow}>VYRN PERFORMANCE LAB</Text>
          <Text style={styles.title}>3D movement studio</Text>
          <Text style={styles.subtitle}>Explore the muscles involved and work through the key technique checkpoints for each movement.</Text>
        </View>

        <Reveal>
          <View style={styles.modelCard}>
            <View style={styles.modelTopline}>
              <View>
                <Text style={styles.modelEyebrow}>INTERACTIVE ANATOMY</Text>
                <Text style={styles.modelTitle}>{movement.name}</Text>
              </View>
              <View style={styles.modelBadge}>
                <Ionicons name="cube-outline" size={13} color={COLORS.primaryGreen} />
                <Text style={styles.modelBadgeText}>3D VIEW</Text>
              </View>
            </View>
            <View style={styles.modelViewport}>
              <View style={styles.modelHalo} />
              <ExerciseMuscleScene muscles={movement.muscles} size={235} />
              <View style={styles.modelCaption}>
                <Ionicons name="hand-left-outline" size={12} color={COLORS.textMuted} />
                <Text style={styles.modelCaptionText}>Rotate the model to inspect the highlighted muscle groups</Text>
              </View>
            </View>
            <View style={styles.targetMuscles}>
              {movement.muscles.map((muscle) => (
                <View key={muscle} style={styles.muscleChip}>
                  <View style={styles.muscleDot} />
                  <Text style={styles.muscleChipText}>{muscle.replace(/_/g, ' ')}</Text>
                </View>
              ))}
            </View>
          </View>
        </Reveal>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>CHOOSE A MOVEMENT</Text>
            <Text style={styles.sectionTitle}>Technique reference</Text>
          </View>
          <Text style={styles.equipment}>{movement.equipment}</Text>
        </View>
        <View style={styles.movementGrid}>
          {MOVEMENTS.map((item) => {
            const selected = item.key === movementKey;
            return (
              <PressableScale
                key={item.key}
                style={[styles.movementButton, selected && styles.movementButtonActive]}
                onPress={() => {
                  setMovementKey(item.key);
                  setPhaseKey('setup');
                }}
                accessibilityRole="button"
              >
                <Text style={[styles.movementButtonText, selected && styles.movementButtonTextActive]}>{item.name}</Text>
                {selected ? <Ionicons name="checkmark-circle" size={15} color={COLORS.primaryGreen} /> : null}
              </PressableScale>
            );
          })}
        </View>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>REP BREAKDOWN</Text>
            <Text style={styles.sectionTitle}>Movement phases</Text>
          </View>
        </View>
        <View style={styles.phaseRow}>
          {movement.phases.map((item, index) => {
            const selected = item.key === phaseKey;
            return (
              <PressableScale
                key={item.key}
                style={[styles.phaseButton, selected && styles.phaseButtonActive]}
                onPress={() => setPhaseKey(item.key as (typeof PHASES)[number])}
              >
                <Text style={[styles.phaseIndex, selected && styles.phaseTextActive]}>0{index + 1}</Text>
                <Text style={[styles.phaseText, selected && styles.phaseTextActive]}>{item.label}</Text>
              </PressableScale>
            );
          })}
        </View>

        <View style={styles.phaseCard}>
          <View style={styles.phaseCardTop}>
            <View style={styles.phaseStep}><Text style={styles.phaseStepText}>{String(PHASES.indexOf(phaseKey) + 1).padStart(2, '0')}</Text></View>
            <Text style={styles.phaseCue}>{phase.cue}</Text>
          </View>
          <Text style={styles.phaseDetail}>{phase.detail}</Text>
        </View>

        <View style={styles.checkCard}>
          <View style={styles.checkHeader}>
            <Ionicons name="shield-checkmark-outline" size={17} color={COLORS.primaryGreen} />
            <Text style={styles.checkTitle}>Technique checkpoints</Text>
          </View>
          {movement.checkpoints.map((item, index) => (
            <View key={item} style={styles.checkRow}>
              <Text style={styles.checkNumber}>{String(index + 1).padStart(2, '0')}</Text>
              <Text style={styles.checkText}>{item}</Text>
            </View>
          ))}
        </View>

        <PressableScale style={styles.coachButton} onPress={askCoach}>
          <View style={styles.coachButtonIcon}><Ionicons name="sparkles" size={17} color={COLORS.background} /></View>
          <View style={styles.coachButtonCopy}>
            <Text style={styles.coachButtonTitle}>Discuss this movement with VYRN Coach</Text>
            <Text style={styles.coachButtonSubtitle}>Opens a Coach prompt using your current profile and training context</Text>
          </View>
          <Ionicons name="arrow-forward" size={17} color={COLORS.primaryGreen} />
        </PressableScale>

        <View style={styles.disclaimer}>
          <Ionicons name="information-circle-outline" size={16} color={COLORS.recoveryMed} />
          <Text style={styles.disclaimerText}>
            This is a guided 3D anatomy and technique reference. It does not analyse uploaded video, track your joints or generate a camera-based form score. VYRN will label those results only after a validated pose-estimation pipeline is connected.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { width: '100%', alignSelf: 'center' },
  header: { gap: 5, marginBottom: 16 },
  eyebrow: { color: COLORS.primaryBlue, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 1.45 },
  title: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 27, lineHeight: 33, letterSpacing: -0.6 },
  subtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 18, maxWidth: 410 },
  modelCard: { borderRadius: 21, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, padding: 15, marginBottom: 23, overflow: 'hidden' },
  modelTopline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modelEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 8, letterSpacing: 1.1 },
  modelTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 18, marginTop: 3 },
  modelBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, backgroundColor: alpha(COLORS.primaryGreen, 0.08), borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.22) },
  modelBadgeText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 8, letterSpacing: 0.8 },
  modelViewport: { alignItems: 'center', justifyContent: 'center', minHeight: 245, marginTop: 5, position: 'relative' },
  modelHalo: { position: 'absolute', width: 190, height: 190, borderRadius: 95, borderWidth: 1, borderColor: alpha(COLORS.primaryBlue, 0.16), backgroundColor: alpha(COLORS.primaryBlue, 0.025) },
  modelCaption: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center', marginTop: -3 },
  modelCaptionText: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 9 },
  targetMuscles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12, marginTop: 6 },
  muscleChip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.border },
  muscleDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.primaryGreen },
  muscleChipText: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 9, textTransform: 'capitalize' },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 11, marginTop: 4 },
  sectionEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 8, letterSpacing: 1.15 },
  sectionTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 18, marginTop: 3 },
  equipment: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 9 },
  movementGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 19 },
  movementButton: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, minHeight: 41 },
  movementButtonActive: { borderColor: alpha(COLORS.primaryGreen, 0.48), backgroundColor: alpha(COLORS.primaryGreen, 0.08) },
  movementButtonText: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 10 },
  movementButtonTextActive: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold },
  phaseRow: { flexDirection: 'row', gap: 7, marginBottom: 10 },
  phaseButton: { flex: 1, minWidth: 0, minHeight: 49, borderRadius: 12, paddingHorizontal: 6, justifyContent: 'center', alignItems: 'center', gap: 3, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  phaseButtonActive: { backgroundColor: alpha(COLORS.primaryGreen, 0.09), borderColor: alpha(COLORS.primaryGreen, 0.4) },
  phaseIndex: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 7, letterSpacing: 0.7 },
  phaseText: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 9 },
  phaseTextActive: { color: COLORS.primaryGreen },
  phaseCard: { backgroundColor: COLORS.cardElevated, borderRadius: 15, borderWidth: 1, borderColor: COLORS.borderLight, padding: 15, marginBottom: 16, gap: 9 },
  phaseCardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  phaseStep: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(COLORS.primaryGreen, 0.12) },
  phaseStepText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10 },
  phaseCue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 16, flex: 1 },
  phaseDetail: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 18 },
  checkCard: { backgroundColor: COLORS.card, borderRadius: 17, borderWidth: 1, borderColor: COLORS.border, padding: 15, marginBottom: 14 },
  checkHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 7 },
  checkTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 15 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 38, borderTopWidth: 1, borderTopColor: COLORS.border },
  checkNumber: { color: COLORS.primaryBlue, fontFamily: FONTS.numericSemibold, fontSize: 10 },
  checkText: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, flex: 1 },
  coachButton: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.25), backgroundColor: alpha(COLORS.primaryGreen, 0.06), marginBottom: 13 },
  coachButtonIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: COLORS.primaryGreen, alignItems: 'center', justifyContent: 'center' },
  coachButtonCopy: { flex: 1, gap: 3 },
  coachButtonTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  coachButtonSubtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 9, lineHeight: 13 },
  disclaimer: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: 13, backgroundColor: alpha(COLORS.recoveryMed, 0.07), borderWidth: 1, borderColor: alpha(COLORS.recoveryMed, 0.22) },
  disclaimerText: { flex: 1, color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 9, lineHeight: 14 },
});
