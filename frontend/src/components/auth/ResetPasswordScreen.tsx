import React, { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { authApi } from '../../utils/api';
import { storage } from '../../utils/storage';
import { COLORS } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import Logo from '../shared/Logo';
import PressableScale from '../ui/PressableScale';

export default function ResetPasswordScreen() {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const requestReset = async () => {
    if (!email.trim()) {
      Alert.alert('Email required', 'Enter the email address linked to your VYRN account.');
      return;
    }
    setLoading(true);
    try {
      const response = await authApi.requestPasswordReset(email.trim().toLowerCase());
      const { flow_id, client_nonce } = response.data || {};
      if (typeof flow_id === 'string' && typeof client_nonce === 'string') {
        await storage.setItem('vyrn_oauth_flow_id', flow_id);
        await storage.setItem('vyrn_oauth_nonce', client_nonce);
      }
      setSent(true);
    } catch (error: any) {
      Alert.alert('Could not send reset link', error?.response?.data?.detail || error?.message || 'Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 28, paddingBottom: Math.max(insets.bottom, 20) + 24 }]} keyboardShouldPersistTaps="handled">
        <PressableScale style={styles.back} onPress={() => router.replace('/login')}>
          <Ionicons name="chevron-back" size={18} color={COLORS.primaryGreen} />
          <Text style={styles.backText}>BACK TO SIGN IN</Text>
        </PressableScale>
        <View style={styles.brand}>
          <Logo size="lg" />
          <Text style={styles.wordmark}>VYRN</Text>
        </View>
        <View style={styles.iconBox}>
          <Ionicons name={sent ? 'mail-open-outline' : 'lock-open-outline'} size={26} color={COLORS.primaryGreen} />
        </View>
        <Text style={styles.title}>{sent ? 'Check your inbox.' : 'Reset your password.'}</Text>
        <Text style={styles.subtitle}>
          {sent
            ? 'If an account exists for this address, Supabase has sent a secure link. Open it on this device within 15 minutes to choose a new password.'
            : 'We’ll email a secure, one-time link to the address on your account.'}
        </Text>
        {!sent ? (
          <>
            <Text style={styles.label}>EMAIL ADDRESS</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="mail-outline" size={17} color={COLORS.textMuted} />
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={COLORS.textDim}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
              />
            </View>
            <PressableScale style={styles.primaryButton} onPress={() => void requestReset()} disabled={loading}>
              {loading ? <ActivityIndicator color={COLORS.background} /> : (
                <>
                  <Text style={styles.primaryText}>SEND RESET LINK</Text>
                  <Ionicons name="arrow-forward" size={16} color={COLORS.background} />
                </>
              )}
            </PressableScale>
          </>
        ) : (
          <PressableScale style={styles.primaryButton} onPress={() => router.replace('/login')}>
            <Text style={styles.primaryText}>RETURN TO SIGN IN</Text>
            <Ionicons name="arrow-forward" size={16} color={COLORS.background} />
          </PressableScale>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { flexGrow: 1, paddingHorizontal: 24, justifyContent: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', marginBottom: 42 },
  backText: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 30 },
  wordmark: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 19, letterSpacing: 2.4 },
  iconBox: { width: 58, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.border, marginBottom: 20 },
  title: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 27, lineHeight: 34, marginBottom: 8 },
  subtitle: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 13, lineHeight: 20, marginBottom: 27 },
  label: { color: COLORS.textSecondary, fontFamily: FONTS.bold, fontSize: 9, letterSpacing: 1, marginBottom: 7 },
  inputWrap: { minHeight: 52, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.inputBg, borderWidth: 1, borderColor: COLORS.border, borderRadius: 13 },
  input: { flex: 1, color: COLORS.text, fontFamily: FONTS.regular, fontSize: 13, minHeight: 50 },
  primaryButton: { marginTop: 19, minHeight: 53, paddingHorizontal: 16, borderRadius: 14, backgroundColor: COLORS.primaryGreen, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  primaryText: { color: COLORS.background, fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.7 },
});
