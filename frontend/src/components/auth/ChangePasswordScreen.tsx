import React, { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { authApi } from '../../utils/api';
import { COLORS } from '../../theme/colors';
import { useStore } from '../../store';
import { FONTS } from '../../theme/typography';
import Logo from '../shared/Logo';
import PressableScale from '../ui/PressableScale';

export default function ChangePasswordScreen() {
  const insets = useSafeAreaInsets();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const user = useStore((state) => state.user);
  const setAuth = useStore((state) => state.setAuth);

  const savePassword = async () => {
    if (password.length < 8) {
      Alert.alert('Password too short', 'Use at least 8 characters.');
      return;
    }
    if (password !== confirmation) {
      Alert.alert('Passwords do not match', 'Enter the same new password in both fields.');
      return;
    }
    setSaving(true);
    try {
      const response = await authApi.updatePassword(password);
      const nextToken = response.data?.access_token;
      if (typeof nextToken !== 'string' || !nextToken) {
        throw new Error('Your password was changed, but the secure session could not be refreshed. Please sign in again.');
      }
      await setAuth(user || { id: null }, nextToken);
      Alert.alert('Password updated', 'Your VYRN account password has been changed.');
      router.replace('/(tabs)');
    } catch (error: any) {
      Alert.alert('Could not update password', error?.response?.data?.detail || error?.message || 'Request a fresh reset link and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 20) + 24 }]} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}><Logo size="lg" /><Text style={styles.wordmark}>VYRN</Text></View>
        <View style={styles.iconBox}><Ionicons name="shield-checkmark-outline" size={27} color={COLORS.primaryGreen} /></View>
        <Text style={styles.title}>Choose a new password.</Text>
        <Text style={styles.subtitle}>Set a password you haven’t used for this account before.</Text>

        <Text style={styles.label}>NEW PASSWORD</Text>
        <View style={styles.inputWrap}>
          <Ionicons name="lock-closed-outline" size={17} color={COLORS.textMuted} />
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            placeholder="At least 8 characters"
            placeholderTextColor={COLORS.textDim}
            textContentType="newPassword"
          />
          <PressableScale onPress={() => setShowPassword((value) => !value)} hitSlop={8}>
            <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={18} color={COLORS.textMuted} />
          </PressableScale>
        </View>

        <Text style={[styles.label, { marginTop: 16 }]}>CONFIRM PASSWORD</Text>
        <View style={styles.inputWrap}>
          <Ionicons name="lock-closed-outline" size={17} color={COLORS.textMuted} />
          <TextInput
            style={styles.input}
            value={confirmation}
            onChangeText={setConfirmation}
            secureTextEntry={!showPassword}
            placeholder="Repeat new password"
            placeholderTextColor={COLORS.textDim}
            textContentType="newPassword"
          />
        </View>

        <PressableScale style={styles.primaryButton} disabled={saving} onPress={() => void savePassword()}>
          {saving ? <ActivityIndicator color={COLORS.background} /> : (
            <>
              <Text style={styles.primaryText}>SAVE NEW PASSWORD</Text>
              <Ionicons name="arrow-forward" size={16} color={COLORS.background} />
            </>
          )}
        </PressableScale>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 31 },
  wordmark: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 19, letterSpacing: 2.4 },
  iconBox: { width: 58, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.border, marginBottom: 20 },
  title: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 27, lineHeight: 34, marginBottom: 8 },
  subtitle: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 13, lineHeight: 20, marginBottom: 25 },
  label: { color: COLORS.textSecondary, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 1, marginBottom: 7 },
  inputWrap: { minHeight: 52, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.inputBg, borderWidth: 1, borderColor: COLORS.border, borderRadius: 13 },
  input: { flex: 1, color: COLORS.text, fontFamily: FONTS.regular, fontSize: 13, minHeight: 50 },
  primaryButton: { marginTop: 22, minHeight: 53, paddingHorizontal: 16, borderRadius: 14, backgroundColor: COLORS.primaryGreen, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  primaryText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.7 },
});
