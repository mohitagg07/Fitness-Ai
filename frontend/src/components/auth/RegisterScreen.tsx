import { COLORS } from '../../theme/colors';
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Alert, KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { authApi } from '../../utils/api';
import { useStore } from '../../store';
import Logo from '../shared/Logo';

export default function RegisterScreen() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { setAuth } = useStore();

  const handleRegister = async () => {
    if (!fullName.trim() || !email.trim() || !password.trim()) {
      Alert.alert('Missing fields', 'Please fill in all fields.');
      return;
    }
    if (password.length < 8) {
      Alert.alert('Weak password', 'Password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.register({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
      });
      if (res.data?.verification_required) {
        Alert.alert(
          'Verify your email',
          res.data.message || 'Check your inbox and confirm your email before signing in.'
        );
        router.replace('/login');
        return;
      }
      const { access_token, user_id } = res.data;
      if (!access_token || !user_id) {
        throw new Error('Registration did not return a sign-in session. Please try logging in.');
      }
      await setAuth({ id: user_id, email: email.trim(), full_name: fullName.trim() }, access_token);
      // A brand-new registration always creates a fresh profile row with
      // onboarding_complete: False (see backend api/routes/auth.py) — so a
      // new account should never land straight on the dashboard. This
      // used to router.replace('/(tabs)') unconditionally, meaning every
      // new user skipped onboarding entirely and got dropped into an
      // unconfigured app (no goal, no equipment, no experience level set).
      router.replace('/onboarding');
    } catch (err: any) {
      const msg = err?.code === 'ECONNABORTED'
        ? 'The signup request timed out. Your account may still have been created; check your inbox before trying again.'
        : err?.response?.data?.detail || err?.message || 'Registration failed.';
      Alert.alert('Registration error', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => router.back()} style={styles.back}>
          <Ionicons name="chevron-back" size={18} color={COLORS.primaryGreen} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>

        <View style={styles.brandHeader}>
          <Logo size="md" />
          <Text style={styles.brandCaption}>ADAPTIVE PERFORMANCE SYSTEM</Text>
        </View>

        <Text style={styles.title}>Create your account.</Text>
        <Text style={styles.subtitle}>Set up your VYRN profile and build a routine around your real life.</Text>

        <View style={styles.form}>
          <Text style={styles.label}>FULL NAME</Text>
          <TextInput
            style={styles.input}
            value={fullName}
            onChangeText={setFullName}
            placeholder="John Smith"
            placeholderTextColor={COLORS.textMuted}
            autoCorrect={false}
          />

          <Text style={styles.label}>EMAIL</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@email.com"
            placeholderTextColor={COLORS.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.label}>PASSWORD</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Min. 8 characters"
            placeholderTextColor={COLORS.textMuted}
            secureTextEntry
          />

          <TouchableOpacity
            style={[styles.btn, loading && styles.btnDisabled]}
            onPress={handleRegister}
            disabled={loading}
          >
            {loading
              ? <ActivityIndicator color="#000" />
              : <Text style={styles.btnText}>CREATE ACCOUNT</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  inner: { flexGrow: 1, padding: 24, paddingTop: 42, paddingBottom: 34, justifyContent: 'center' },
  brandHeader: { alignItems: 'flex-start', gap: 3, marginBottom: 24 },
  brandCaption: { color: COLORS.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 1.55, marginLeft: 2 },
  back: { marginBottom: 32, flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { color: COLORS.primaryGreen, fontSize: 14, fontWeight: '600' },
  title: { color: COLORS.text, fontSize: 30, fontWeight: '700', marginBottom: 8, letterSpacing: -0.5 },
  subtitle: { color: COLORS.textSecondary, fontSize: 14, marginBottom: 30, lineHeight: 20 },
  form: { gap: 12 },
  label: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1.1, marginBottom: 4 },
  input: {
    backgroundColor: COLORS.inputBg,
    borderRadius: 15,
    minHeight: 52,
    paddingHorizontal: 15,
    paddingVertical: 13,
    color: COLORS.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: 8,
  },
  btn: {
    backgroundColor: COLORS.primaryGreen,
    borderRadius: 16,
    minHeight: 54,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: COLORS.background, fontSize: 15, fontWeight: '700', letterSpacing: 0.2 },
});