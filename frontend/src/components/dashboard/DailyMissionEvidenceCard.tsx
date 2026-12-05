import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import { RADIUS, SPACING } from '../../theme/spacing';

export interface DailyMissionEvidenceContext {
  run_id?: string | null;
  decision_run_id?: string | null;
  local_date?: string | null;
  timezone_name?: string | null;
  status?: string | null;
  persisted?: boolean | null;
  evidence?: Array<{
    key?: string;
    label?: string;
    source_type?: string;
    value?: any;
    unit?: string | null;
    method?: string | null;
    origin?: string;
    availability?: string;
  }>;
  missing_inputs?: string[];
  uncertainty?: string[];
  training?: { recommended_type?: string | null; training_day?: boolean; message?: string | null };
  workout?: { recommended_type?: string | null; message?: string | null };
  recovery?: { score_pct?: number | null; action?: string | null; data_completeness_pct?: number | null; message?: string | null };
  nutrition?: {
    logged?: boolean | null;
    entries_count?: number | null;
    consumed?: Record<string, number>;
    targets?: Record<string, number>;
    target_source?: string | null;
    target_confidence?: string | null;
    message?: string | null;
  };
  consumed?: Record<string, number>;
}

function pretty(value?: string | null) {
  return String(value || 'Not available').replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}
function valueText(value: any) {
  if (value == null) return 'Not available';
  if (typeof value !== 'object') return String(value);
  if ('score_pct' in value) return value.score_pct == null ? 'Not available' : String(value.score_pct) + '% estimate';
  if ('calories' in value && 'protein_g' in value) {
    return Math.round(value.calories || 0).toLocaleString('en-IN') + ' kcal · ' + Math.round(value.protein_g || 0) + 'g protein';
  }
  return Object.entries(value).filter(([, v]) => v != null && typeof v !== 'object').slice(0, 3).map(([k,v]) => k.replace(/_/g,' ') + ': ' + String(v)).join(' · ') || 'Recorded';
}

