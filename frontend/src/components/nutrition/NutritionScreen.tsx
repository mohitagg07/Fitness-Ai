import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { nutritionApi, progressApi, describeApiError } from '../../utils/api';
import { COLORS } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import { qk } from '../../lib/queryKeys';
import Button from '../ui/Button';
import PressableScale from '../ui/PressableScale';
import Logo from '../shared/Logo';
import ProfileAvatar from '../shared/ProfileAvatar';
import AmbientGlow from '../shared/AmbientGlow';
import NutritionSearchModal from '../progress/NutritionSearchModal';

type MacroKey = 'protein_g' | 'carbs_g' | 'fat_g';
type MacroDefinition = { key: MacroKey; label: string; color: string };

const MACROS: MacroDefinition[] = [
  { key: 'protein_g', label: 'Protein', color: COLORS.protein },
  { key: 'carbs_g', label: 'Carbs', color: COLORS.carbs },
  { key: 'fat_g', label: 'Fat', color: COLORS.fat },
];

function positiveTarget(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function numberOrZero(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString();
}

function MacroRow({ definition, actual, target }: {
  definition: MacroDefinition;
  actual: number;
  target: number | null;
}) {
  const ratio = target === null ? null : Math.max(0, Math.min(1, actual / target));
  return (
    <View style={styles.macroRow}>
      <View style={styles.macroHeading}>
        <View style={[styles.macroDot, { backgroundColor: definition.color }]} />
        <Text style={styles.macroName}>{definition.label}</Text>
        <Text style={styles.macroAmount}>
          {formatNumber(actual)}g
          <Text style={styles.macroTarget}>
            {target === null ? ' · target not set' : ' / ' + formatNumber(target) + 'g'}
          </Text>
        </Text>
      </View>
      <View
        style={styles.macroTrack}
        accessibilityRole="progressbar"
        accessibilityLabel={definition.label + ' intake'}
        accessibilityValue={target === null ? undefined : { min: 0, max: target, now: Math.min(actual, target) }}
      >
        {ratio !== null && (
          <View style={[styles.macroFill, { width: ((ratio * 100) + '%') as any, backgroundColor: definition.color }]} />
        )}
      </View>
    </View>
  );
}

function SectionHeading({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {detail ? <Text style={styles.sectionDetail}>{detail}</Text> : null}
    </View>
  );
}

function MealsList({ meals }: { meals: any[] }) {
  if (meals.length === 0) {
    return (
      <View style={styles.emptyMeals}>
        <View style={styles.emptyIcon}>
          <Ionicons name="restaurant-outline" size={20} color={COLORS.textSecondary} />
        </View>
        <View style={styles.emptyCopy}>
          <Text style={styles.emptyTitle}>Your food diary starts here</Text>
          <Text style={styles.emptyText}>Log a meal to see its portions, calories and macros in this timeline.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.mealList}>
      {meals.slice(0, 10).map((meal, index) => (
        <View key={meal.id || ((meal.meal_name || 'meal') + '-' + index)} style={styles.mealRow}>
          <View style={styles.mealIcon}>
            <Ionicons name="restaurant-outline" size={16} color={COLORS.textSecondary} />
          </View>
          <View style={styles.mealCopy}>
            <Text style={styles.mealName} numberOfLines={1}>{meal.meal_name || 'Meal entry'}</Text>
            <Text style={styles.mealMeta}>
              {formatNumber(numberOrZero(meal.protein_g))}g protein
              {'  ·  '}{formatNumber(numberOrZero(meal.carbs_g))}g carbs
              {'  ·  '}{formatNumber(numberOrZero(meal.fat_g))}g fat
            </Text>
          </View>
          <Text style={styles.mealCalories}>{formatNumber(numberOrZero(meal.calories))} kcal</Text>
        </View>
      ))}
    </View>
  );
}

function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

function aggregateNutritionLogs(logs: any[], anchorDate?: string) {
  const totals = new Map<string, { date: string; calories: number; protein_g: number; mealCount: number }>();
  for (const log of logs) {
    const date = String(log.log_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const current = totals.get(date) || { date, calories: 0, protein_g: 0, mealCount: 0 };
    current.calories += numberOrZero(log.calories);
    current.protein_g += numberOrZero(log.protein_g);
    current.mealCount += 1;
    totals.set(date, current);
  }

  const parsedAnchor = /^\d{4}-\d{2}-\d{2}$/.test(String(anchorDate || ''))
    ? String(anchorDate).split('-').map(Number)
    : null;
  const anchor = parsedAnchor
    ? new Date(parsedAnchor[0], parsedAnchor[1] - 1, parsedAnchor[2], 12)
    : new Date();
  const days = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(anchor);
    date.setDate(anchor.getDate() - offset);
    const key = toDateKey(date);
    days.push(totals.get(key) || { date: key, calories: 0, protein_g: 0, mealCount: 0 });
  }
  return days;
}

function IntakeHistory({ days }: { days: ReturnType<typeof aggregateNutritionLogs> }) {
  const values = days.map((day) => day.calories);
  const maxValue = Math.max(...values, 1);
  return (
    <View style={styles.historyChart}>
      <View style={styles.historyBars}>
        {days.map((day, index) => {
          const value = values[index];
          const height = value > 0 ? Math.max(5, (value / maxValue) * 76) : 3;
          const recordedDate = day.date;
          const label = new Date(recordedDate + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' });
          return (
            <View key={recordedDate || index} style={styles.historyColumn}>
              <Text style={styles.historyValue}>{value > 0 ? formatNumber(value) : '—'}</Text>
              <View style={styles.historyBarTrack}>
                <View
                  style={[
                    styles.historyBar,
                    { height, backgroundColor: COLORS.primaryBlue },
                  ]}
                />
              </View>
              <Text style={styles.historyDay}>{label}</Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.historyNote}>Meal entries are grouped by logging date. An empty day has no recorded intake.</Text>
    </View>
  );
}

export default function NutritionScreen({ initialOpenFood = false }: { initialOpenFood?: boolean }) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [todayData, setTodayData] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [foodModalVisible, setFoodModalVisible] = useState(initialOpenFood);

  const loadData = useCallback(async () => {
    setErrorMessage(null);
    const results = await Promise.allSettled([
      nutritionApi.getToday(),
      progressApi.getNutritionHistory(100),
    ]);
    const failures: unknown[] = [];

    if (results[0].status === 'fulfilled') setTodayData(results[0].value.data || null);
    else failures.push(results[0].reason);

    if (results[1].status === 'fulfilled') {
      setHistory(Array.isArray(results[1].value.data) ? results[1].value.data : []);
    } else {
      failures.push(results[1].reason);
    }

    if (failures.length === 2) {
      setErrorMessage(describeApiError(failures[0]).message);
    } else if (failures.length === 1) {
      setErrorMessage('Some nutrition data could not refresh. The information already loaded is still available.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadData().finally(() => {
        if (active) setLoading(false);
      });
      return () => { active = false; };
    }, [loadData])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        loadData(),
        queryClient.invalidateQueries({ queryKey: qk.nutrition.all }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [loadData, queryClient]);

  const onFoodLogged = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: qk.nutrition.all });
    void loadData();
  }, [loadData, queryClient]);

  const consumed = todayData?.consumed || {};
  const targets = todayData?.targets || {};
  const remaining = todayData?.remaining || {};
  const caloriesConsumed = numberOrZero(consumed.calories);
  const calorieTarget = positiveTarget(targets.calories);
  const caloriesRemaining = calorieTarget === null
    ? null
    : Math.max(0, numberOrZero(remaining.calories ?? (calorieTarget - caloriesConsumed)));
  const meals = Array.isArray(todayData?.meals_today) ? todayData.meals_today : [];
  const proteinTarget = positiveTarget(targets.protein_g);
  const remainingProtein = proteinTarget === null
    ? null
    : Math.max(0, numberOrZero(remaining.protein_g ?? (proteinTarget - numberOrZero(consumed.protein_g))));
  const dailyHistory = useMemo(() => aggregateNutritionLogs(history, todayData?.date), [history, todayData?.date]);
  const targetIsPersonalized = todayData?.nutrition_target_source === 'profile';
  const proteinLoggedDays = dailyHistory.filter((day) => day.protein_g > 0).length;

  return (
    <View style={styles.container}>
      <AmbientGlow variant="workout" />
      <NutritionSearchModal
        visible={foodModalVisible}
        onClose={() => setFoodModalVisible(false)}
        onLogged={onFoodLogged}
      />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerBrand}>
          <Logo size="sm" />
          <Text style={styles.headerEyebrow}>FUEL & RECOVERY</Text>
        </View>
        <ProfileAvatar size={38} onPress={() => router.push('/(tabs)/profile')} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 12) + 30 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primaryGreen} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleBlock}>
          <Text style={styles.overline}>NUTRITION</Text>
          <Text style={styles.title}>Eat with intention.</Text>
          <Text style={styles.subtitle}>Your intake, portions and daily targets in one place.</Text>
        </View>

        {errorMessage ? (
          <View style={styles.errorBanner}>
            <Ionicons name="cloud-offline-outline" size={17} color={COLORS.recoveryMed} />
            <Text style={styles.errorText}>{errorMessage}</Text>
            <PressableScale onPress={onRefresh} accessibilityRole="button" accessibilityLabel="Retry nutrition refresh">
              <Text style={styles.retryText}>Retry</Text>
            </PressableScale>
          </View>
        ) : null}

        {loading && !todayData && history.length === 0 ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="small" color={COLORS.primaryGreen} />
            <Text style={styles.loadingText}>Loading your nutrition...</Text>
          </View>
        ) : !todayData ? (
          <View style={styles.unavailableState}>
            <Ionicons name="cloud-offline-outline" size={24} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>Today's intake is unavailable</Text>
            <Text style={styles.emptyText}>We couldn't load the daily summary. Retry to fetch your actual logged meals and targets.</Text>
            <Button label="Retry" onPress={onRefresh} variant="secondary" size="md" />
          </View>
        ) : (
          <>
            <View style={styles.intakeHero}>
              <View style={styles.heroTopline}>
                <Text style={styles.heroLabel}>CALORIES LOGGED TODAY</Text>
                <View style={styles.heroStatus}>
                  <View style={styles.liveDot} />
                  <Text style={styles.heroStatusText}>TODAY</Text>
                </View>
              </View>
              <View style={styles.calorieLine}>
                <Text style={styles.calorieValue}>{formatNumber(caloriesConsumed)}</Text>
                <Text style={styles.calorieUnit}>kcal</Text>
              </View>
              <View style={styles.heroDivider} />
              <View style={styles.heroFooter}>
                <View style={styles.heroMetric}>
                  <Text style={styles.heroMetricLabel}>{targetIsPersonalized ? 'PERSONAL TARGET' : 'ESTIMATED TARGET'}</Text>
                  <Text style={styles.heroMetricValue}>{calorieTarget === null ? 'Not set' : formatNumber(calorieTarget) + ' kcal'}</Text>
                </View>
                <View style={styles.heroMetric}>
                  <Text style={styles.heroMetricLabel}>REMAINING</Text>
                  <Text style={styles.heroMetricValue}>{caloriesRemaining === null ? '—' : formatNumber(caloriesRemaining) + ' kcal'}</Text>
                </View>
                <View style={styles.heroMetric}>
                  <Text style={styles.heroMetricLabel}>MEALS</Text>
                  <Text style={styles.heroMetricValue}>{meals.length} logged</Text>
                </View>
              </View>
              {calorieTarget !== null && (
                <View style={styles.heroProgressTrack}>
                  <View style={[styles.heroProgressFill, { width: ((Math.min(100, (caloriesConsumed / calorieTarget) * 100)) + '%') as any }]} />
                </View>
              )}
            </View>

            <View style={styles.actionRow}>
              <Button label="Log a meal" icon="add" onPress={() => setFoodModalVisible(true)} fullWidth size="lg" />
            </View>

            <View style={styles.section}>
              <SectionHeading title="Your macros" detail="Consumed vs your targets" />
              <View style={styles.surface}>
                {MACROS.map((macro) => (
                  <MacroRow
                    key={macro.key}
                    definition={macro}
                    actual={numberOrZero(consumed[macro.key])}
                    target={positiveTarget(targets[macro.key])}
                  />
                ))}
                <View style={styles.waterLine}>
                  <View style={styles.waterIcon}>
                    <Ionicons name="water-outline" size={16} color={COLORS.water} />
                  </View>
                  <View style={styles.waterCopy}>
                    <Text style={styles.waterTitle}>Water</Text>
                    <Text style={styles.waterValue}>
                      {formatNumber(numberOrZero(consumed.water_ml))} ml
                      {positiveTarget(targets.water_ml) === null ? ' · target not set' : ' / ' + formatNumber(Number(targets.water_ml)) + ' ml'}
                    </Text>
                  </View>
                </View>
              </View>
              {!targetIsPersonalized && (
                <PressableScale
                  style={styles.estimateNotice}
                  onPress={() => router.push('/(tabs)/profile')}
                  accessibilityRole="button"
                  accessibilityLabel="Update profile details to personalize nutrition targets"
                >
                  <Ionicons name="information-circle-outline" size={17} color={COLORS.recoveryMed} />
                  <View style={styles.estimateNoticeCopy}>
                    <Text style={styles.estimateNoticeTitle}>These are estimated starting targets</Text>
                    <Text style={styles.estimateNoticeText}>Complete your body details in Profile to make your nutrition targets more personal.</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={COLORS.textMuted} />
                </PressableScale>
              )}
              <View style={styles.remainingStrip}>
                <View style={styles.remainingItem}>
                  <Text style={styles.remainingLabel}>Protein remaining</Text>
                  <Text style={styles.remainingValue}>{remainingProtein === null ? 'Target not set' : formatNumber(remainingProtein) + 'g'}</Text>
                </View>
                <View style={styles.remainingRule} />
                <View style={styles.remainingItem}>
                  <Text style={styles.remainingLabel}>Protein target</Text>
                  <Text style={styles.remainingValue}>{proteinTarget === null ? 'Not set' : formatNumber(proteinTarget) + 'g'}</Text>
                </View>
              </View>
            </View>

            <View style={styles.section}>
              <SectionHeading title="Today's diary" detail={meals.length + (meals.length === 1 ? ' entry' : ' entries')} />
              <View style={styles.surface}>
                <MealsList meals={meals} />
              </View>
            </View>

            <View style={styles.section}>
              <SectionHeading title="Intake over time" detail="Last 7 calendar days" />
              <View style={styles.surface}>
                <IntakeHistory days={dailyHistory} />
              </View>
            </View>

            <View style={styles.adherenceRow}>
              <View style={styles.adherenceCopy}>
                <Text style={styles.adherenceTitle}>Protein consistency</Text>
                <Text style={styles.adherenceDetail}>
                  {proteinLoggedDays + ' of 7 days have a protein entry. This is logging consistency, not target adherence.'}
                </Text>
              </View>
              <Text style={styles.adherenceValue}>
                {proteinLoggedDays + '/7'}
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scroll: { flex: 1, minHeight: 0 },
  content: { paddingHorizontal: 20, paddingTop: 20, gap: 22, width: '100%', maxWidth: 760, alignSelf: 'center' },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerBrand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerEyebrow: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 10, letterSpacing: 1.4 },
  titleBlock: { gap: 5 },
  overline: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.8 },
  title: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 29, lineHeight: 35, letterSpacing: -0.65 },
  subtitle: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 13, lineHeight: 19, maxWidth: 340 },
  errorBanner: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: COLORS.recoveryMed + '50', backgroundColor: COLORS.recoveryMed + '12' },
  errorText: { color: COLORS.recoveryMed, fontFamily: FONTS.medium, fontSize: 11, lineHeight: 16, flex: 1 },
  retryText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 11 },
  loadingState: { minHeight: 220, alignItems: 'center', justifyContent: 'center', gap: 12 },
  unavailableState: { minHeight: 240, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24, backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border },
  loadingText: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 12 },
  intakeHero: { backgroundColor: COLORS.card, padding: 20, borderRadius: 22, borderWidth: 1, borderColor: COLORS.cardBorder, gap: 10 },
  heroTopline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroLabel: { color: COLORS.textSecondary, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 1.4 },
  heroStatus: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.primaryGreen },
  heroStatusText: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 0.8 },
  calorieLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  calorieValue: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 50, lineHeight: 58, letterSpacing: -1.7 },
  calorieUnit: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 14 },
  heroDivider: { height: 1, backgroundColor: COLORS.border, marginVertical: 2 },
  heroFooter: { flexDirection: 'row', gap: 8 },
  heroMetric: { flex: 1, minWidth: 0, gap: 4 },
  heroMetricLabel: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 8, letterSpacing: 0.8 },
  heroMetricValue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 13 },
  heroProgressTrack: { height: 4, overflow: 'hidden', borderRadius: 2, backgroundColor: COLORS.border, marginTop: 4 },
  heroProgressFill: { height: '100%', borderRadius: 2, backgroundColor: COLORS.primaryGreen },
  actionRow: { marginTop: -8 },
  section: { gap: 12 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  sectionTitle: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 19, lineHeight: 24 },
  sectionDetail: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 10, textAlign: 'right' },
  surface: { backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, padding: 16 },
  macroRow: { gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  macroHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  macroDot: { width: 7, height: 7, borderRadius: 4 },
  macroName: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 12, flex: 1 },
  macroAmount: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 12 },
  macroTarget: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 10 },
  macroTrack: { height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: COLORS.backgroundTop },
  macroFill: { height: '100%', borderRadius: 3 },
  waterLine: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 13 },
  waterIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.backgroundTop },
  waterCopy: { flex: 1, gap: 2 },
  waterTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 12 },
  waterValue: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 11 },
  estimateNotice: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: COLORS.recoveryMed + '40', backgroundColor: COLORS.recoveryMed + '0D' },
  estimateNoticeCopy: { flex: 1, gap: 3 },
  estimateNoticeTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  estimateNoticeText: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15 },
  remainingStrip: { flexDirection: 'row', gap: 12, paddingHorizontal: 3 },
  remainingItem: { flex: 1, gap: 4 },
  remainingRule: { width: 1, backgroundColor: COLORS.border },
  remainingLabel: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 10 },
  remainingValue: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 16 },
  emptyMeals: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  emptyIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: COLORS.backgroundTop, justifyContent: 'center', alignItems: 'center' },
  emptyCopy: { flex: 1, gap: 4 },
  emptyTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 13 },
  emptyText: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 16 },
  mealList: { gap: 0 },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  mealIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: COLORS.backgroundTop, alignItems: 'center', justifyContent: 'center' },
  mealCopy: { flex: 1, minWidth: 0, gap: 4 },
  mealName: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 12 },
  mealMeta: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 9, lineHeight: 13 },
  mealCalories: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 12 },
  historyChart: { gap: 12 },
  historyBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, minHeight: 116 },
  historyColumn: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 5 },
  historyValue: { color: COLORS.textMuted, fontFamily: FONTS.numericRegular, fontSize: 8 },
  historyBarTrack: { height: 76, width: '100%', justifyContent: 'flex-end', alignItems: 'center', backgroundColor: COLORS.backgroundTop, borderRadius: 5, overflow: 'hidden' },
  historyBar: { width: '100%', minHeight: 3, borderRadius: 5 },
  historyDay: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 9 },
  historyNote: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10 },
  historyEmpty: { paddingVertical: 12 },
  adherenceRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 16 },
  adherenceCopy: { flex: 1, gap: 4 },
  adherenceTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 13 },
  adherenceDetail: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 15 },
  adherenceValue: { color: COLORS.primaryGreen, fontFamily: FONTS.numericBold, fontSize: 22 },
});
