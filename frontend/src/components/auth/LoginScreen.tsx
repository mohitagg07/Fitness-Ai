import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { authApi, profileApi, describeApiError } from '../../utils/api';
import { actions } from '../../store';
import { storage } from '../../utils/storage';
import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import { LOGIN_HERO_IMAGE } from '../../assets/authHeroImages';
import Logo from '../shared/Logo';
import PressableScale from '../ui/PressableScale';
import Button from '../ui/Button';
import Reveal from '../shared/Reveal';
import ProviderAuthButtons from './ProviderAuthButtons';

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Missing details', 'Enter your email address and password to continue.');
      return;
    }
    setLoading(true);
    try {
      const response = await authApi.login({ email: email.trim(), password });
      const { access_token, user_id } = response.data || {};
      if (!access_token || !user_id) throw new Error('The sign-in response was incomplete.');
      await actions.setAuth({ id: user_id, email: email.trim() }, access_token);

      let onboarded = true;
      try {
        const profileResponse = await profileApi.getMe();
        const data = profileResponse.data;
        actions.setProfile(data.profile || {}, data.injuries || [], data.personal_records || []);
        onboarded = data.profile?.onboarding_complete !== false;
      } catch (profileError: any) {
        if ([401, 403].includes(profileError?.response?.status)) throw profileError;
        if (__DEV__) console.warn('[VYRN] Profile could not be refreshed after sign-in', profileError);
      }
      router.replace(onboarded ? '/(tabs)' : '/onboarding');
    } catch (error: any) {
      Alert.alert('Could not sign in', describeApiError(error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 10, paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        <Reveal distance={12} duration={480}>
          <View style={styles.hero}>
            <Image
              source={{ uri: LOGIN_HERO_IMAGE }}
              style={StyleSheet.absoluteFillObject}
              contentFit="cover"
              transition={420}
              cachePolicy="memory-disk"
              accessibilityLabel="Athlete lifting a barbell in a gym"
            />
            <LinearGradient
              colors={['rgba(4,11,13,0.04)', 'rgba(4,11,13,0.30)', 'rgba(4,11,13,0.93)']}
              locations={[0, 0.44, 1]}
              style={StyleSheet.absoluteFillObject}
            />
            <LinearGradient
              colors={['rgba(0,207,240,0.13)', 'rgba(0,207,240,0.00)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFillObject}
              pointerEvents="none"
            />
            <View style={styles.brandRow}>
              <Logo size="md" />
              <Text style={styles.wordmark}>VYRN</Text>
            </View>
            <View style={styles.heroCopy}>
              <Text style={styles.heroEyebrow}>YOUR PERFORMANCE, CONNECTED</Text>
              <Text style={styles.heroTitle}>A coach that gets to know you.</Text>
              <Text style={styles.heroBody}>Training, nutrition and recovery — built around your real history.</Text>
            </View>
          </View>
        </Reveal>

        <View style={styles.formSection}>
          <Text style={styles.formTitle}>Welcome back.</Text>
          <Text style={styles.formSubtitle}>Sign in to pick up where your training left off.</Text>

          <ProviderAuthButtons />

          <View style={styles.separator}>
            <View style={styles.separatorLine} />
            <Text style={styles.separatorText}>OR SIGN IN WITH EMAIL</Text>
            <View style={styles.separatorLine} />
          </View>

          <Text style={styles.label}>EMAIL ADDRESS</Text>
          <View style={styles.inputWrap}>
            <Ionicons name="mail-outline" size={17} color={COLORS.textMuted} />
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={COLORS.textDim}
              accessibilityLabel="Email address"
              style={styles.input}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="emailAddress"
              returnKeyType="next"
            />
          </View>

          <View style={styles.passwordLabelRow}>
            <Text style={styles.label}>PASSWORD</Text>
            <PressableScale onPress={() => router.push('/reset-password')} hitSlop={8}>
              <Text style={styles.forgotText}>Forgot password?</Text>
            </PressableScale>
          </View>
          <View style={styles.inputWrap}>
            <Ionicons name="lock-closed-outline" size={17} color={COLORS.textMuted} />
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Your password"
              placeholderTextColor={COLORS.textDim}
              accessibilityLabel="Password"
              style={styles.input}
              secureTextEntry={!showPassword}
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={() => void handleLogin()}
            />
            <PressableScale
              onPress={() => setShowPassword((value) => !value)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              accessibilityState={{ selected: showPassword }}
            >
              <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={18} color={COLORS.textMuted} />
            </PressableScale>
          </View>

          <Button
            label="SIGN IN TO VYRN"
            onPress={() => void handleLogin()}
            loading={loading}
            size="lg"
            fullWidth
            style={{ marginTop: 4 }}
          />

          <View style={styles.signupRow}>
            <Text style={styles.signupText}>New to VYRN?</Text>
            <PressableScale onPress={() => router.push('/register')}>
              <Text style={styles.signupLink}>Create your account</Text>
            </PressableScale>
          </View>
          <Text style={styles.securityNote}>
            <Ionicons name="shield-checkmark-outline" size={12} color={COLORS.textDim} /> Your account is secured through Supabase Auth.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: 17, gap: 18 },
  hero: { minHeight: 245, borderRadius: 21, overflow: 'hidden', backgroundColor: COLORS.backgroundTop, borderWidth: 1, borderColor: alpha(COLORS.actionGradientEnd, 0.20), justifyContent: 'space-between', padding: 17 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wordmark: { color: '#FFFFFF', fontFamily: FONTS.numericBold, fontSize: 17, letterSpacing: 2.2 },
  heroCopy: { gap: 6, paddingBottom: 2 },
  heroEyebrow: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.5 },
  heroTitle: { color: '#FFFFFF', fontFamily: FONTS.numericBold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6, maxWidth: 310 },
  heroBody: { color: 'rgba(255,255,255,0.82)', fontFamily: FONTS.regular, fontSize: 11, lineHeight: 17, maxWidth: 310 },
  formSection: { paddingHorizontal: 3, gap: 11 },
  formTitle: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 25, letterSpacing: -0.5 },
  formSubtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17, marginTop: -7, marginBottom: 3 },
  separator: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 2 },
  separatorLine: { flex: 1, height: 1, backgroundColor: COLORS.border },
  separatorText: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.1 },
  label: { color: COLORS.textSecondary, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.1 },
  inputWrap: { minHeight: 51, paddingHorizontal: 13, gap: 10, flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.inputBg, borderRadius: 13, borderWidth: 1, borderColor: COLORS.border },
  input: { color: COLORS.text, flex: 1, minHeight: 50, fontFamily: FONTS.regular, fontSize: 13, paddingVertical: 10 },
  passwordLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  forgotText: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold, fontSize: 10 },
  signupRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 2 },
  signupText: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11 },
  signupLink: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 11 },
  securityNote: { textAlign: 'center', color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10, marginTop: 2 },
});
