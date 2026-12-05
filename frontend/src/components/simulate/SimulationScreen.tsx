import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ImageBackground,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { simulationApi, describeApiError } from '../../utils/api';
import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import { HOME_HERO_IMAGE } from '../../assets/homeHeroImage';
import ExerciseMuscleScene from '../coach/ExerciseMuscleScene';
import PressableScale from '../ui/PressableScale';
import Reveal from '../shared/Reveal';

type ScenarioId = 'protein' | 'missWorkouts' | 'sleep' | 'calSurplus';
type MovementId = 'squat' | 'bench' | 'deadlift' | 'pushup';

interface Scenario {
  id: ScenarioId;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  detail: string;
}

interface SimMetric {
  label: string;
  value: string;
  positive: boolean | null;
}

interface SimResult {
  headline: string;
  metrics: SimMetric[];
  confidence: number;
  timeline: string;
  recommendation: string;
  has_data?: boolean;
  data_note?: string;
  n_points?: number;
}

const SCENARIOS: Scenario[] = [
  { id: 'protein', icon: 'nutrition-outline', label: 'Protein +30 g/day', detail: 'Raise daily protein intake' },
  { id: 'missWorkouts', icon: 'calendar-outline', label: 'Miss 2 workouts/week', detail: 'Explore a lower training frequency' },
  { id: 'sleep', icon: 'moon-outline', label: 'Sleep +1 hour/night', detail: 'Explore a longer sleep window' },
  { id: 'calSurplus', icon: 'flame-outline', label: 'Energy intake +300 kcal', detail: 'Explore a modest daily surplus' },
];

const MOVEMENTS: Array<{
  id: MovementId;
  label: string;
  muscles: string[];
}> = [
  { id: 'squat', label: 'Squat', muscles: ['quads', 'glutes', 'hamstrings', 'core'] },
  { id: 'bench', label: 'Bench press', muscles: ['chest', 'shoulders', 'triceps'] },
  { id: 'deadlift', label: 'Deadlift', muscles: ['back', 'lats', 'glutes', 'hamstrings', 'core'] },
  { id: 'pushup', label: 'Push-up', muscles: ['chest', 'shoulders', 'triceps', 'core'] },
];

function WeeksSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <View style={styles.slider}>
      {Array.from({ length: 12 }, (_, index) => index + 1).map((step) => (
        <PressableScale
          key={step}
          style={[styles.sliderStep, { backgroundColor: step <= value ? COLORS.primaryGreen : COLORS.border }, step === value && styles.sliderStepActive]}
          onPress={() => onChange(step)}
          accessibilityRole="button"
          accessibilityLabel={String(step) + (step === 1 ? ' week' : ' weeks')}
        />
      ))}
    </View>
  );
}

function ResultMetric({ metric }: { metric: SimMetric }) {
  const color = metric.positive === true
    ? COLORS.recoveryHigh
    : metric.positive === false
      ? COLORS.recoveryLow
      : COLORS.text;
  return (
    <View style={styles.metricCell}>
      <Text style={styles.metricLabel}>{metric.label}</Text>
      <Text style={[styles.metricValue, { color }]}>{metric.value}</Text>
    </View>
  );
}

