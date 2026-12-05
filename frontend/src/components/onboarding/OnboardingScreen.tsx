import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  useWindowDimensions,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  ActivityIndicator,

} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  Easing,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { profileApi } from '../../utils/api';
import { actions, useStore } from '../../store';
import { storage } from '../../utils/storage';
import { queryClient } from '../../lib/queryClient';
import { qk } from '../../lib/queryKeys';
import { COLORS, alpha } from '../../theme/colors';


type Goal = 'cut' | 'bulk' | 'maintain' | 'recomp';
type Experience = 'beginner' | 'intermediate' | 'advanced' | 'elite';
type Location = 'home' | 'gym' | 'hybrid';
type CoachStyle = 'friendly' | 'supportive' | 'scientific' | 'strict' | 'military';

const EQUIPMENT_OPTIONS = [
  { value: 'bodyweight', label: 'Bodyweight' },
  { value: 'dumbbell', label: 'Dumbbells' },
  { value: 'resistance_bands', label: 'Resistance bands' },
  { value: 'barbell', label: 'Barbell' },
  { value: 'bench', label: 'Bench' },
  { value: 'kettlebell', label: 'Kettlebell' },
  { value: 'pull_up_bar', label: 'Pull-up bar' },
  { value: 'cable', label: 'Cable' },
  { value: 'machine', label: 'Machines' },
  { value: 'squat_rack', label: 'Squat rack' },
  { value: 'smith_machine', label: 'Smith machine' },
];

interface FormState {
  full_name: string;
  age: string;
  goal: Goal | null;
  experience_level: Experience | null;
  gym_or_home: Location | null;
  equipment: string[];
  workout_days_per_week: number;
  coach_style: CoachStyle | null;
}

const initialForm: FormState = {
  full_name: '',
  age: '',
  goal: null,
  experience_level: null,
  gym_or_home: null,
  equipment: [],
  workout_days_per_week: 3,
  coach_style: null,
};

// Ask only what the first safe training plan needs. Measurements, diet details
// and coaching preferences can be added later from Profile.
const SLIDE_COUNT = 2;
const SLIDE_LABELS = ['Goal & experience', 'Training schedule'];

// Parses "DD/MM/YYYY" into a Date, or null if it isn't a complete, real
// calendar date yet (e.g. still being typed, or "31/02/2000").
function parseDob(dob: string): Date | null {
  const match = dob.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  const date = new Date(year, month - 1, day);
  // Reject overflow dates that Date() silently rolls forward, e.g. Feb 31.
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

// Legacy drafts used a date of birth. Convert it once when restoring that
// draft; new onboarding asks only for age and never stores a full birth date.
function ageFromDob(dob: string): number | null {
  const date = parseDob(dob);
  if (!date) return null;
  const today = new Date();
  let age = today.getFullYear() - date.getFullYear();
  const hasHadBirthdayThisYear =
    today.getMonth() > date.getMonth() ||
    (today.getMonth() === date.getMonth() && today.getDate() >= date.getDate());
  if (!hasHadBirthdayThisYear) age -= 1;
  return age;
}

function isSlideValid(slide: number, form: FormState): boolean {
  switch (slide) {
    case 0: {
      const age = Number(form.age);
      return form.full_name.trim().length > 0
        && Number.isInteger(age) && age >= 13 && age <= 80
        && !!form.goal && !!form.experience_level;
    }
    case 1:
      return !!form.gym_or_home && form.workout_days_per_week >= 1 && form.workout_days_per_week <= 7;
    default:
      return false;
  }
}

function formFromProfile(profile: any): FormState {
  return {
    ...initialForm,
    full_name: String(profile?.full_name || ""),
    age: profile?.age == null ? "" : String(profile.age),
    goal: profile?.goal || null,
    experience_level: profile?.experience_level || null,
    gym_or_home: profile?.gym_or_home || null,
    equipment: Array.isArray(profile?.equipment) ? profile.equipment : [],
    workout_days_per_week: Number(profile?.workout_days_per_week) || 3,
    coach_style: profile?.coach_style || null,
  };
}

function onboardingDraftPayload(form: FormState): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    full_name: form.full_name.trim(),
    age: Number(form.age),
    goal: form.goal,
    experience_level: form.experience_level,
    gym_or_home: form.gym_or_home,
    equipment: form.equipment,
    workout_days_per_week: form.workout_days_per_week,
    coach_style: form.coach_style || 'friendly',
  };
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined && value !== null));
}

