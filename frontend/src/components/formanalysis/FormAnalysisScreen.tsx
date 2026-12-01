import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS, alpha } from '../../theme/colors';
import { formAnalysisApi, type FormAnalysisResult } from '../../utils/api';
import { FONTS } from '../../theme/typography';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { confirmAsync } from '../../utils/confirm';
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
  const [recording, setRecording] = useState(false);
  const [analysisConsent, setAnalysisConsent] = useState(false);
  const [analysis, setAnalysis] = useState<FormAnalysisResult | null>(null);
  const [history, setHistory] = useState<FormAnalysisResult[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [deletingAnalysisId, setDeletingAnalysisId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void formAnalysisApi.history(5)
      .then((response) => {
        if (active) setHistory(response.data.items || []);
      })
      .catch(() => undefined)
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, []);

  const recordAndAnalyze = async () => {
    if (recording) return;
    if (!analysisConsent) {
      Alert.alert(
        'Consent required',
        'Choose the consent option below before recording. Your clip will be uploaded for temporary pose processing, then deleted; only the derived metrics and coaching cues are saved.',
      );
      return;
    }
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setAnalysisConsent(false);
      Alert.alert(
        'Camera access needed',
        'Allow camera access to record a short set for VYRN movement analysis.',
      );
      return;
    }

    setRecording(true);
    setAnalysis(null);
    try {
      const capture = await ImagePicker.launchCameraAsync({
        mediaTypes: ['videos'],
        videoMaxDuration: 30,
        quality: 0.7,
        allowsEditing: false,
      });
      if (capture.canceled || !capture.assets?.[0]) return;
      const asset = capture.assets[0];
      const durationMs = typeof asset.duration === 'number' ? asset.duration : 0;
      if (durationMs > 0 && (durationMs < 2000 || durationMs > 30000)) {
        Alert.alert('Clip length not supported', 'Record one complete set between 2 and 30 seconds.');
        return;
      }
      // The technique reference catalogue uses short UI keys. Translate
      // them to the strict API enum; never cast an unchecked UI string.
      const exerciseKey: FormAnalysisResult['exercise_key'] =
        movementKey === 'bench' ? 'bench_press'
          : movementKey === 'pushup' ? 'push_up'
            : movementKey as 'squat' | 'deadlift';
      const result = await formAnalysisApi.analyze(
        {
          uri: asset.uri,
          name: asset.fileName || 'vyrn-form-clip.mp4',
          type: asset.mimeType || 'video/mp4',
        },
        exerciseKey,
        analysisConsent,
      );
      setAnalysis(result.data);
      const past = await formAnalysisApi.history(5).catch(() => null);
      if (past) setHistory(past.data.items || []);
    } catch (error: any) {
      const detail = error?.response?.data?.detail || error?.message;
      Alert.alert(
        'Form analysis could not be completed',
        detail || 'Use a steady side view with your full body visible and try another short recording.',
      );
    } finally {
      setRecording(false);
      setAnalysisConsent(false);
    }
  };
  const movement = useMemo(() => MOVEMENTS.find((item) => item.key === movementKey) || MOVEMENTS[0], [movementKey]);
  const phase = movement.phases.find((item) => item.key === phaseKey) || movement.phases[0];

  const handleDeleteAnalysis = async (item: FormAnalysisResult) => {
    const confirmed = await confirmAsync(
      'Delete this movement analysis?',
      'The saved measurements and coaching cues will be removed from your private history. The original video is not stored.',
      'Delete analysis',
    );
    if (!confirmed) return;

    setDeletingAnalysisId(item.id);
    try {
      await formAnalysisApi.delete(item.id);
      setHistory((current) => current.filter((entry) => entry.id !== item.id));
      if (analysis?.id === item.id) setAnalysis(null);
    } catch (error: any) {
      Alert.alert(
        'Could not delete analysis',
        error?.response?.data?.detail || error?.message || 'Please try again.',
      );
    } finally {
      setDeletingAnalysisId(null);
    }
  };

  const askCoach = () => {
    const metrics = analysis
      ? Object.entries(analysis.metrics).map(([key, value]) => key + ': ' + (value == null ? 'unavailable' : value)).join('; ')
      : '';
    const cues = analysis
      ? analysis.coaching_cues.map((cue) => cue.title + ': ' + cue.detail).join(' | ')
      : '';
    const prompt = analysis
      ? [
          'Review this actual VYRN Vision Coach result as a read-only training discussion.',
          'Separate measured observations from possible explanations. Do not diagnose injury, infer pain or external load, certify technique as safe, or change my approved plan.',
          'Exercise: ' + analysis.exercise_label + ' (' + analysis.exercise_key + '). Camera view: ' + analysis.camera_view + '.',
          'Detected repetitions: ' + analysis.reps_counted + '. Clip length: ' + analysis.duration_seconds + ' seconds. Usable sampled frames: ' + analysis.sampled_frames + '.',
          'Pose landmark confidence: ' + analysis.confidence_pct + '%. This reflects landmark visibility and detection, not the probability that technique is correct.',
          'Movement consistency estimate: ' + (analysis.movement_score == null ? 'not scored because evidence was insufficient' : analysis.movement_score + '/100') + '.',
          'Measured metrics: ' + metrics,
          'Pose-model cues: ' + (cues || 'None returned.'),
          'Known limitations: ' + analysis.limitations.join(' '),
          'Explain what these measurements can and cannot tell me, then suggest one conservative technique focus and what additional evidence would improve the review.'
        ].join('\n')
      : movement.coachPrompt;
    router.push({
      pathname: '/(tabs)/coach',
      params: { prompt },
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
          <Text style={styles.eyebrow}>VYRN VISION COACH</Text>
          <Text style={styles.title}>Movement studio</Text>
          <Text style={styles.subtitle}>Record a set for pose-based feedback, then use the interactive 3D reference to understand the movement and its key technique checkpoints.</Text>
        </View>

        <View style={styles.captureCard}>
          <View style={styles.captureHeader}>
            <View style={styles.captureIcon}>
              <Ionicons name="videocam-outline" size={19} color={COLORS.primaryGreen} />
            </View>
            <View style={styles.captureCopy}>
              <Text style={styles.captureEyebrow}>RECORDED-SET POSE ANALYSIS</Text>
              <Text style={styles.captureTitle}>Record one set</Text>
              <Text style={styles.captureBody}>Capture 2–30 seconds from a side view. Keep your full body and the main joints visible.</Text>
            </View>
          </View>
          <View style={styles.captureGuide}>
            <Ionicons name="eye-outline" size={14} color={COLORS.primaryBlue} />
            <Text style={styles.captureGuideText}>Use a stable phone position, clear lighting and a full-body frame. Select the matching movement below before recording.</Text>
          </View>
          <PressableScale
            style={styles.consentRow}
            onPress={() => setAnalysisConsent((current) => !current)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: analysisConsent }}
            accessibilityLabel="Consent to upload this recorded clip for temporary pose processing. The raw clip is deleted after analysis."
          >
            <View style={[styles.consentBox, analysisConsent && styles.consentBoxChecked]}>
              {analysisConsent ? <Ionicons name="checkmark" size={13} color={COLORS.background} /> : null}
            </View>
            <View style={styles.consentCopy}>
              <Text style={styles.consentTitle}>I consent to temporary video processing</Text>
              <Text style={styles.consentDetail}>Required for this recording only. Raw video is deleted after analysis; derived metrics and cues are saved to your private history.</Text>
            </View>
          </PressableScale>
          <PressableScale
            style={[
              styles.captureButton,
              (recording || !analysisConsent) && styles.captureButtonBusy,
              !analysisConsent && styles.captureButtonDisabled,
            ]}
            onPress={() => void recordAndAnalyze()}
            disabled={recording || !analysisConsent}
          >
            {recording ? <ActivityIndicator size="small" color={COLORS.background} /> : <Ionicons name="radio-button-on" size={16} color={COLORS.background} />}
            <Text style={styles.captureButtonText}>
              {recording ? 'ANALYSING RECORDED SET…' : analysisConsent ? 'RECORD & ANALYSE SET' : 'CONSENT TO ENABLE CAMERA'}
            </Text>
            {!recording ? <Ionicons name="arrow-forward" size={16} color={COLORS.background} /> : null}
          </PressableScale>
          <Text style={styles.privacyNote}>You choose when to record. The clip is processed temporarily and deleted after analysis; only the measured metrics and coaching cues are saved to your private history.</Text>
          {analysis ? (
            <View style={styles.analysisResult}>
              <View style={styles.analysisTopline}>
                <View>
                  <Text style={styles.analysisEyebrow}>RECORDED MOVEMENT RESULT</Text>
                  <Text style={styles.analysisTitle}>{analysis.exercise_label}</Text>
                </View>
                <View style={styles.confidencePill}>
                  <Text style={styles.confidenceNumber}>{analysis.confidence_pct}%</Text>
                  <Text style={styles.confidenceLabel}>POSE CONFIDENCE</Text>
                </View>
              </View>
              <View style={styles.analysisMetrics}>
                <View style={styles.analysisMetric}>
                  <Text style={styles.analysisMetricValue}>{analysis.reps_counted}</Text>
                  <Text style={styles.analysisMetricLabel}>REPS DETECTED</Text>
                </View>
                <View style={styles.analysisDivider} />
                <View style={styles.analysisMetric}>
                  <Text style={styles.analysisMetricValue}>{analysis.movement_score == null ? '—' : analysis.movement_score + '/100'}</Text>
                  <Text style={styles.analysisMetricLabel}>MOVEMENT CONSISTENCY</Text>
                </View>
                <View style={styles.analysisDivider} />
                <View style={styles.analysisMetric}>
                  <Text style={styles.analysisMetricValue}>{analysis.duration_seconds.toFixed(1)}s</Text>
                  <Text style={styles.analysisMetricLabel}>CLIP LENGTH</Text>
                </View>
              </View>              <Text style={styles.analysisEvidenceNote}>
                {analysis.sampled_frames} usable frames · {analysis.duration_seconds.toFixed(1)}s captured. Pose confidence measures landmark visibility, not technique accuracy.
              </Text>
              {analysis.metrics.mean_bottom_angle_deg != null ? (
                <Text style={styles.metricNote}>Mean bottom joint angle: {analysis.metrics.mean_bottom_angle_deg}° · {String(analysis.metrics.primary_joint || 'joint')}</Text>
              ) : null}
              <View style={styles.cueList}>
                {analysis.coaching_cues.map((cue, index) => (
                  <View key={cue.kind + index} style={styles.cueRow}>
                    <Ionicons
                      name={cue.severity === 'positive' ? 'checkmark-circle-outline' : 'information-circle-outline'}
                      size={16}
                      color={cue.severity === 'positive' ? COLORS.recoveryHigh : COLORS.primaryBlue}
                    />
                    <View style={styles.cueCopy}>
                      <Text style={styles.cueTitle}>{cue.title}</Text>
                      <Text style={styles.cueDetail}>{cue.detail}</Text>
                    </View>
                  </View>
                ))}
              </View>
              <Text style={styles.modelNote}>{analysis.score_label}. Model: {analysis.model_version}. Camera angle and occlusion can affect 2D estimates.</Text>
            </View>
          ) : null}
          <View style={styles.captureDisclaimer}>
            <Ionicons name="shield-checkmark-outline" size={14} color={COLORS.recoveryMed} />
            <Text style={styles.captureDisclaimerText}>This is recorded-set pose analysis, not a live AR overlay, medical diagnosis or injury-risk prediction. Scores are withheld when pose confidence is insufficient.</Text>
          </View>
          <View style={styles.historyHeader}>
            <Text style={styles.historyTitle}>Recent analyses</Text>
            <Text style={styles.historyMeta}>{historyLoading ? 'LOADING' : history.length + ' SAVED'}</Text>
          </View>
          {history.length === 0 ? (
            <Text style={styles.historyEmpty}>Your saved movement checks will appear here.</Text>
          ) : history.slice(0, 3).map((item) => (
            <View key={item.id} style={styles.historyRow}>
              <View style={styles.historyDot} />
              <View style={styles.historyCopy}>
                <Text style={styles.historyExercise}>{item.exercise_label || item.exercise_key}</Text>
                <Text style={styles.historyDate}>{item.reps_counted} reps · {new Date(item.created_at || Date.now()).toLocaleDateString()}</Text>
              </View>
              <Text style={styles.historyScore}>{item.movement_score == null ? '—' : item.movement_score + '/100'}</Text>
              <PressableScale
                style={styles.historyDelete}
                onPress={() => void handleDeleteAnalysis(item)}
                disabled={deletingAnalysisId === item.id}
                accessibilityRole="button"
                accessibilityLabel={'Delete ' + (item.exercise_label || item.exercise_key) + ' movement analysis'}
                accessibilityState={{ disabled: deletingAnalysisId === item.id }}
              >
                {deletingAnalysisId === item.id
                  ? <ActivityIndicator size="small" color={COLORS.textMuted} />
                  : <Ionicons name="trash-outline" size={15} color={COLORS.textMuted} />}
              </PressableScale>
            </View>
          ))}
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
  eyebrow: { color: COLORS.primaryBlue, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.45 },
  title: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 27, lineHeight: 33, letterSpacing: -0.6 },
  subtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 18, maxWidth: 410 },
  captureCard: { borderRadius: 20, backgroundColor: COLORS.backgroundTop, borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.28), padding: 15, marginBottom: 22, gap: 11 },
  captureHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  captureIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(COLORS.primaryGreen, 0.1), borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.24) },
  captureCopy: { flex: 1, gap: 4 },
  captureEyebrow: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1 },
  captureTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 18 },
  captureBody: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 15 },
  captureGuide: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, backgroundColor: COLORS.card, borderRadius: 11, padding: 10 },
  captureGuideText: { color: COLORS.textSecondary, flex: 1, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14 },
  captureButton: { minHeight: 46, borderRadius: 13, paddingHorizontal: 13, backgroundColor: COLORS.primaryGreen, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  captureButtonBusy: { opacity: 0.7, justifyContent: 'center' },
  captureButtonDisabled: { backgroundColor: COLORS.textDim },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 11, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card },
  consentBox: { width: 21, height: 21, borderRadius: 6, borderWidth: 1, borderColor: COLORS.textMuted, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  consentBoxChecked: { backgroundColor: COLORS.primaryGreen, borderColor: COLORS.primaryGreen },
  consentCopy: { flex: 1, gap: 4 },
  consentTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  consentDetail: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14 },
  captureButtonText: { flex: 1, color: COLORS.background, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.7 },
  privacyNote: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 13 },
  analysisResult: { gap: 10, padding: 13, borderRadius: 15, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.borderLight },
  analysisTopline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  analysisEyebrow: { color: COLORS.primaryBlue, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1 },
  analysisTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 16, marginTop: 3 },
  confidencePill: { backgroundColor: COLORS.cardElevated, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, alignItems: 'center' },
  confidenceNumber: { color: COLORS.primaryGreen, fontFamily: FONTS.numericBold, fontSize: 15 },
  confidenceLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.7 },
  analysisMetrics: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border },
  analysisMetric: { flex: 1, gap: 3, alignItems: 'center' },
  analysisMetricValue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 14 },
  analysisMetricLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, textAlign: 'center', letterSpacing: 0.5 },
  analysisDivider: { width: 1, height: 27, backgroundColor: COLORS.border },
  analysisEvidenceNote: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15, paddingTop: 8 },
  metricNote: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 10 },
  cueList: { gap: 9 },
  cueRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cueCopy: { flex: 1, gap: 2 },
  cueTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  cueDetail: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14 },
  modelNote: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 11 },
  captureDisclaimer: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, padding: 9, borderRadius: 11, backgroundColor: alpha(COLORS.recoveryMed, 0.06), borderWidth: 1, borderColor: alpha(COLORS.recoveryMed, 0.16) },
  captureDisclaimerText: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 13, flex: 1 },
  historyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  historyTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 12 },
  historyMeta: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8 },
  historyEmpty: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 7, borderTopWidth: 1, borderTopColor: COLORS.border },
  historyDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: COLORS.primaryGreen },
  historyCopy: { flex: 1, gap: 2 },
  historyExercise: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  historyDate: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10 },
  historyScore: { color: COLORS.primaryGreen, fontFamily: FONTS.numericSemibold, fontSize: 11 },
  historyDelete: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.border },
  modelCard: { borderRadius: 21, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, padding: 15, marginBottom: 23, overflow: 'hidden' },
  modelTopline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modelEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.1 },
  modelTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 18, marginTop: 3 },
  modelBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, backgroundColor: alpha(COLORS.primaryGreen, 0.08), borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.22) },
  modelBadgeText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.8 },
  modelViewport: { alignItems: 'center', justifyContent: 'center', minHeight: 245, marginTop: 5, position: 'relative' },
  modelHalo: { position: 'absolute', width: 190, height: 190, borderRadius: 95, borderWidth: 1, borderColor: alpha(COLORS.primaryBlue, 0.16), backgroundColor: alpha(COLORS.primaryBlue, 0.025) },
  modelCaption: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center', marginTop: -3 },
  modelCaptionText: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10 },
  targetMuscles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12, marginTop: 6 },
  muscleChip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.border },
  muscleDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.primaryGreen },
  muscleChipText: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 10, textTransform: 'capitalize' },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 11, marginTop: 4 },
  sectionEyebrow: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.15 },
  sectionTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 18, marginTop: 3 },
  equipment: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 10 },
  movementGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 19 },
  movementButton: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, minHeight: 41 },
  movementButtonActive: { borderColor: alpha(COLORS.primaryGreen, 0.48), backgroundColor: alpha(COLORS.primaryGreen, 0.08) },
  movementButtonText: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 11 },
  movementButtonTextActive: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold },
  phaseRow: { flexDirection: 'row', gap: 7, marginBottom: 10 },
  phaseButton: { flex: 1, minWidth: 0, minHeight: 49, borderRadius: 12, paddingHorizontal: 6, justifyContent: 'center', alignItems: 'center', gap: 3, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  phaseButtonActive: { backgroundColor: alpha(COLORS.primaryGreen, 0.09), borderColor: alpha(COLORS.primaryGreen, 0.4) },
  phaseIndex: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 0.7 },
  phaseText: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 10 },
  phaseTextActive: { color: COLORS.primaryGreen },
  phaseCard: { backgroundColor: COLORS.cardElevated, borderRadius: 15, borderWidth: 1, borderColor: COLORS.borderLight, padding: 15, marginBottom: 16, gap: 9 },
  phaseCardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  phaseStep: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(COLORS.primaryGreen, 0.12) },
  phaseStepText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 11 },
  phaseCue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 16, flex: 1 },
  phaseDetail: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 18 },
  checkCard: { backgroundColor: COLORS.card, borderRadius: 17, borderWidth: 1, borderColor: COLORS.border, padding: 15, marginBottom: 14 },
  checkHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 7 },
  checkTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 15 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 38, borderTopWidth: 1, borderTopColor: COLORS.border },
  checkNumber: { color: COLORS.primaryBlue, fontFamily: FONTS.numericSemibold, fontSize: 11 },
  checkText: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 11, flex: 1 },
  coachButton: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.25), backgroundColor: alpha(COLORS.primaryGreen, 0.06), marginBottom: 13 },
  coachButtonIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: COLORS.primaryGreen, alignItems: 'center', justifyContent: 'center' },
  coachButtonCopy: { flex: 1, gap: 3 },
  coachButtonTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  coachButtonSubtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 13 },
  disclaimer: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: 13, backgroundColor: alpha(COLORS.recoveryMed, 0.07), borderWidth: 1, borderColor: alpha(COLORS.recoveryMed, 0.22) },
  disclaimerText: { flex: 1, color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14 },
});