export default function DailyMissionEvidenceCard({ context, compact = false }: {
  context?: DailyMissionEvidenceContext | null;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!context) return null;
  const training = context.training || context.workout || {};
  const recovery = context.recovery || {};
  const nutrition = context.nutrition || {};
  const consumed = nutrition.consumed || context.consumed || {};
  const coverage = recovery.data_completeness_pct;
  const targetEstimate = nutrition.target_confidence === 'estimated';
  const trainingLabel = training.recommended_type ? pretty(training.recommended_type) : 'No active plan';
  const recoveryLabel = recovery.score_pct == null ? 'Unavailable' : Math.round(recovery.score_pct) + '% estimate';
  const intakeLabel = nutrition.logged === false
    ? 'No food logged today'
    : nutrition.logged === true
      ? Math.round(consumed.calories || 0).toLocaleString('en-IN') + ' kcal · ' + Math.round(consumed.protein_g || 0) + 'g protein'
      : 'Intake status unavailable';
  const evidence = context.evidence || [];
  const missing = context.missing_inputs || [];
  const uncertainty = context.uncertainty || [];

  return (
    <View style={[styles.card, compact && styles.compact]}>
      <View style={styles.header}>
        <View style={styles.copy}>
          <Text style={styles.eyebrow}>TODAY'S DECISION BASIS</Text>
          <Text style={styles.title}>What VYRN is using</Text>
        </View>
        <TouchableOpacity
          style={styles.toggle}
          onPress={() => setExpanded(v => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={expanded ? 'Hide decision evidence' : 'Show decision evidence'}
        >
          <Text style={styles.toggleText}>{expanded ? 'Less' : 'Details'}</Text>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={13} color={COLORS.primaryGreen} />
        </TouchableOpacity>
      </View>
      <View style={styles.rows}>
        <View style={styles.row}>
          <View style={[styles.icon, { backgroundColor: alpha(COLORS.strain, .1) }]}><Ionicons name="barbell-outline" size={15} color={COLORS.strain} /></View>
          <View style={styles.rowCopy}>
            <Text style={styles.label}>TRAINING</Text>
            <Text style={styles.value}>{trainingLabel}</Text>
            <Text style={styles.detail}>{training.message || 'Based on the active plan and today’s schedule.'}</Text>
          </View>
        </View>
        <View style={styles.row}>
          <View style={[styles.icon, { backgroundColor: alpha(COLORS.recoveryHigh, .1) }]}><Ionicons name="pulse-outline" size={15} color={COLORS.recoveryHigh} /></View>
          <View style={styles.rowCopy}>
            <Text style={styles.label}>RECOVERY</Text>
            <Text style={styles.value}>{recoveryLabel}</Text>
            <Text style={styles.detail}>{coverage == null ? 'Input coverage unavailable' : Math.round(coverage) + '% of weighted inputs observed'}</Text>
          </View>
        </View>
        <View style={styles.row}>
          <View style={[styles.icon, { backgroundColor: alpha(COLORS.protein, .1) }]}><Ionicons name="nutrition-outline" size={15} color={COLORS.protein} /></View>
          <View style={styles.rowCopy}>
            <Text style={styles.label}>NUTRITION</Text>
            <Text style={styles.value}>{intakeLabel}</Text>
            <Text style={styles.detail}>
              {targetEstimate ? 'Targets are estimates from an incomplete profile.' : nutrition.logged ? 'Summed from today’s logged entries.' : 'Totals are not treated as actual intake until entries are logged.'}
            </Text>
          </View>
        </View>
      </View>
      {expanded ? (
        <View style={styles.details}>
          <Text style={styles.detailTitle}>SOURCE RECORDS</Text>
          {evidence.map((item, index) => (
            <View key={item.key || String(index)} style={styles.evidenceRow}>
              <View style={styles.evidenceCopy}>
                <Text style={styles.evidenceLabel}>{item.label || pretty(item.key)}</Text>
                <Text style={styles.evidenceSource}>{pretty(item.source_type)} · {pretty(item.origin)}</Text>
                {item.method ? <Text style={styles.detail}>{item.method}</Text> : null}
              </View>
              <View style={styles.evidenceValue}>
                <Text style={styles.valueText}>{valueText(item.value)}</Text>
                <Text style={[styles.availability, item.availability === 'available' ? styles.available : styles.unavailable]}>{pretty(item.availability)}</Text>
              </View>
            </View>
          ))}
          {missing.length ? <Text style={styles.warning}>Missing: {missing.map(v => v.replace(/^[^.]+\./, '').replace(/_/g, ' ')).join(', ')}.</Text> : null}
          {uncertainty.map((note, i) => <Text key={i} style={styles.detail}>{note}</Text>)}
          <Text style={styles.footnote}>Evidence coverage is not a probability of correctness.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: SPACING.lg, padding: SPACING.lg, borderRadius: RADIUS.card, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.cardBorder },
  compact: { marginBottom: SPACING.sm, padding: SPACING.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm, marginBottom: SPACING.md },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  eyebrow: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.2 },
  title: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 14, lineHeight: 18 },
  toggle: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, borderRadius: 10, backgroundColor: COLORS.cardElevated },
  toggleText: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold, fontSize: 10 },
  rows: { gap: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  icon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowCopy: { flex: 1, minWidth: 0, gap: 1 },
  label: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1 },
  value: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 12, lineHeight: 17 },
  detail: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14 },
  details: { marginTop: SPACING.md, paddingTop: SPACING.md, borderTopWidth: 1, borderTopColor: COLORS.border, gap: SPACING.sm },
  detailTitle: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1 },
  evidenceRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  evidenceCopy: { flex: 1, minWidth: 0, gap: 2 },
  evidenceLabel: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 10, lineHeight: 14 },
  evidenceSource: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 10 },
  evidenceValue: { maxWidth: '42%', alignItems: 'flex-end', gap: 3 },
  valueText: { color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 10, textAlign: 'right' },
  availability: { fontFamily: FONTS.bold, fontSize: 10, letterSpacing: .7, textTransform: 'uppercase' },
  available: { color: COLORS.recoveryHigh },
  unavailable: { color: COLORS.recoveryMed },
  warning: { color: COLORS.recoveryMed, fontFamily: FONTS.medium, fontSize: 10, lineHeight: 14 },
  footnote: { color: COLORS.textMuted, fontFamily: FONTS.medium, fontSize: 10, lineHeight: 13 },
});