export default function OnboardingScreen() {
  const scrollRef = useRef<ScrollView>(null);
  const { width: screenWidth } = useWindowDimensions();
  const user = useStore((state) => state.user);
  const userId = String(user?.id || user?.user_id || "current");
  const draftStorageKey = `vyrn_onboarding_draft_v1:${userId}`;
  const draftWriteRef = useRef<Promise<void>>(Promise.resolve());
  const [draftReady, setDraftReady] = useState(false);
  const [slide, setSlide] = useState(0);
  const [form, setForm] = useState<FormState>(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Shown for ~700ms after a successful final submit, before navigating
  // away — a bare instant redirect reads as the app not having registered
  // the tap at all.
  const [showSuccess, setShowSuccess] = useState(false);

  // Restore the local draft before persisting anything. A damaged draft does
  // not block onboarding; saved server fields are a fallback on other devices.
  useEffect(() => {
    let active = true;
    const restoreDraft = async () => {
      let restoredLocalDraft = false;
      try {
        const raw = await storage.getItem(draftStorageKey);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved?.version === 1 && saved.form && typeof saved.form === "object") {
            const legacy = saved.form;
            const restoredAge = legacy.age != null
              ? String(legacy.age)
              : String(ageFromDob(String(legacy.dob || '')) ?? '');
            setForm({
              ...initialForm,
              full_name: typeof legacy.full_name === 'string' ? legacy.full_name : '',
              age: restoredAge,
              goal: ['cut', 'bulk', 'maintain', 'recomp'].includes(legacy.goal) ? legacy.goal : null,
              experience_level: ['beginner', 'intermediate', 'advanced', 'elite'].includes(legacy.experience_level)
                ? legacy.experience_level
                : null,
              gym_or_home: ['home', 'gym', 'hybrid'].includes(legacy.gym_or_home) ? legacy.gym_or_home : null,
              equipment: Array.isArray(legacy.equipment)
                ? legacy.equipment.filter((item: unknown): item is string => typeof item === 'string')
                : [],
              workout_days_per_week: Number.isFinite(Number(legacy.workout_days_per_week))
                ? Math.max(1, Math.min(7, Number(legacy.workout_days_per_week)))
                : initialForm.workout_days_per_week,
              coach_style: ['friendly', 'supportive', 'scientific', 'strict', 'military'].includes(legacy.coach_style)
                ? legacy.coach_style
                : null,
            });
            setSlide(Math.max(0, Math.min(SLIDE_COUNT - 1, Number(saved.slide) || 0)));
            restoredLocalDraft = true;
          }
        }
      } catch {
        // A damaged local draft must not prevent fresh onboarding.
      }

      if (!restoredLocalDraft) {
        try {
          const response = await profileApi.getMe();
          const savedProfile = response.data?.profile || {};
          if (savedProfile.id || savedProfile.full_name) setForm(formFromProfile(savedProfile));
        } catch {
          // The blank form remains usable when the network is unavailable.
        }
      }
      if (active) setDraftReady(true);
    };
    void restoreDraft();
    return () => { active = false; };
  }, [draftStorageKey]);

  useEffect(() => {
    if (!draftReady) return;
    scrollRef.current?.scrollTo({ x: slide * screenWidth, animated: false });
  }, [draftReady, screenWidth, slide]);

  useEffect(() => {
    const accountName = String(user?.full_name || '').trim();
    if (!draftReady || !accountName) return;
    setForm((current) => current.full_name.trim() ? current : { ...current, full_name: accountName });
  }, [draftReady, user?.full_name]);

  // SecureStore (native) / local device storage (web) keeps the latest
  // partially completed form and slide position, even before Next is tapped.
  useEffect(() => {
    if (!draftReady) return;
    const snapshot = JSON.stringify({ version: 1, slide, form });
    const timer = setTimeout(() => {
      draftWriteRef.current = draftWriteRef.current
        .catch(() => undefined)
        .then(() => storage.setItem(draftStorageKey, snapshot))
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(timer);
  }, [draftReady, draftStorageKey, form, slide]);

  // Subtle fade during slide transitions — dips opacity briefly instead of
  // the pager just snapping to the next screen instantly.
  const pagerOpacity = useSharedValue(1);

  const pagerFadeStyle = useAnimatedStyle(() => ({ opacity: pagerOpacity.value }));

  const goToSlide = useCallback((index: number) => {
    setSlide(index);
    pagerOpacity.value = withSequence(
      withTiming(0.35, { duration: 120, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) })
    );
    scrollRef.current?.scrollTo({ x: index * screenWidth, animated: true });
  }, [pagerOpacity, screenWidth]);

  const handleNext = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!isSlideValid(slide, form)) {
      setError(slide === 0
        ? 'Add your name, age, goal and experience to make the first plan safe and useful.'
        : 'Choose where you train so VYRN can keep the plan realistic.');
      return;
    }
    setError(null);
    Keyboard.dismiss();

    if (slide < SLIDE_COUNT - 1) {
      try {
        const response = await profileApi.saveOnboardingDraft(onboardingDraftPayload(form));
        const savedProfile = response.data || {};
        actions.updateProfile(savedProfile);
        queryClient.setQueryData(qk.profile.me(), (current: any) => ({
          ...(current || {}),
          profile: { ...(current?.profile || {}), ...savedProfile },
        }));
      } catch (draftError: any) {
        // Device-local progress remains available; don't trap the user offline.
        setError("Progress is saved on this device. Account sync is unavailable right now; it will retry when you continue.");
      }
      goToSlide(slide + 1);
      return;
    }

    // The first plan needs only a small, explicit set of athlete inputs.
    // Measurements and preferences remain optional profile details.
    setSubmitting(true);
    try {
      const res = await profileApi.onboard({
        full_name: form.full_name.trim(),
        age: Number(form.age),
        goal: form.goal,
        experience_level: form.experience_level,
        gym_or_home: form.gym_or_home,
        equipment: form.equipment,
        workout_days_per_week: form.workout_days_per_week,
        coach_style: form.coach_style || 'friendly',
      });
      try {
        await draftWriteRef.current;
        await storage.deleteItem(draftStorageKey);
      } catch {
        // The server's completed profile is authoritative if local cleanup fails.
      }
      // Previously the store was never updated here, so the Dashboard
      // (which reads profile.goal / profile.full_name from the store, not
      // from a fetch of its own) showed stale/empty values immediately
      // after onboarding until some other screen happened to call
      // profileApi.getMe(). The /onboard endpoint already returns the
      // saved row — use it directly instead of waiting on a second round trip.
      const savedProfile = res.data || {};
      const currentProfileData = queryClient.getQueryData<{
        profile?: Record<string, unknown>;
        injuries?: unknown[];
        personal_records?: unknown[];
      }>(qk.profile.me());
      const mergedProfile = { ...(currentProfileData?.profile || {}), ...savedProfile };
      const existingInjuries = Array.isArray(currentProfileData?.injuries) ? currentProfileData.injuries : [];
      const existingRecords = Array.isArray(currentProfileData?.personal_records)
        ? currentProfileData.personal_records
        : [];
      actions.setProfile(mergedProfile, existingInjuries, existingRecords);
      queryClient.setQueryData(qk.profile.me(), {
        ...(currentProfileData || {}),
        profile: mergedProfile,
        injuries: existingInjuries,
        personal_records: existingRecords,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.dashboard.all }),
        queryClient.invalidateQueries({ queryKey: qk.nutrition.all }),
      ]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSubmitting(false);
      setShowSuccess(true);
      setTimeout(() => router.replace('/(tabs)'), 700);
      return;
    } catch (e: any) {
      const detail = e?.response?.data?.detail;
      setError(
        typeof detail === 'string'
          ? detail
          : 'Something went wrong saving your profile. Check your connection and try again.'
      );
      setSubmitting(false);
    }
  }, [slide, form, goToSlide, draftStorageKey]);

  const handleBack = useCallback(() => {
    if (slide === 0) return;
    goToSlide(slide - 1);
  }, [slide, goToSlide]);

  // What the footer caption says beneath the ring button — premium apps
  // narrate what's happening instead of leaving a bare spinner to guess at.
  const footerCaption = submitting
    ? 'Saving your starting plan…'
    : !draftReady
    ? 'Restoring saved progress…'
    : 'You can add measurements and preferences later.';

  return (
    <View style={styles.bg}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <Animated.View style={[styles.pager, pagerFadeStyle]}>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        scrollEnabled={false}
        showsHorizontalScrollIndicator={false}
      >
        <View style={[styles.slide, { width: screenWidth }]}>
          <SlideWelcome form={form} setForm={setForm} />
        </View>
        <View style={[styles.slide, { width: screenWidth }]}>
          <SlideTraining form={form} setForm={setForm} />
        </View>
      </ScrollView>
      </Animated.View>

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <View style={styles.footer}>
        {/* Contextual progress: which section, not just how many dots ── */}
        <View style={styles.progressLabelRow}>
          <Text style={styles.progressLabel}>{SLIDE_LABELS[slide]}</Text>
          <Text style={styles.progressLabelMuted}>{slide + 1}/{SLIDE_COUNT}</Text>
        </View>
        <View style={styles.segments}>
          {Array.from({ length: SLIDE_COUNT }).map((_, i) => (
            <View key={i} style={[styles.segment, i <= slide && styles.segmentActive]} />
          ))}
        </View>

        {footerCaption && <Text style={styles.footerCaption}>{footerCaption}</Text>}

        <View style={styles.controlsRow}>
          <Pressable
            onPress={handleBack}
            disabled={slide === 0}
            style={[styles.backButton, slide === 0 && styles.backButtonHidden]}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={22} color={COLORS.textSecondary} />
          </Pressable>
          <Pressable
            onPress={handleNext}
            disabled={submitting || !draftReady}
            style={[styles.nextButton, submitting && styles.nextButtonBusy]}
            accessibilityRole="button"
            accessibilityLabel={slide === SLIDE_COUNT - 1 ? 'Build my plan' : 'Continue'}
          >
            {submitting
              ? <ActivityIndicator color={COLORS.background} />
              : <Text style={styles.nextButtonText}>{slide === SLIDE_COUNT - 1 ? 'Build my plan' : 'Continue'}</Text>}
            {!submitting && <Ionicons name="arrow-forward" size={18} color={COLORS.background} />}
          </Pressable>
        </View>
      </View>
      </KeyboardAvoidingView>

      {/* Brief success beat before navigating away — confirms the tap
          landed instead of jumping straight to the dashboard. */}
      {showSuccess && (
        <View style={styles.successOverlay}>
          <View style={styles.successCheck}>
            <Ionicons name="checkmark" size={32} color={COLORS.background} />
          </View>
          <Text style={styles.successText}>
            Welcome{form.full_name.trim() ? `, ${form.full_name.trim().split(' ')[0]}` : ''}
          </Text>
        </View>
      )}
    </View>
  );
}

