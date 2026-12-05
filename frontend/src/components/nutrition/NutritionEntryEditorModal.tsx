import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nutritionApi, describeApiError } from '../../utils/api';
import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';

type EditableField = 'meal_name' | 'log_date' | 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'water_ml' | 'notes';
type NutritionEntry = {
  id: string;
  meal_name?: string | null;
  log_date?: string | null;
  calories?: number | null;
  protein_g?: number | null;
  carbs_g?: number | null;
  fat_g?: number | null;
  water_ml?: number | null;
  notes?: string | null;
};

const FIELD_DEFINITIONS: { key: EditableField; label: string; keyboard?: 'default' | 'decimal-pad' | 'number-pad'; multiline?: boolean }[] = [
  { key: 'meal_name', label: 'MEAL NAME' },
  { key: 'log_date', label: 'LOG DATE (YYYY-MM-DD)' },
  { key: 'calories', label: 'CALORIES (KCAL)', keyboard: 'number-pad' },
  { key: 'protein_g', label: 'PROTEIN (G)', keyboard: 'decimal-pad' },
  { key: 'carbs_g', label: 'CARBS (G)', keyboard: 'decimal-pad' },
  { key: 'fat_g', label: 'FAT (G)', keyboard: 'decimal-pad' },
  { key: 'water_ml', label: 'WATER (ML)', keyboard: 'number-pad' },
  { key: 'notes', label: 'NOTES', multiline: true },
];

export default function NutritionEntryEditorModal({
  visible,
  entry,
  onClose,
  onSaved,
}: {
  visible: boolean;
  entry: NutritionEntry | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [values, setValues] = useState<Record<EditableField, string>>({
    meal_name: '',
    log_date: '',
    calories: '',
    protein_g: '',
    carbs_g: '',
    fat_g: '',
    water_ml: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible || !entry) return;
    setValues({
      meal_name: entry.meal_name ?? '',
      log_date: String(entry.log_date ?? '').slice(0, 10),
      calories: entry.calories == null ? '' : String(entry.calories),
      protein_g: entry.protein_g == null ? '' : String(entry.protein_g),
      carbs_g: entry.carbs_g == null ? '' : String(entry.carbs_g),
      fat_g: entry.fat_g == null ? '' : String(entry.fat_g),
      water_ml: entry.water_ml == null ? '' : String(entry.water_ml),
      notes: entry.notes ?? '',
    });
  }, [visible, entry]);

  const change = (key: EditableField, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    if (!entry?.id || saving) return;
    const mealName = values.meal_name.trim();
    if (!mealName) {
      Alert.alert('Meal name required', 'Add a name before saving this entry.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.log_date) || Number.isNaN(Date.parse(values.log_date + 'T00:00:00'))) {
      Alert.alert('Check the date', 'Use a valid date in YYYY-MM-DD format.');
      return;
    }

    const payload: Record<string, unknown> = {
      meal_name: mealName,
      log_date: values.log_date,
      notes: values.notes.trim(),
    };
    const numericRules: { key: Exclude<EditableField, 'meal_name' | 'log_date' | 'notes'>; integer: boolean; max: number }[] = [
      { key: 'calories', integer: true, max: 10000 },
      { key: 'protein_g', integer: false, max: 1000 },
      { key: 'carbs_g', integer: false, max: 1000 },
      { key: 'fat_g', integer: false, max: 1000 },
      { key: 'water_ml', integer: true, max: 20000 },
    ];
    for (const rule of numericRules) {
      const raw = values[rule.key].trim();
      if (!raw) continue;
      const parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > rule.max || (rule.integer && !Number.isInteger(parsed))) {
        Alert.alert('Check ' + rule.key.replace('_g', ''), 'Enter a valid non-negative ' + (rule.integer ? 'whole number' : 'number') + '.');
        return;
      }
      payload[rule.key] = parsed;
    }

    setSaving(true);
    try {
      await nutritionApi.updateLog(entry.id, payload);
      onSaved();
      onClose();
    } catch (error) {
      Alert.alert('Could not update meal', describeApiError(error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
          <TouchableOpacity onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close edit meal">
            <Ionicons name="close" size={21} color={COLORS.text} />
          </TouchableOpacity>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>FOOD DIARY</Text>
            <Text style={styles.title}>Edit entry</Text>
          </View>
          <View style={styles.headerIcon}><Ionicons name="create-outline" size={18} color={COLORS.primaryGreen} /></View>
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 28 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.intro}>Correct the saved meal or adjust its portion values. Your diary totals and meal suggestions refresh after saving.</Text>
          <View style={styles.form}>
            {FIELD_DEFINITIONS.map((field) => (
              <View key={field.key} style={styles.field}>
                <Text style={styles.label}>{field.label}</Text>
                <TextInput
                  style={[styles.input, field.multiline && styles.multiline]}
                  value={values[field.key]}
                  onChangeText={(value) => change(field.key, value)}
                  keyboardType={field.keyboard || 'default'}
                  multiline={field.multiline}
                  maxLength={field.key === 'meal_name' ? 100 : field.key === 'notes' ? 300 : 30}
                  placeholder={field.key === 'notes' ? 'Optional notes or estimate assumptions' : 'Enter ' + field.label.toLowerCase()}
                  placeholderTextColor={COLORS.textMuted}
                  keyboardAppearance="dark"
                  selectionColor={COLORS.primaryGreen}
                  underlineColorAndroid="transparent"
                  accessibilityLabel={field.label}
                />
              </View>
            ))}
          </View>

          <TouchableOpacity style={[styles.saveButton, saving && styles.saveDisabled]} onPress={save} disabled={saving} accessibilityRole="button">
            {saving ? <ActivityIndicator color={COLORS.background} /> : <Ionicons name="checkmark" size={17} color={COLORS.background} />}
            <Text style={styles.saveText}>{saving ? 'Saving changes…' : 'Save changes'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  close: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.card },
  headerCopy: { flex: 1, gap: 2 },
  eyebrow: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.4 },
  title: { color: COLORS.text, fontFamily: FONTS.numericSemibold, fontSize: 22 },
  headerIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(COLORS.primaryGreen, 0.1), borderWidth: 1, borderColor: alpha(COLORS.primaryGreen, 0.2) },
  content: { padding: 20, gap: 18 },
  intro: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 18 },
  form: { gap: 13 },
  field: { gap: 6 },
  label: { color: COLORS.textMuted, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1 },
  input: { minHeight: 46, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, color: COLORS.text, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, fontFamily: FONTS.medium, fontSize: 13 },
  multiline: { minHeight: 82, textAlignVertical: 'top' },
  saveButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 13, backgroundColor: COLORS.primaryGreen },
  saveDisabled: { opacity: 0.6 },
  saveText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 13 },
});