export default function SimulationScreen() {
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<ScenarioId>('protein');
  const [movement, setMovement] = useState<MovementId>('squat');
  const [weeks, setWeeks] = useState(4);
  const [result, setResult] = useState<SimResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedMovement = useMemo(
    () => MOVEMENTS.find((item) => item.id === movement) || MOVEMENTS[0],
    [movement],
  );

  const simulate = async () => {
    setLoading(true);
    setResult(null);
    setError(null);
    try {
      const response = await simulationApi.runScenario(selected, weeks);
      setResult(response.data as SimResult);
    } catch (err) {
      setError(describeApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 16) + 35 }]}
      >
        <View style={styles.topline}>
          <View>
            <Text style={styles.eyebrow}>VYRN PERFORMANCE LAB</Text>
            <Text style={styles.title}>Training simulation</Text>
            <Text style={styles.subtitle}>Explore scenarios using your recorded training and profile context.</Text>
          </View>
          <View style={styles.topIcon}>
            <Ionicons name="flask-outline" size={19} color={COLORS.primaryGreen} />
          </View>
        </View>

        <Reveal>
          <ImageBackground source={HOME_HERO_IMAGE} imageStyle={styles.heroImage} style={styles.hero}>
            <LinearGradient
              colors={['rgba(4,11,13,0.05)', 'rgba(4,11,13,0.58)', 'rgba(4,11,13,0.97)']}
              locations={[0, 0.43, 1]}
              style={StyleSheet.absoluteFillObject}
            />
            <View style={styles.heroCopy}>
              <Text style={styles.heroEyebrow}>MODEL YOUR NEXT MOVE</Text>
              <Text style={styles.heroTitle}>Test the scenario before you change the plan.</Text>
              <Text style={styles.heroBody}>These are directional estimates built from available records — not guarantees or medical predictions.</Text>
            </View>
          </ImageBackground>
        </Reveal>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>3D MOVEMENT REFERENCE</Text>
            <Text style={styles.sectionTitle}>{selectedMovement.label}</Text>
          </View>
          <View style={styles.modelBadge}>
            <Ionicons name="cube-outline" size={12} color={COLORS.primaryGreen} />
            <Text style={styles.modelBadgeText}>INTERACTIVE MODEL</Text>
          </View>
        </View>
        <View style={styles.modelCard}>
          <View style={styles.modelGlow} />
          <ExerciseMuscleScene muscles={selectedMovement.muscles} size={220} />
          <Text style={styles.modelHint}>Rotate the muscle model · choose a movement below</Text>
        </View>
        <View style={styles.movementRow}>
          {MOVEMENTS.map((item) => (
            <PressableScale
              key={item.id}
              style={[styles.movementChip, movement === item.id && styles.movementChipActive]}
              onPress={() => setMovement(item.id)}
            >
              <Text style={[styles.movementChipText, movement === item.id && styles.movementChipTextActive]}>{item.label}</Text>
            </PressableScale>
          ))}
        </View>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionEyebrow}>WHAT-IF ENGINE</Text>
            <Text style={styles.sectionTitle}>Choose a scenario</Text>
          </View>
          <Text style={styles.sectionMeta}>1–12 WEEKS</Text>
        </View>
        <View style={styles.scenarioGrid}>
          {SCENARIOS.map((scenario) => {
            const active = selected === scenario.id;
            return (
              <PressableScale
                key={scenario.id}
                style={[styles.scenarioCard, active && styles.scenarioCardActive]}
                onPress={() => setSelected(scenario.id)}
              >
                <View style={[styles.scenarioIcon, active && styles.scenarioIconActive]}>
                  <Ionicons name={scenario.icon} size={17} color={active ? COLORS.primaryGreen : COLORS.textMuted} />
                </View>
                <Text style={[styles.scenarioTitle, active && styles.scenarioTitleActive]}>{scenario.label}</Text>
                <Text style={styles.scenarioDetail}>{scenario.detail}</Text>
              </PressableScale>
            );
          })}
        </View>

        <View style={styles.horizonCard}>
          <View style={styles.horizonHeader}>
            <View>
              <Text style={styles.sectionEyebrow}>TIME HORIZON</Text>
              <Text style={styles.horizonTitle}>Project across {weeks} {weeks === 1 ? 'week' : 'weeks'}</Text>
            </View>
            <Text style={styles.horizonValue}>{weeks}W</Text>
          </View>
          <WeeksSlider value={weeks} onChange={setWeeks} />
          <View style={styles.horizonEdges}>
            <Text style={styles.horizonEdge}>1 WEEK</Text>
            <Text style={styles.horizonEdge}>12 WEEKS</Text>
          </View>
        </View>

        <PressableScale style={[styles.runButton, loading && styles.runButtonDisabled]} disabled={loading} onPress={() => void simulate()}>
          {loading ? <ActivityIndicator size="small" color={COLORS.background} /> : (
            <>
              <Ionicons name="flash" size={16} color={COLORS.background} />
              <Text style={styles.runButtonText}>RUN SCENARIO</Text>
              <Ionicons name="arrow-forward" size={16} color={COLORS.background} />
            </>
          )}
        </PressableScale>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={COLORS.primaryGreen} />
            <Text style={styles.loadingText}>Evaluating your recorded history…</Text>
          </View>
        ) : null}

        {error && !loading ? (
          <View style={styles.errorCard}>
            <Ionicons name="alert-circle-outline" size={18} color={COLORS.recoveryLow} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {result && !loading ? (
          <Reveal>
            <View style={styles.resultCard}>
              <View style={styles.resultTopline}>
                <Text style={styles.resultEyebrow}>SIMULATION RESULT</Text>
                <View style={styles.confidencePill}>
                  <Text style={styles.confidenceLabel}>CONFIDENCE</Text>
                  <Text style={styles.confidenceValue}>{result.confidence}%</Text>
                </View>
              </View>
              <Text style={styles.resultTitle}>{result.headline}</Text>
              {result.data_note ? (
                <View style={styles.dataNote}>
                  <Ionicons name={result.has_data ? 'analytics-outline' : 'information-circle-outline'} size={15} color={result.has_data ? COLORS.primaryBlue : COLORS.recoveryMed} />
                  <Text style={styles.dataNoteText}>{result.data_note}</Text>
                </View>
              ) : null}
              <View style={styles.metricsGrid}>
                {result.metrics.map((metric, index) => <ResultMetric key={metric.label + index} metric={metric} />)}
              </View>
              <View style={styles.resultSection}>
                <Text style={styles.resultSectionLabel}>TIMELINE</Text>
                <Text style={styles.resultSectionText}>{result.timeline}</Text>
              </View>
              <View style={styles.resultSection}>
                <Text style={styles.resultSectionLabel}>RECOMMENDATION</Text>
                <Text style={styles.resultSectionText}>{result.recommendation}</Text>
              </View>
              <Text style={styles.disclaimer}>
                Directional estimate, not a guarantee or medical prediction. Confidence reflects source coverage, not a statistical probability.
              </Text>
            </View>
          </Reveal>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 18, gap: 0 },
  topline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 17, gap: 12 },
  eyebrow: { color: COLORS.primaryBlue, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.4 },
  title: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 27, lineHeight: 33, marginTop: 4 },
  subtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 17, maxWidth: 360, marginTop: 4 },
  topIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  hero: { minHeight: 180, borderRadius: 19, overflow: 'hidden', backgroundColor: COLORS.backgroundTop, justifyContent: 'flex-end', marginBottom: 22 },
  heroImage: { borderRadius: 19 },
  heroCopy: { padding: 16, gap: 7 },
  heroEyebrow: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.2 },
  heroTitle: { color: '#FFFFFF', fontFamily: FONTS.numericBold, fontSize: 21, lineHeight: 27, maxWidth: 340 },
  heroBody: { color: 'rgba(255,255,255,0.82)', fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15, maxWidth: 370 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 10, marginTop: 3, gap: 10 },
  sectionEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.2 },
  sectionTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 17, lineHeight: 23, marginTop: 3 },
  sectionMeta: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8 },
  modelBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.2), backgroundColor: alpha(COLORS.primaryGreen, 0.06), paddingHorizontal: 8, paddingVertical: 5 },
  modelBadgeText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.6 },
  modelCard: { minHeight: 250, borderRadius: 20, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 10 },
  modelGlow: { position: 'absolute', width: 185, height: 185, borderRadius: 92, backgroundColor: alpha(COLORS.primaryBlue, 0.035), borderWidth: 1, borderColor: alpha(COLORS.primaryBlue, 0.15) },
  modelHint: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10, marginTop: -7, paddingBottom: 12 },
  movementRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 21 },
  movementChip: { paddingHorizontal: 10, paddingVertical: 9, borderRadius: 11, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card },
  movementChipActive: { borderColor: alpha(COLORS.primaryGreen, 0.46), backgroundColor: alpha(COLORS.primaryGreen, 0.08) },
  movementChipText: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 10 },
  movementChipTextActive: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold },
  scenarioGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginBottom: 16 },
  scenarioCard: { width: '48%', minHeight: 93, padding: 11, borderRadius: 15, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, gap: 5 },
  scenarioCardActive: { borderColor: alpha(COLORS.primaryGreen, 0.5), backgroundColor: alpha(COLORS.primaryGreen, 0.055) },
  scenarioIcon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: COLORS.cardElevated },
  scenarioIconActive: { backgroundColor: alpha(COLORS.primaryGreen, 0.1) },
  scenarioTitle: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 10, lineHeight: 14 },
  scenarioTitleActive: { color: COLORS.primaryGreen },
  scenarioDetail: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 12 },
  horizonCard: { backgroundColor: COLORS.card, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 14, marginBottom: 14 },
  horizonHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  horizonTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 14, marginTop: 3 },
  horizonValue: { color: COLORS.primaryGreen, fontFamily: FONTS.numericBold, fontSize: 19 },
  slider: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 14 },
  sliderStep: { flex: 1, height: 5, borderRadius: 4 },
  sliderStepActive: { height: 8 },
  horizonEdges: { flexDirection: 'row', justifyContent: 'space-between' },
  horizonEdge: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8 },
  runButton: { minHeight: 52, borderRadius: 14, backgroundColor: COLORS.primaryGreen, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  runButtonDisabled: { opacity: 0.55 },
  runButtonText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.7, flex: 1 },
  loadingCard: { marginTop: 14, minHeight: 80, borderRadius: 14, backgroundColor: COLORS.card, alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: COLORS.border },
  loadingText: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 10 },
  errorCard: { flexDirection: 'row', gap: 9, alignItems: 'center', marginTop: 14, borderRadius: 13, backgroundColor: COLORS.card, borderWidth: 1, borderColor: alpha(COLORS.recoveryLow, 0.25), padding: 12 },
  errorText: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15, flex: 1 },
  resultCard: { marginTop: 17, borderRadius: 18, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.borderLight, padding: 15, gap: 11 },
  resultTopline: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  resultEyebrow: { color: COLORS.primaryBlue, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.2 },
  confidencePill: { alignItems: 'flex-end', gap: 3, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 9, backgroundColor: COLORS.cardElevated },
  confidenceLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8 },
  confidenceValue: { color: COLORS.primaryGreen, fontFamily: FONTS.numericBold, fontSize: 16 },
  resultTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 18, lineHeight: 24 },
  dataNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10, borderRadius: 12, backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.border },
  dataNoteText: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14, flex: 1 },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border },
  metricCell: { width: '50%', paddingVertical: 12, paddingHorizontal: 5, gap: 4 },
  metricLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.7 },
  metricValue: { fontFamily: FONTS.numericSemibold, fontSize: 16 },
  resultSection: { gap: 4 },
  resultSectionLabel: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.9 },
  resultSectionText: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 17 },
  disclaimer: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 13 },
});