// ─── Circular progress ring, recreated from the Flutter reference's
const SlideWelcome = React.memo(function SlideWelcome({
  form,
  setForm,
}: {
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
}) {
  return (
    <View style={styles.slideContent}>
      <Text style={styles.slideEyebrow}>STEP 1 OF 2</Text>
      <Text style={styles.slideTitle}>Start with the essentials.</Text>
      <Text style={styles.slideSubtitle}>
        We only need a few details to build your first training plan. You can finish the rest later.
      </Text>

      {!form.full_name.trim() && (
        <View>
          <Text style={styles.label}>What should we call you?</Text>
          <TextInput
            style={styles.input}
            placeholder="Your name"
            placeholderTextColor={COLORS.textMuted}
            value={form.full_name}
            onChangeText={(value) => setForm((current) => ({ ...current, full_name: value }))}
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType="next"
            accessibilityLabel="Your name"
          />
        </View>
      )}

      <View style={styles.ageRow}>
        <View style={styles.ageCopy}>
          <Text style={styles.label}>Age</Text>
          <Text style={styles.helperText}>Used to keep guidance appropriate. No birth date needed.</Text>
        </View>
        <TextInput
          style={[styles.input, styles.ageInput]}
          value={form.age}
          onChangeText={(value) => setForm((current) => ({ ...current, age: value.replace(/\D/g, '').slice(0, 2) }))}
          placeholder="Age"
          placeholderTextColor={COLORS.textMuted}
          keyboardType="number-pad"
          maxLength={2}
          accessibilityLabel="Age in years"
        />
      </View>

      <Text style={styles.label}>What are you working toward?</Text>
      <SelectRow
        options={[
          { value: 'cut', label: 'Lose fat' },
          { value: 'bulk', label: 'Build muscle' },
          { value: 'recomp', label: 'Get stronger' },
          { value: 'maintain', label: 'Stay consistent' },
        ]}
        selected={form.goal}
        onSelect={(value) => setForm((current) => ({ ...current, goal: value as Goal }))}
        wrap
      />

      <Text style={styles.label}>How would you describe your training?</Text>
      <SelectRow
        options={[
          { value: 'beginner', label: 'New to it' },
          { value: 'intermediate', label: 'Some experience' },
          { value: 'advanced', label: 'Experienced' },
          { value: 'elite', label: 'Competitive' },
        ]}
        selected={form.experience_level}
        onSelect={(value) => setForm((current) => ({ ...current, experience_level: value as Experience }))}
        wrap
      />
    </View>
  );
}, (prev, next) =>
  prev.form.full_name === next.form.full_name &&
  prev.form.age === next.form.age &&
  prev.form.goal === next.form.goal &&
  prev.form.experience_level === next.form.experience_level &&
  prev.setForm === next.setForm);

