// VYRN — Progress Screen
// Body, nutrition, recovery, review and analytics are independently browsable.
// Analytics chart selection is held by this screen so returning to Analytics
// restores the last chart while TanStack Query retains its data cache.

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import {
  View, Text, ScrollView, StyleSheet, Animated, LayoutAnimation, Platform, UIManager,
  TextInput, Alert, ActivityIndicator, RefreshControl,
} from 'react-native';
import Svg, { Line, Path, Circle, Text as SvgT } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { progressApi, nutritionApi, profileApi, describeApiError } from '../../utils/api';
import { COLORS, recoveryColor, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import PressableScale from '../ui/PressableScale';
import Reveal from '../shared/Reveal';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { qk } from '../../lib/queryKeys';
import NutritionSearchModal from './NutritionSearchModal';
import WeightChart from './WeightChart';
import ProfileAvatar from '../shared/ProfileAvatar';
import Logo from '../shared/Logo';
import AmbientGlow from '../shared/AmbientGlow';
import WeeklyReviewScreen from './WeeklyReviewScreen';
import AnalyticsScreen, { type AnalyticsChartTab, type AnalyticsRangeOption } from './AnalyticsScreen';
import MuscleRecoveryMap from './MuscleRecoveryMap';
import { SkeletonCard } from '../shared/LoadingOverlay';

type Tab = 'overview' | 'body' | 'nutrition' | 'recovery' | 'review' | 'analytics';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function ProteinAdherenceBar({ history }: { history: any[] }) {
  const days = history.slice(0, 7).reverse();
  if (days.length === 0) return <View style={P.empty}><Text style={P.emptyText}>Log nutrition to see adherence.</Text></View>;

  // Adherence is meaningful only when the API returned an explicit target.
  // Never substitute an arbitrary gram target for missing athlete settings.
  const eligibleDays = days.filter((day) => {
    const target = Number(day.protein_target_g);
    return Number.isFinite(target) && target > 0;
  });
  const met = eligibleDays.filter((day) => Number(day.protein_g || 0) >= Number(day.protein_target_g)).length;
  const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  return (
    <View style={P.container}>
      <View style={P.headerRow}>
        <Text style={P.label}>PROTEIN ADHERENCE (7 DAYS)</Text>
        <Text style={[P.pct, { color: eligibleDays.length === 0 ? COLORS.textMuted : met >= 5 ? COLORS.recoveryHigh : met >= 3 ? COLORS.recoveryMed : COLORS.recoveryLow }]}>
          {eligibleDays.length > 0 ? `${met}/${eligibleDays.length} days` : 'TARGET NOT SET'}
        </Text>
      </View>
      {eligibleDays.length === 0 ? (
        <Text style={P.emptyText}>Set a protein target to track adherence. Logged protein remains available in your meal history.</Text>
      ) : (
        <View style={P.bars}>
          {days.map((day, index) => {
            const target = Number(day.protein_target_g);
            const hasTarget = Number.isFinite(target) && target > 0;
            const actual = Number(day.protein_g || 0);
            const ratio = hasTarget ? Math.min(1, actual / target) : 0;
            const metDay = hasTarget && actual >= target;
            return (
              <View key={day.recorded_date || index} style={P.barCol}>
                <View style={P.barTrack}>
                  <View style={[P.barFill, {
                    height: (hasTarget ? Math.max(4, ratio * 100) : 4) + '%' as any,
                    backgroundColor: !hasTarget ? COLORS.borderLight : metDay ? COLORS.recoveryHigh : ratio > 0.7 ? COLORS.recoveryMed : COLORS.border,
                  }]} />
                </View>
                <Text style={P.dayLabel}>{labels[index % 7]}</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const P = StyleSheet.create({
  container: { backgroundColor: COLORS.cardElevated, borderRadius: 23, padding: 18, borderWidth: 1, borderColor: COLORS.borderLight, marginBottom: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  label: { fontFamily: FONTS.bold,  color: COLORS.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1.5 },
  pct: { fontFamily: FONTS.bold,  fontSize: 13, fontWeight: '700' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 60 },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  barTrack: { flex: 1, width: '100%', backgroundColor: COLORS.border, borderRadius: 4, justifyContent: 'flex-end', overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border },
  barFill: { width: '100%', borderRadius: 4 },
  dayLabel: { fontFamily: FONTS.semibold,  color: COLORS.textMuted, fontSize: 11, fontWeight: '600' },
  empty: { paddingVertical: 16, alignItems: 'center' },
  emptyText: { fontFamily: FONTS.regular,  color: COLORS.textMuted, fontSize: 13 },
});

function MacroRing({ pct, color, label, value }: { pct: number | null; color: string; label: string; value: string }) {
  const size = 60, stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const hasTarget = typeof pct === 'number' && Number.isFinite(pct);
  const safePct = hasTarget ? Math.max(0, Math.min(100, pct)) : 0;
  const animatedPct = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    animatedPct.stopAnimation();
    if (reduceMotion) {
      animatedPct.setValue(safePct);
      return undefined;
    }
    const animation = Animated.timing(animatedPct, { toValue: safePct, duration: 720, useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [animatedPct, safePct, reduceMotion]);
  const offset = animatedPct.interpolate({ inputRange: [0, 100], outputRange: [circumference, 0] });
  return (
    <View style={{ width: '48%', alignItems: 'center', gap: 4 }}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Circle cx={size / 2} cy={size / 2} r={radius} stroke={COLORS.border} strokeWidth={stroke} fill="none" />
          <AnimatedCircle cx={size / 2} cy={size / 2} r={radius} stroke={hasTarget ? color : COLORS.borderLight} strokeWidth={stroke} fill="none"
            strokeDasharray={circumference + ' ' + circumference} strokeDashoffset={offset as any}
            strokeLinecap="round" rotation={-90} originX={size / 2} originY={size / 2} />
        </Svg>
      </View>
      <Text style={{ color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 12, fontWeight: '700' }}>{value}</Text>
      <Text style={{ color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>{label}</Text>
      {!hasTarget && <Text style={{ color: COLORS.textDim, fontFamily: FONTS.semibold, fontSize: 10, letterSpacing: 0.45 }}>TARGET NOT SET</Text>}
    </View>
  );
}

function TodayMacros({ todayData }: { todayData: any }) {
  if (!todayData) return null;
  const { consumed = {}, targets = {}, remaining = {} } = todayData;
  const targetValue = (value: unknown) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };
  const percent = (value: number, target: number | null): number | null =>
    target === null ? null : (value / target) * 100;

  const calorieTarget = targetValue(targets.calories);
  const proteinTarget = targetValue(targets.protein_g);
  const carbsTarget = targetValue(targets.carbs_g);
  const fatTarget = targetValue(targets.fat_g);
  const waterTarget = targetValue(targets.water_ml);
  const remainingValue = (apiValue: unknown, target: number | null, actual: unknown) => {
    if (target === null) return null;
    const parsed = Number(apiValue);
    return Number.isFinite(parsed) ? Math.round(parsed) : Math.round(target - Number(actual || 0));
  };
  const remainingCalories = remainingValue(remaining.calories, calorieTarget, consumed.calories);
  const remainingProtein = remainingValue(remaining.protein_g, proteinTarget, consumed.protein_g);

  return (
    <View style={styles.macrosCard}>
      <Text style={styles.sectionLabel}>TODAY'S NUTRITION</Text>
      <View style={styles.macroGrid}>
        <MacroRing pct={percent(consumed.calories || 0, calorieTarget)} color={COLORS.calories} label="CALORIES" value={String(Math.round(consumed.calories || 0))} />
        <MacroRing pct={percent(consumed.protein_g || 0, proteinTarget)} color={COLORS.recoveryHigh} label="PROTEIN" value={Math.round(consumed.protein_g || 0) + 'g'} />
        <MacroRing pct={percent(consumed.carbs_g || 0, carbsTarget)} color={COLORS.strain} label="CARBS" value={Math.round(consumed.carbs_g || 0) + 'g'} />
        <MacroRing pct={percent(consumed.fat_g || 0, fatTarget)} color={COLORS.recoveryMed} label="FAT" value={Math.round(consumed.fat_g || 0) + 'g'} />
      </View>
      <View style={styles.remainingRow}>
        <Text style={styles.remainingLabel}>Remaining:</Text>
        <Text style={styles.remainingVal}>
          {remainingCalories !== null
            ? `${remainingCalories} kcal${remainingProtein !== null ? ` · ${remainingProtein}g protein` : ''}`
            : 'Set your daily targets to see remaining amounts.'}
        </Text>
      </View>
      <View style={styles.waterHeader}>
        <Text style={styles.remainingLabel}>WATER</Text>
        <Text style={styles.remainingVal}>
          {Math.round(consumed.water_ml || 0)} ml{waterTarget !== null ? ` / ${Math.round(waterTarget)} ml` : ' logged · target not set'}
        </Text>
      </View>
      {waterTarget !== null && (
        <View style={styles.waterTrack}>
          <View style={[styles.waterFill, { width: (Math.min(100, percent(consumed.water_ml || 0, waterTarget) || 0) + '%') as any }]} />
        </View>
      )}
    </View>
  );
}

function TodayMeals({ meals }: { meals: any[] }) {
  const entries = Array.isArray(meals) ? meals : [];
  return (
    <View style={styles.mealListCard}>
      <View style={styles.mealListHeader}>
        <Text style={styles.sectionLabel}>TODAY'S MEALS</Text>
        <Text style={styles.mealCount}>{entries.length} logged</Text>
      </View>
      {entries.length === 0 ? (
        <Text style={styles.emptyNote}>Your logged meals will appear here.</Text>
      ) : entries.slice(0, 8).map((meal, index) => (
        <View key={meal.id || index} style={styles.mealRow}>
          <View style={styles.mealCopy}>
            <Text style={styles.mealName}>{meal.meal_name || 'Meal'}</Text>
            <Text style={styles.mealMeta}>{Math.round(meal.protein_g || 0)}g protein · {Math.round(meal.carbs_g || 0)}g carbs · {Math.round(meal.fat_g || 0)}g fat</Text>
          </View>
          <Text style={styles.mealCalories}>{Math.round(meal.calories || 0)} kcal</Text>
        </View>
      ))}
    </View>
  );
}

function CaloriesChart({ history, targetCal }: { history: any[]; targetCal: number | null }) {
  const [chartWidth, setChartWidth] = useState(320);
  const width = chartWidth, height = 80;
  const days = history.slice(0, 7).reverse();
  if (days.length < 2) return null;
  const hasTarget = targetCal !== null && Number.isFinite(targetCal) && targetCal > 0;
  const pad = { left: 36, right: 8, top: 8, bottom: 20 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const values = days.map((day) => day.calories || 0);
  const max = Math.max(hasTarget ? targetCal * 1.2 : 0, ...values, 1);
  const toX = (index: number) => pad.left + (index / (days.length - 1)) * plotWidth;
  const toY = (value: number) => pad.top + plotHeight - (value / max) * plotHeight;
  const linePath = values.map((value, index) => (index === 0 ? 'M' : 'L') + ' ' + toX(index).toFixed(1) + ' ' + toY(value).toFixed(1)).join(' ');
  const targetY = hasTarget ? toY(targetCal) : null;
  return (
    <View style={styles.chartCard} onLayout={(event) => {
      const nextWidth = Math.round(event.nativeEvent.layout.width - 28);
      if (nextWidth > 0 && nextWidth !== chartWidth) setChartWidth(nextWidth);
    }}>
      <Text style={styles.sectionLabel}>{hasTarget ? 'CALORIES VS TARGET (7 DAYS)' : 'CALORIES (7 DAYS)'}</Text>
      <Svg width={width} height={height}>
        {hasTarget && targetY !== null && (
          <>
            <Line x1={pad.left} y1={targetY} x2={width - pad.right} y2={targetY} stroke={COLORS.recoveryMed} strokeWidth={1} strokeDasharray="4 3" />
            <SvgT x={pad.left - 4} y={targetY + 4} fill={COLORS.recoveryMed} fontSize={8} textAnchor="end">{targetCal}</SvgT>
          </>
        )}
        <Path d={linePath} fill="none" stroke={COLORS.strain} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        {values.map((value, index) => <Circle key={index} cx={toX(index)} cy={toY(value)} r={3} fill={hasTarget ? value >= targetCal * 0.9 ? COLORS.recoveryHigh : COLORS.strain : COLORS.strain} stroke={COLORS.background} strokeWidth={1} />)}
      </Svg>
    </View>
  );
}

function RecoveryTrend({ metrics }: { metrics: any[] }) {
  const [chartWidth, setChartWidth] = useState(320);
  const width = chartWidth, height = 80;
  const data = metrics.filter((metric) => metric.recovery_score != null).slice(0, 14).reverse();
  if (data.length < 2) return <View style={styles.chartCard}><Text style={styles.sectionLabel}>RECOVERY TREND</Text><Text style={styles.emptyNote}>Log recovery scores to see your trend.</Text></View>;
  const pad = { left: 8, right: 8, top: 8, bottom: 8 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const values = data.map((metric) => metric.recovery_score || 0);
  const toX = (index: number) => pad.left + (index / (data.length - 1)) * plotWidth;
  const toY = (value: number) => pad.top + plotHeight - (value / 100) * plotHeight;
  const path = values.map((value, index) => (index === 0 ? 'M' : 'L') + toX(index).toFixed(1) + ',' + toY(value).toFixed(1)).join(' ');
  const average = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  return (
    <View style={styles.chartCard} onLayout={(event) => {
      const nextWidth = Math.round(event.nativeEvent.layout.width - 28);
      if (nextWidth > 0 && nextWidth !== chartWidth) setChartWidth(nextWidth);
    }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={styles.sectionLabel}>RECOVERY TREND (14 DAYS)</Text>
        <Text style={{ color: recoveryColor(average), fontFamily: FONTS.numericSemibold, fontSize: 12, fontWeight: '600' }}>Avg {average}%</Text>
      </View>
      <Svg width={width} height={height}>
        <Path d={path} fill="none" stroke={COLORS.recoveryHigh} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        {values.map((value, index) => <Circle key={index} cx={toX(index)} cy={toY(value)} r={3} fill={recoveryColor(value)} />)}
      </Svg>
    </View>
  );
}

function PRTable({ prs }: { prs: any[] }) {
  if (!prs.length) return <View style={styles.chartCard}><Text style={styles.emptyNote}>No PRs yet — log workouts to set records.</Text></View>;
  return (
    <View style={styles.chartCard}>
      <Text style={styles.sectionLabel}>PERSONAL RECORDS</Text>
      {prs.slice(0, 8).map((pr, index) => (
        <View key={pr.exercise_name + '-' + index} style={styles.prRow}>
          <Ionicons name="trophy" size={14} color={COLORS.gold} />
          <Text style={styles.prName}>{pr.exercise_name}</Text>
          <Text style={styles.prWeight}>{pr.weight_kg} kg</Text>
          <Text style={styles.prReps}>× {pr.reps}</Text>
        </View>
      ))}
    </View>
  );
}

function StreaksRow({ metrics, nutrition, anchorDate }: { metrics: any[]; nutrition: any[]; anchorDate?: string }) {
  const logDays = new Set(metrics.filter((metric) => metric.weight_kg || metric.recovery_score).map((metric) => metric.recorded_date).filter(Boolean)).size;

  // /nutrition/history returns meal-level rows, not daily aggregates. Count
  // distinct local logging dates with a protein entry inside the last 7 days.
  const dateKey = (date: Date) => [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
  const parsedAnchor = /^\d{4}-\d{2}-\d{2}$/.test(String(anchorDate || ''))
    ? String(anchorDate).split('-').map(Number)
    : null;
  const today = parsedAnchor
    ? new Date(parsedAnchor[0], parsedAnchor[1] - 1, parsedAnchor[2], 12)
    : new Date();
  const allowedDates = new Set<string>();
  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);
    allowedDates.add(dateKey(date));
  }
  const proteinDays = new Set(
    nutrition
      .filter((entry) => Number(entry.protein_g) > 0 && allowedDates.has(String(entry.log_date || '').slice(0, 10)))
      .map((entry) => String(entry.log_date).slice(0, 10))
  ).size;

  return (
    <View style={styles.streaksRow}>
      <View style={styles.streakCard}>
        <Ionicons name="flame" size={22} color={COLORS.recoveryMed} />
        <Text style={styles.streakVal}>{logDays}</Text>
        <Text style={styles.streakLabel}>METRIC DAYS</Text>
      </View>
      <View style={styles.streakCard}>
        <Ionicons name="nutrition" size={22} color={COLORS.recoveryHigh} />
        <Text style={styles.streakVal}>{proteinDays}</Text>
        <Text style={styles.streakLabel}>PROTEIN LOG DAYS</Text>
      </View>
    </View>
  );
}

function ProgressHubCard({
  icon,
  title,
  description,
  accent,
  imageUri,
  onPress,
  wide = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  accent: string;
  imageUri: string;
  onPress: () => void;
  wide?: boolean;
}) {
  return (
    <PressableScale
      style={[styles.hubCard, wide && styles.hubCardWide]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title + '. ' + description}
    >
      <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFillObject} contentFit="cover" transition={220} cachePolicy="memory-disk" />
      <LinearGradient
        colors={['rgba(4,8,10,0.02)', 'rgba(4,8,10,0.42)', 'rgba(4,8,10,0.90)']}
        locations={[0, 0.48, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[StyleSheet.absoluteFillObject, { pointerEvents: 'none' }]}
      />
      <View style={styles.hubCardTop}>
        <View style={[styles.hubIcon, { backgroundColor: 'rgba(4,8,10,0.42)', borderColor: 'rgba(255,255,255,0.22)' }]}>
          <Ionicons name={icon} size={19} color={accent} />
        </View>
        <View style={styles.hubArrow}><Ionicons name="arrow-forward" size={17} color="#FFFFFF" /></View>
      </View>
      <View style={styles.hubCopy}>
        <Text style={styles.hubTitle}>{title}</Text>
        <Text style={styles.hubDescription} numberOfLines={2}>{description}</Text>
      </View>
    </PressableScale>
  );
}

export default function ProgressScreen({ initialTab = 'overview', initialOpenFood = false }: { initialTab?: Tab; initialOpenFood?: boolean } = {}) {
  const isStandaloneNutrition = initialTab === 'nutrition';
  const responsive = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const routeParams = useLocalSearchParams<{ tab?: string }>();
  const queryClient = useQueryClient();
  const isNutritionRoute = routeParams.tab === 'nutrition';
  const [metrics, setMetrics] = useState<any[]>([]);
  const [nutrition, setNutrition] = useState<any[]>([]);
  const [todayData, setTodayData] = useState<any>(null);
  const [prs, setPrs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [weightInput, setWeightInput] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [activeTab, setActiveTab] = useState<Tab>(isNutritionRoute ? 'nutrition' : initialTab);
  const [activeAnalyticsChart, setActiveAnalyticsChart] = useState<AnalyticsChartTab>('heatmap');
  const [analyticsHeatmapRange, setAnalyticsHeatmapRange] = useState<AnalyticsRangeOption>(8);
  const [analyticsBalanceRange, setAnalyticsBalanceRange] = useState<AnalyticsRangeOption>(4);
  const [logFoodVisible, setLogFoodVisible] = useState(initialOpenFood);
  const tabBarRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    if (initialOpenFood) setLogFoodVisible(true);
  }, [initialOpenFood]);

  useEffect(() => {
    if (routeParams.tab === 'nutrition' || routeParams.tab === 'recovery') {
      setActiveTab(routeParams.tab);
    }
  }, [routeParams.tab]);

  const loadData = useCallback(async () => {
    setErrorMsg(null);

    // The primary Nutrition destination should not fetch body metrics or PRs.
    // Keep the shared visual components during this extraction step, but scope
    // the network work to the active product area.
    if (isStandaloneNutrition) {
      const nutritionResults = await Promise.allSettled([
        progressApi.getNutritionHistory(100),
        nutritionApi.getToday(),
      ]);
      const failures: any[] = [];
      if (nutritionResults[0].status === 'fulfilled') setNutrition(nutritionResults[0].value.data || []);
      else failures.push(nutritionResults[0].reason);
      if (nutritionResults[1].status === 'fulfilled') setTodayData(nutritionResults[1].value.data || null);
      else failures.push(nutritionResults[1].reason);

      if (failures.length === 2) setErrorMsg(describeApiError(failures[0]).message);
      else if (failures.length > 0) setErrorMsg('Some Nutrition data could not refresh. Your available data is still shown; pull down to retry.');
      return;
    }

    const results = await Promise.allSettled([
      progressApi.getMetrics(30),
      progressApi.getNutritionHistory(7),
      nutritionApi.getToday(),
      profileApi.getPRs(),
    ]);
    const failures: any[] = [];
    if (results[0].status === 'fulfilled') setMetrics(results[0].value.data || []);
    else failures.push(results[0].reason);
    if (results[1].status === 'fulfilled') setNutrition(results[1].value.data || []);
    else failures.push(results[1].reason);
    if (results[2].status === 'fulfilled') setTodayData(results[2].value.data || null);
    else failures.push(results[2].reason);
    if (results[3].status === 'fulfilled') setPrs(results[3].value.data || []);
    else failures.push(results[3].reason);

    if (failures.length === 4) setErrorMsg(describeApiError(failures[0]).message);
    else if (failures.length > 0) setErrorMsg('Some Progress data could not refresh. Your available data is still shown; pull down to retry.');
  }, [isStandaloneNutrition]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      await loadData();
      if (mounted) setLoading(false);
    })();
    return () => { mounted = false; };
  }, [loadData]);

  const hasFocusedOnce = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!hasFocusedOnce.current) {
      hasFocusedOnce.current = true;
      return;
    }
    void loadData();
  }, [loadData]));

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([
        loadData(),
        queryClient.invalidateQueries({
          queryKey: isStandaloneNutrition ? qk.nutrition.all : qk.analytics.all,
        }),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const logWeight = async () => {
    const weight = parseFloat(weightInput);
    if (!Number.isFinite(weight) || weight < 30 || weight > 300) {
      Alert.alert('Invalid weight', 'Enter a weight between 30 and 300 kg.');
      return;
    }
    try {
      await progressApi.logMetrics({ weight_kg: weight });
      setWeightInput('');
      await loadData();
    } catch (error) {
      Alert.alert('Error', describeApiError(error).message || 'Could not save weight.');
    }
  };

  const logRecovery = async () => {
    const score = Number.parseInt(recoveryInput, 10);
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      Alert.alert('Invalid score', 'Enter a whole number from 0 to 100.');
      return;
    }
    try {
      await progressApi.logMetrics({ recovery_score: score });
      setRecoveryInput('');
      await loadData();
    } catch (error) {
      Alert.alert('Error', describeApiError(error).message || 'Could not save recovery score.');
    }
  };

  const tabs: { key: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: 'body', label: 'Body', icon: 'body-outline' },
    { key: 'recovery', label: 'Recovery', icon: 'pulse-outline' },
    { key: 'review', label: 'Review', icon: 'document-text-outline' },
    { key: 'analytics', label: 'Analytics', icon: 'analytics-outline' },
  ];

  const selectTab = (tab: Tab) => {
    if (Platform.OS !== 'web' && !reduceMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setActiveTab(tab);
    const index = tabs.findIndex((item) => item.key === tab);
    const estimatedTabWidth = responsive.isTablet ? 128 : 112;
    tabBarRef.current?.scrollTo({ x: Math.max(0, index * estimatedTabWidth - 14), animated: true });
  };

  const rawCalorieTarget = Number(todayData?.targets?.calories);
  const targetCal = Number.isFinite(rawCalorieTarget) && rawCalorieTarget > 0 ? rawCalorieTarget : null;
  const sectionContext: Record<Tab, { title: string; description: string }> = {
    overview: { title: 'Progress overview', description: 'Choose what you want to log or review.' },
    body: { title: 'Body & strength', description: 'Track weight changes, training consistency and personal records in one place.' },
    nutrition: { title: 'Food & daily targets', description: 'Log meals and compare calories, protein and macros with today’s targets.' },
    recovery: { title: 'Recovery & readiness', description: 'Record how recovered you feel and follow muscle recovery trends between sessions.' },
    review: { title: 'Your weekly review', description: 'Look back at the week, understand what worked and see what to focus on next.' },
    analytics: { title: 'Training analytics', description: 'Explore longer-term training patterns, strength balance and performance trends.' },
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <View style={styles.headerTopRow}>
            <Logo size="sm" />
            <View style={{ flex: 1 }} />
            <ProfileAvatar size={36} onPress={() => router.push("/(tabs)/profile")} />
          </View>
          <Text style={styles.headerSub}>{isStandaloneNutrition ? 'Nutrition' : 'Progress'}</Text>
        </View>
        <ScrollView style={styles.flexFill} contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom, 12) + 44 }}>
          <SkeletonCard height={110} /><SkeletonCard height={80} /><SkeletonCard height={160} />
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AmbientGlow variant="workout" />
      <NutritionSearchModal visible={logFoodVisible} onClose={() => setLogFoodVisible(false)} onLogged={loadData} />
      <View style={[styles.header, { paddingTop: insets.top + 15 }]}>
        <View style={styles.headerTopRow}>
          <Logo size="sm" />
          <Text style={styles.headerEyebrow}>{isStandaloneNutrition ? 'DAILY INTAKE' : 'YOUR PERFORMANCE'}</Text>
          <View style={{ flex: 1 }} />
          <ProfileAvatar size={36} onPress={() => router.push("/(tabs)/profile")} />
        </View>
        <Text style={styles.headerSub}>{isStandaloneNutrition ? 'Nutrition.' : 'Progress.'}</Text>
        <Text style={styles.headerDescription}>{isStandaloneNutrition ? 'Log meals and keep daily calories, protein, macros and hydration on target.' : 'Training, nutrition and recovery — tracked over time.'}</Text>
      </View>

      {!isStandaloneNutrition && activeTab !== 'overview' && (
        responsive.isCompact ? (
          <View style={styles.compactProgressNav}>
            <PressableScale
              style={[styles.overviewBack, styles.compactOverviewBack]}
              onPress={() => setActiveTab('overview')}
              accessibilityRole="button"
              accessibilityLabel="Back to progress overview"
            >
              <Ionicons name="grid-outline" size={15} color={COLORS.textSecondary} />
              <Text style={styles.overviewBackText}>All progress sections</Text>
            </PressableScale>
            <View style={styles.compactTabGrid} accessibilityRole="tablist">
              {tabs.map((tab) => {
                const selected = activeTab === tab.key;
                return (
                  <PressableScale
                    key={tab.key}
                    style={[styles.tab, styles.compactTab, selected && styles.tabActive]}
                    onPress={() => selectTab(tab.key)}
                    accessibilityRole="tab"
                    accessibilityLabel={tab.label + ' progress category'}
                    accessibilityState={{ selected }}
                  >
                    <Ionicons name={tab.icon} size={15} color={selected ? COLORS.primaryGreen : COLORS.textMuted} />
                    <Text style={[styles.tabText, selected && styles.tabTextActive]}>{tab.label}</Text>
                  </PressableScale>
                );
              })}
            </View>
          </View>
        ) : (
          <View style={styles.progressNavRow}>
            <PressableScale
              style={styles.overviewBack}
              onPress={() => setActiveTab('overview')}
              accessibilityRole="button"
              accessibilityLabel="Back to progress overview"
            >
              <Ionicons name="grid-outline" size={15} color={COLORS.textSecondary} />
              <Text style={styles.overviewBackText}>Overview</Text>
            </PressableScale>
            <ScrollView
              ref={tabBarRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={[styles.tabBarScroll, { flex: 1 }]}
              contentContainerStyle={[styles.tabBar, responsive.isTablet && styles.tabBarWide]}
              keyboardShouldPersistTaps="handled"
              accessibilityRole="tablist"
            >
              {tabs.map((tab) => {
                const selected = activeTab === tab.key;
                return (
                  <PressableScale
                    key={tab.key}
                    style={[styles.tab, responsive.isTablet && styles.tabWide, selected && styles.tabActive]}
                    onPress={() => selectTab(tab.key)}
                    accessibilityRole="tab"
                    accessibilityLabel={tab.label + ' progress category'}
                    accessibilityState={{ selected }}
                  >
                    <Ionicons name={tab.icon} size={14} color={selected ? COLORS.primaryGreen : COLORS.textMuted} />
                    <Text style={[styles.tabText, selected && styles.tabTextActive]}>{tab.label}</Text>
                  </PressableScale>
                );
              })}
            </ScrollView>
          </View>
        )
      )}

      {!!errorMsg && (
        <View style={styles.errorBanner}>
          <Ionicons name="cloud-offline-outline" size={15} color={COLORS.recoveryMed} />
          <Text style={styles.errorBannerText}>{errorMsg}</Text>
          <PressableScale onPress={onRefresh} accessibilityRole="button" accessibilityLabel="Retry Progress data refresh">
            <Text style={styles.errorRetry}>Retry</Text>
          </PressableScale>
        </View>
      )}

      {!isStandaloneNutrition && activeTab !== 'overview' && (
        <View style={styles.sectionIntro}>
          <View style={styles.sectionIntroMark} />
          <View style={styles.sectionIntroCopy}>
            <Text style={styles.sectionIntroTitle}>{sectionContext[activeTab].title}</Text>
            <Text style={styles.sectionIntroText}>{sectionContext[activeTab].description}</Text>
          </View>
        </View>
      )}

      {activeTab === 'overview' ? (
        <Reveal key="overview" distance={7} style={styles.flexFill}>
          <ScrollView
            style={styles.hubScroll}
            contentContainerStyle={[styles.hubContent, { width: '100%', maxWidth: responsive.pageMaxWidth, alignSelf: 'center', paddingBottom: Math.max(insets.bottom, 12) + 44 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primaryGreen} />}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.hubIntro}>
              <Text style={styles.hubEyebrow}>TRACKING</Text>
              <Text style={styles.hubHeading}>Your progress</Text>
              <Text style={styles.hubSubheading}>Log a new entry or open a section to review your training data.</Text>
            </View>
            <ProgressHubCard
              icon="body-outline"
              title="Body & strength"
              description="Weight history, training consistency and personal records."
              accent={COLORS.primaryGreen}
              imageUri="https://images.unsplash.com/photo-1639653817478-5f93a0e6b711?auto=format&fit=crop&w=1200&q=82"
              onPress={() => selectTab('body')}
              wide
            />
            <View style={styles.hubGrid}>
              <ProgressHubCard
                icon="pulse-outline"
                title="Recovery"
                description="Readiness and muscle recovery."
                accent={COLORS.strain}
                imageUri="https://images.unsplash.com/photo-1761839256547-0a1cd11b6dfb?auto=format&fit=crop&w=1200&q=82"
                onPress={() => selectTab('recovery')}
              />
              <ProgressHubCard
                icon="analytics-outline"
                title="Analytics"
                description="Training trends and performance."
                accent={COLORS.recoveryBlue}
                imageUri="https://images.unsplash.com/photo-1648995361141-30676a75fd27?auto=format&fit=crop&w=1200&q=82"
                onPress={() => selectTab('analytics')}
              />
              <ProgressHubCard
                icon="calendar-outline"
                title="Weekly review"
                description="Sessions, consistency and weekly patterns."
                accent={COLORS.coachPurple}
                imageUri="https://images.unsplash.com/photo-1644412448740-40e5b6ded2dc?auto=format&fit=crop&w=1200&q=82"
                onPress={() => selectTab('review')}
              />
            </View>
          </ScrollView>
        </Reveal>
      ) : activeTab === 'review' ? (
        <Reveal key={activeTab} distance={7} style={styles.flexFill}><WeeklyReviewScreen /></Reveal>
      ) : activeTab === 'analytics' ? (
        <Reveal key={activeTab} distance={7} style={styles.flexFill}><ScrollView
          style={styles.flexFill}
          contentContainerStyle={[styles.scroll, { width: '100%', maxWidth: responsive.pageMaxWidth, alignSelf: 'center', paddingBottom: Math.max(insets.bottom, 12) + 44 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primaryGreen} />}
        >
          <AnalyticsScreen
            embedded
            activeChart={activeAnalyticsChart}
            onActiveChartChange={setActiveAnalyticsChart}
            heatmapRange={analyticsHeatmapRange}
            onHeatmapRangeChange={setAnalyticsHeatmapRange}
            balanceRange={analyticsBalanceRange}
            onBalanceRangeChange={setAnalyticsBalanceRange}
          />
        </ScrollView></Reveal>
      ) : (
        <Reveal key={activeTab} distance={7} style={styles.flexFill}><ScrollView
          style={styles.flexFill}
          contentContainerStyle={[styles.scroll, { width: '100%', maxWidth: responsive.pageMaxWidth, alignSelf: 'center', paddingBottom: Math.max(insets.bottom, 12) + 44 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primaryGreen} />}
        >
          {activeTab === 'body' && (
            <>
              <View style={styles.logCard}>
                <Text style={styles.sectionLabel}>LOG WEIGHT</Text>
                <View style={styles.inputRow}>
                  <TextInput style={styles.numInput} placeholder="e.g. 78.5" placeholderTextColor={COLORS.textMuted} value={weightInput} onChangeText={setWeightInput} keyboardType="decimal-pad" returnKeyType="done" onSubmitEditing={logWeight} accessibilityLabel="Body weight in kilograms" />
                  <Text style={styles.unitLabel}>kg</Text>
                  <PressableScale style={styles.logBtn} onPress={logWeight} accessibilityRole="button">
                    <LinearGradient colors={[COLORS.actionGradientStart, COLORS.actionGradientEnd]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFillObject, { pointerEvents: 'none' }]} />
                    <Text style={styles.logBtnText}>LOG</Text>
                  </PressableScale>
                </View>
              </View>
              <WeightChart metrics={metrics} />
              {(() => {
                const latestWeight = metrics.find((metric) => metric.weight_kg)?.weight_kg;
                const weightMetrics = metrics.filter((metric) => metric.weight_kg);
                const delta = weightMetrics.length < 2 ? null : +(weightMetrics[0].weight_kg - weightMetrics[weightMetrics.length - 1].weight_kg).toFixed(1);
                if (!latestWeight) return null;
                return (
                  <View style={styles.statsGrid}>
                    <View style={styles.statCard}><Text style={styles.statVal}>{latestWeight} kg</Text><Text style={styles.statLabel}>LATEST LOG</Text></View>
                    {delta !== null && <View style={styles.statCard}><Text style={[styles.statVal, { color: delta === 0 ? COLORS.textSecondary : delta < 0 ? COLORS.recoveryHigh : COLORS.recoveryMed }]}>{delta > 0 ? '+' : ''}{delta} kg</Text><Text style={styles.statLabel}>CHANGE IN LOGS</Text></View>}
                    <View style={styles.statCard}><Text style={styles.statVal}>{weightMetrics.length}</Text><Text style={styles.statLabel}>WEIGH-INS</Text></View>
                  </View>
                );
              })()}
              <StreaksRow metrics={metrics} nutrition={nutrition} anchorDate={todayData?.date} />
              <PRTable prs={prs} />
            </>
          )}

          {activeTab === 'nutrition' && (
            <>
              <View style={styles.nutritionCover}>
                <Image source={{ uri: 'https://images.unsplash.com/photo-1762631383378-115f2d4cbe07?auto=format&fit=crop&w=1400&q=85' }} style={StyleSheet.absoluteFillObject} contentFit="cover" transition={220} cachePolicy="memory-disk" />
                <LinearGradient
                  colors={['rgba(4,8,10,0.02)', 'rgba(4,8,10,0.38)', 'rgba(4,8,10,0.88)']}
                  locations={[0, 0.45, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={[StyleSheet.absoluteFillObject, { pointerEvents: 'none' }]}
                />
                <View style={styles.nutritionCoverContent}>
                  <Text style={styles.nutritionCoverEyebrow}>TODAY'S INTAKE</Text>
                  <Text style={styles.nutritionCoverTitle}>
                    {Math.round(todayData?.consumed?.calories || 0).toLocaleString()} <Text style={styles.nutritionCoverUnit}>kcal</Text>
                  </Text>
                  <Text style={styles.nutritionCoverDescription}>
                    {todayData ? 'Your food log, portions and macro balance.' : 'Start with what you ate. Refine the details as you go.'}
                  </Text>
                  <PressableScale style={styles.nutritionCoverAction} onPress={() => setLogFoodVisible(true)} accessibilityRole="button">
                    <Ionicons name="add" size={17} color={COLORS.background} />
                    <Text style={styles.nutritionCoverActionText}>Log a meal</Text>
                  </PressableScale>
                </View>
              </View>
              <TodayMacros todayData={todayData} />
              <TodayMeals meals={todayData?.meals_today || []} />
              <CaloriesChart history={nutrition} targetCal={targetCal} />
              <ProteinAdherenceBar history={nutrition} />
              {nutrition.length === 0 && (
                <View style={styles.emptyCard}>
                  <Ionicons name="nutrition-outline" size={36} color={COLORS.textDim} />
                  <Text style={styles.emptyNote}>Search a food or create a custom entry to start tracking your nutrition.</Text>
                </View>
              )}
            </>
          )}

          {activeTab === 'recovery' && (
            <>
              <MuscleRecoveryMap />
              <RecoveryTrend metrics={metrics} />
              <View style={styles.logCard}>
                <Text style={styles.sectionLabel}>LOG RECOVERY SCORE</Text>
                <Text style={styles.helperText}>How recovered do you feel today? (0 = exhausted · 100 = fully recovered)</Text>
                <View style={styles.inputRow}>
                  <TextInput style={styles.numInput} placeholder="e.g. 75" placeholderTextColor={COLORS.textMuted} value={recoveryInput} onChangeText={setRecoveryInput} keyboardType="numeric" returnKeyType="done" onSubmitEditing={logRecovery} accessibilityLabel="Self-reported recovery score from 0 to 100" />
                  <Text style={styles.unitLabel}>/ 100</Text>
                  <PressableScale style={styles.logBtn} onPress={logRecovery} accessibilityRole="button">
                      <LinearGradient colors={[COLORS.actionGradientStart, COLORS.actionGradientEnd]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFillObject, { pointerEvents: 'none' }]} />
                      <Text style={styles.logBtnText}>LOG</Text>
                    </PressableScale>
                </View>
              </View>
              <View style={styles.chartCard}>
                <Text style={styles.sectionLabel}>RECENT SELF-REPORTED SCORES</Text>
                {metrics.filter((metric) => metric.recovery_score != null).slice(0, 7).map((metric, index) => {
                  const score = metric.recovery_score;
                  const color = recoveryColor(score);
                  return (
                    <View key={metric.recorded_date || index} style={styles.recoveryRow}>
                      <Text style={styles.recoveryDate}>{(metric.recorded_date || '').slice(5) || '—'}</Text>
                      <View style={styles.recoveryTrack}><View style={[styles.recoveryFill, { width: (Math.max(0, Math.min(100, score)) + '%') as any, backgroundColor: color }]} /></View>
                      <Text style={[styles.recoveryScore, { color }]}>{score}%</Text>
                    </View>
                  );
                })}
                {metrics.filter((metric) => metric.recovery_score != null).length === 0 && <Text style={styles.emptyNote}>No recovery data yet. Log your first score above.</Text>}
              </View>
            </>
          )}
          <View style={{ height: 40 }} />
        </ScrollView></Reveal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  flexFill: { flex: 1, minHeight: 0 },
  compactProgressNav: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8, gap: 8 },
  compactOverviewBack: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 12 },
  compactTabGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  compactTab: {
    flexBasis: '48%',
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 46,
    paddingHorizontal: 12,
    justifyContent: 'flex-start',
    borderRadius: 13,
  },
  progressNavRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4 },
  overviewBack: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 12, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  overviewBackText: { color: COLORS.textSecondary, fontFamily: FONTS.semibold, fontSize: 11 },
  hubScroll: { flex: 1, minHeight: 0 },
  hubContent: { paddingHorizontal: 18, paddingTop: 17, paddingBottom: 36, gap: 12 },
  hubIntro: { gap: 5, marginBottom: 7 },
  hubEyebrow: { color: COLORS.primaryBlue, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 1.25 },
  hubHeading: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 25, lineHeight: 31, letterSpacing: -0.6 },
  hubSubheading: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 18, maxWidth: 360 },
  hubGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginTop: 1 },
  hubCard: { width: '48%', minHeight: 156, borderRadius: 17, overflow: 'hidden', position: 'relative', padding: 13, justifyContent: 'space-between', backgroundColor: COLORS.cardElevated },
  hubCardWide: { width: '100%', minHeight: 190, padding: 16 },
  hubCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  hubIcon: { width: 36, height: 36, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  hubArrow: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(4,8,10,0.42)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  hubCopy: { minWidth: 0, gap: 4 },
  hubTitle: { color: '#FFFFFF', fontFamily: FONTS.numericSemibold, fontSize: 15, lineHeight: 19 },
  hubDescription: { color: 'rgba(255,255,255,0.84)', fontFamily: FONTS.regular, fontSize: 11, lineHeight: 14 },
  header: { paddingHorizontal: 20, paddingBottom: 19, borderBottomWidth: 1, borderBottomColor: COLORS.border, gap: 7 },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 7 },
  headerEyebrow: { fontFamily: FONTS.bold,  color: COLORS.primaryGreen, fontSize: 11, fontWeight: '800', letterSpacing: 1.75 },
  headerDescription: { fontFamily: FONTS.regular,  color: COLORS.textSecondary, fontSize: 13, lineHeight: 19, marginTop: 2 },
  headerSub: { fontFamily: FONTS.semibold,  color: COLORS.text, fontSize: 27, lineHeight: 32, fontWeight: '600', letterSpacing: -0.7 },
  tabBarScroll: { borderBottomWidth: 0, flexGrow: 0, backgroundColor: 'transparent' },
  tabBar: { paddingHorizontal: 18, paddingTop: 9, paddingBottom: 10, gap: 8, flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center' },
  tabBarWide: { justifyContent: 'center' },
  tab: { flexGrow: 0, flexShrink: 0, minWidth: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7, minHeight: 40, paddingVertical: 10, paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: 'transparent', backgroundColor: 'transparent' },
  tabWide: { minWidth: 120 },
  tabActive: { backgroundColor: alpha(COLORS.primaryGreen, 0.12), borderColor: alpha(COLORS.primaryGreen, 0.24) },
  tabText: { fontFamily: FONTS.semibold,  color: COLORS.textMuted, fontSize: 11, fontWeight: '600', letterSpacing: 0.1 },
  tabTextActive: { color: COLORS.primaryGreen },
  sectionIntro: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginHorizontal: 18, marginTop: 12, marginBottom: 2, padding: 13, borderRadius: 15, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  sectionIntroMark: { width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: COLORS.primaryGreen },
  sectionIntroCopy: { flex: 1, minWidth: 0, gap: 3 },
  sectionIntroTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 13 },
  sectionIntroText: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11, lineHeight: 16 },
  errorBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 10, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.cardElevated },
  errorBannerText: { fontFamily: FONTS.regular,  color: COLORS.textSecondary, flex: 1, fontSize: 11, lineHeight: 15 },
  errorRetry: { fontFamily: FONTS.bold,  color: COLORS.primaryGreen, fontSize: 11, fontWeight: '700' },
  scroll: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40 },
  logCard: { backgroundColor: 'transparent', borderRadius: 0, paddingHorizontal: 0, paddingVertical: 13, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border, marginBottom: 17 },
  sectionLabel: { fontFamily: FONTS.bold,  color: COLORS.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1.5, marginBottom: 10 },
  helperText: { fontFamily: FONTS.regular,  color: COLORS.textMuted, fontSize: 11, lineHeight: 16, marginBottom: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  numInput: { fontFamily: FONTS.numericSemibold,  flex: 1, backgroundColor: COLORS.inputBg, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: COLORS.text, fontSize: 20, fontWeight: '700', borderWidth: 1, borderColor: COLORS.border },
  unitLabel: { fontFamily: FONTS.semibold,  color: COLORS.textMuted, fontSize: 14, fontWeight: '600' },
  logBtn: { backgroundColor: COLORS.primaryGreen, borderRadius: 10, paddingHorizontal: 17, paddingVertical: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  logBtnText: { fontFamily: FONTS.bold,  color: COLORS.background, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  macrosCard: { backgroundColor: 'transparent', borderRadius: 0, paddingHorizontal: 0, paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border, marginBottom: 17 },
  macroGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 13, paddingHorizontal: 2 },
  remainingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10 },
  remainingLabel: { fontFamily: FONTS.semibold,  color: COLORS.textMuted, fontSize: 11, fontWeight: '600' },
  remainingVal: { fontFamily: FONTS.regular,  color: COLORS.textSecondary, fontSize: 11 },
  waterHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, marginBottom: 7 },
  waterTrack: { height: 7, backgroundColor: COLORS.border, borderRadius: 8, overflow: 'hidden' },
  waterFill: { height: '100%', backgroundColor: COLORS.strain, borderRadius: 8 },
  mealListCard: { backgroundColor: 'transparent', borderRadius: 0, paddingHorizontal: 0, paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border, marginBottom: 17 },
  mealListHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  mealCount: { color: COLORS.textMuted, fontFamily: FONTS.semibold, fontSize: 11 },
  mealRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderTopWidth: 1, borderTopColor: COLORS.border },
  mealCopy: { flex: 1, minWidth: 0, gap: 3 },
  mealName: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 13 },
  mealMeta: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11 },
  mealCalories: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 12 },
  statsGrid: { flexDirection: 'row', gap: 0, marginBottom: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border },
  statCard: { flex: 1, minWidth: 0, backgroundColor: 'transparent', borderRadius: 0, paddingHorizontal: 5, paddingVertical: 14, alignItems: 'center', borderWidth: 0 },
  statVal: { fontFamily: FONTS.numericSemibold,  color: COLORS.primaryGreen, fontSize: 18, fontWeight: '800' },
  statLabel: { fontFamily: FONTS.bold,  color: COLORS.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1, marginTop: 2 },
  chartCard: { backgroundColor: 'transparent', borderRadius: 0, paddingHorizontal: 0, paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border, marginBottom: 17 },
  nutritionCover: { minHeight: 190, borderRadius: 18, overflow: 'hidden', position: 'relative', marginBottom: 17, backgroundColor: COLORS.cardElevated },
  nutritionCoverContent: { flex: 1, minHeight: 190, padding: 16, justifyContent: 'flex-end', alignItems: 'flex-start' },
  nutritionCoverEyebrow: { color: 'rgba(255,255,255,0.88)', fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.2, marginBottom: 6 },
  nutritionCoverTitle: { color: '#FFFFFF', fontFamily: FONTS.numericBold, fontSize: 29, lineHeight: 34 },
  nutritionCoverUnit: { color: 'rgba(255,255,255,0.92)', fontFamily: FONTS.semibold, fontSize: 15 },
  nutritionCoverDescription: { color: 'rgba(255,255,255,0.86)', fontFamily: FONTS.regular, fontSize: 11, lineHeight: 15, marginTop: 3, marginBottom: 12 },
  nutritionCoverAction: { minHeight: 38, paddingHorizontal: 12, borderRadius: 11, backgroundColor: COLORS.primaryGreen, flexDirection: 'row', alignItems: 'center', gap: 5 },
  nutritionCoverActionText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 11 },
  streaksRow: { flexDirection: 'row', gap: 0, marginBottom: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.border },
  streakCard: { flex: 1, backgroundColor: 'transparent', borderRadius: 0, paddingHorizontal: 8, paddingVertical: 12, alignItems: 'center', borderWidth: 0 },
  streakVal: { fontFamily: FONTS.numericSemibold,  color: COLORS.text, fontSize: 22, fontWeight: '800', marginTop: 4 },
  streakLabel: { fontFamily: FONTS.bold,  color: COLORS.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginTop: 2 },
  recoveryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  recoveryDate: { fontFamily: FONTS.regular,  color: COLORS.textMuted, fontSize: 11, width: 36 },
  recoveryTrack: { flex: 1, height: 4, backgroundColor: COLORS.inputBg, borderRadius: 2, overflow: 'hidden' },
  recoveryFill: { height: 4, borderRadius: 2 },
  recoveryScore: { fontFamily: FONTS.numericSemibold,  width: 36, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  prRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  prName: { fontFamily: FONTS.regular,  color: COLORS.textSecondary, fontSize: 13, flex: 1 },
  prWeight: { fontFamily: FONTS.numericSemibold,  color: COLORS.text, fontSize: 14, fontWeight: '800' },
  prReps: { fontFamily: FONTS.regular,  color: COLORS.textMuted, fontSize: 12 },
  emptyNote: { fontFamily: FONTS.regular,  color: COLORS.textMuted, fontSize: 13, textAlign: 'center', paddingVertical: 16 },
  emptyCard: { alignItems: 'center', paddingVertical: 32, gap: 12 },
});