// ─── Slide 2: Body metrics + goal ──────────────────────────────────────────
const SlideTraining = React.memo(function SlideTraining({
  form,
  setForm,
}: {
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
}) {
  const [showEquipment, setShowEquipment] = useState(false);

  useEffect(() => {
    if (form.equipment.some((item) => item !== 'bodyweight')) setShowEquipment(true);
  }, [form.equipment]);

  return (
    <ScrollView
      style={styles.trainingScroll}
      contentContainerStyle={[styles.slideContent, styles.trainingContent]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.slideEyebrow}>STEP 2 OF 2</Text>
      <Text style={styles.slideTitle}>Make it fit your week.</Text>
      <Text style={styles.slideSubtitle}>Choose what you can keep doing. Your schedule can change later.</Text>

      <Text style={styles.label}>Experience level</Text>
      <SelectRow
        options={[
          { value: 'beginner', label: 'Beginner' },
          { value: 'intermediate', label: 'Intermediate' },
          { value: 'advanced', label: 'Advanced' },
          { value: 'elite', label: 'Elite' },
        ]}
        selected={form.experience_level}
        onSelect={(v) => setForm((f) => ({ ...f, experience_level: v as Experience }))}
        wrap
      />

      <Text style={styles.label}>Where do you train?</Text>
      <SelectRow
        options={[
          { value: 'home', label: 'Home' },
          { value: 'gym', label: 'Gym' },
          { value: 'hybrid', label: 'Hybrid' },
        ]}
        selected={form.gym_or_home}
        onSelect={(v) => setForm((f) => ({
          ...f,
          gym_or_home: v as Location,
          // A home/hybrid athlete starts with bodyweight as the safe baseline.
          // A gym user who leaves equipment blank is treated as having full-gym access.
          equipment: v === 'gym'
            ? []
            : (f.equipment.length > 0 ? f.equipment : ['bodyweight']),
        }))}
      />

      <Pressable
        style={styles.optionalToggle}
        onPress={() => setShowEquipment((visible) => !visible)}
        accessibilityRole="button"
        accessibilityState={{ expanded: showEquipment }}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.optionalToggleTitle}>Equipment details</Text>
          <Text style={styles.optionalToggleHint}>
            {form.gym_or_home === 'gym' ? 'Optional for a full gym' : 'We will start with bodyweight if you skip this'}
          </Text>
        </View>
        <Ionicons name={showEquipment ? 'chevron-up' : 'chevron-down'} size={18} color={COLORS.textSecondary} />
      </Pressable>
      {showEquipment && (
        <View style={styles.chipRow}>
          {EQUIPMENT_OPTIONS.map((option) => {
            const selected = form.equipment.includes(option.value);
            return (
              <Pressable
                key={option.value}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                onPress={() => setForm((current) => ({
                  ...current,
                  equipment: selected
                    ? current.equipment.filter((item) => item !== option.value)
                    : [...current.equipment, option.value],
                }))}
                style={[styles.chip, selected && styles.chipActive]}
              >
                <Text style={[styles.chipText, selected && styles.chipTextActive]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <Text style={styles.label}>How many days can you train most weeks?</Text>
      <Text style={styles.helperText}>Start with three. Consistency matters more than a perfect number.</Text>
      <View style={styles.stepperRow}>
        {[2, 3, 4, 5, 6, 7].map((d) => (
          <Pressable
            key={d}
            onPress={() => setForm((f) => ({ ...f, workout_days_per_week: d }))}
            style={[styles.stepperPill, form.workout_days_per_week === d && styles.stepperPillActive]}
          >
            <Text
              style={[
                styles.stepperText,
                form.workout_days_per_week === d && styles.stepperTextActive,
              ]}
            >
              {d}
            </Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}, (prev, next) =>
  prev.form.experience_level === next.form.experience_level &&
  prev.form.gym_or_home === next.form.gym_or_home &&
  prev.form.equipment === next.form.equipment &&
  prev.form.workout_days_per_week === next.form.workout_days_per_week &&
  prev.setForm === next.setForm);

// ─── Slide 4: Diet preference + coach style ─────────────────────────────
const SelectRow = React.memo(function SelectRow({
  options,
  selected,
  onSelect,
  wrap,
}: {
  options: { value: string; label: string }[];
  selected: string | null;
  onSelect: (v: string) => void;
  wrap?: boolean;
}) {
  return (
    <View style={[styles.selectRow, wrap && styles.selectRowWrap]}>
      {options.map((opt) => (
        <Pressable
          key={opt.value}
          onPress={() => onSelect(opt.value)}
          style={[styles.pill, selected === opt.value && styles.pillActive]}
        >
          <Text style={[styles.pillText, selected === opt.value && styles.pillTextActive]}>
            {opt.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, backgroundColor: COLORS.background },
  pager: { flex: 1 },
  slide: { flex: 1 },
  slideContent: { flex: 1, paddingHorizontal: 24, paddingTop: 34, paddingBottom: 18 },
  trainingScroll: { flex: 1 },
  trainingContent: { flexGrow: 1, paddingBottom: 24 },
  slideEyebrow: { color: COLORS.primaryGreen, fontSize: 11, fontWeight: '700', letterSpacing: 1.1, marginBottom: 9 },
  slideTitle: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: COLORS.text, letterSpacing: -0.6 },
  slideSubtitle: { fontSize: 14, color: COLORS.textSecondary, marginTop: 7, marginBottom: 14, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary, marginBottom: 8, marginTop: 14, letterSpacing: 0.1 },
  ageRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 2 },
  ageCopy: { flex: 1, minWidth: 0 },
  ageInput: { width: 82, textAlign: 'center', paddingHorizontal: 8 },
  input: {
    backgroundColor: COLORS.inputBg,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 16,
    color: COLORS.text,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  optionalToggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, marginTop: 17, paddingVertical: 8, borderTopWidth: 1, borderTopColor: COLORS.border },
  optionalToggleTitle: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  optionalToggleHint: { color: COLORS.textMuted, fontSize: 12, lineHeight: 16, marginTop: 3 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, minHeight: 40,
    backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.borderLight,
    alignItems: 'center', justifyContent: 'center',
  },
  chipText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  chipActive: { backgroundColor: COLORS.primaryGreen, borderColor: COLORS.primaryGreen },
  chipTextActive: { color: COLORS.background },
  helperText: { color: COLORS.textMuted, fontSize: 12, lineHeight: 17, marginTop: -2 },
  selectRow: { flexDirection: 'row', gap: 10 },
  selectRowWrap: { flexWrap: 'wrap' },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: { backgroundColor: COLORS.primaryGreen, borderColor: COLORS.primaryGreen },
  pillText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  pillTextActive: { color: COLORS.background },
  stepperRow: { flexDirection: 'row', gap: 8 },
  stepperPill: {
    flex: 1, minWidth: 0, height: 44, borderRadius: 22,
    backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.borderLight,
    alignItems: 'center', justifyContent: 'center',
  },
  stepperPillActive: { backgroundColor: COLORS.primaryGreen, borderColor: COLORS.primaryGreen },
  stepperText: { color: COLORS.textSecondary, fontWeight: '700' },
  stepperTextActive: { color: COLORS.background },
  errorBanner: {
    marginHorizontal: 24, marginBottom: 8,
    backgroundColor: alpha(COLORS.recoveryLow, 0.12), borderRadius: 10, padding: 12,
    borderWidth: 1, borderColor: alpha(COLORS.recoveryLow, 0.32),
  },
  errorText: { color: COLORS.recoveryLow, fontSize: 13 },
  footer: { paddingHorizontal: 24, paddingBottom: 22, paddingTop: 8, backgroundColor: COLORS.background },
  progressLabelRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline',
    marginBottom: 8,
  },
  progressLabel: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  progressLabelMuted: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  segments: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  segment: { flex: 1, height: 3, borderRadius: 2, backgroundColor: COLORS.border },
  segmentActive: { backgroundColor: COLORS.primaryGreen },
  footerCaption: {
    textAlign: 'center', color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 8,
  },
  controlsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: COLORS.cardElevated,
  },
  backButtonHidden: { opacity: 0, width: 44, height: 44 },
  nextButton: {
    flex: 1, minHeight: 52, borderRadius: 14, paddingHorizontal: 18,
    backgroundColor: COLORS.primaryGreen,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9,
  },
  nextButtonBusy: { backgroundColor: COLORS.recoveryHigh },
  nextButtonText: { color: COLORS.background, fontSize: 15, fontWeight: '700' },
  successOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: alpha(COLORS.background, 0.96),
    alignItems: 'center', justifyContent: 'center', gap: 16,
  },
  successCheck: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: COLORS.primaryGreen,
    alignItems: 'center', justifyContent: 'center',
  },
  successText: { color: COLORS.text, fontSize: 18, fontWeight: '700' },
});
