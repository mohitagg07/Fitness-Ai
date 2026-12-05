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

import { authApi } from '../../utils/api';
import { useStore } from '../../store';
import { COLORS } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import { REGISTER_HERO_IMAGE } from '../../assets/authHeroImages';
import Logo from '../shared/Logo';
import PressableScale from '../ui/PressableScale';
import Button from '../ui/Button';
import Reveal from '../shared/Reveal';
import ProviderAuthButtons from './ProviderAuthButtons';

export default function RegisterScreen() {
  const insets = useSafeAreaInsets();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const { setAuth } = useStore();

  const handleRegister = async () => {
    if (!fullName.trim() || !email.trim() || !password) {
      Alert.alert('A few details are missing', 'Enter your name, email address and password to create your VYRN account.');
      return;
    }
    if (password.length < 8) {
      Alert.alert('Choose a stronger password', 'Use at least 8 characters for your password.');
      return;
    }

    setLoading(true);
    try {
      const response = await authApi.register({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
      });
      if (response.data?.verification_required) {
        Alert.alert(
          'Check your inbox',
          response.data.message || 'We sent a confirmation link. Verify your email, then sign in to continue.',
          [{ text: 'Continue to sign in', onPress: () => router.replace('/login') }],
        );
        return;
      }
      const { access_token, user_id } = response.data || {};
      if (!access_token || !user_id) {
        throw new Error('Your account was created, but sign-in could not be completed. Try signing in with your email.');
      }
      await setAuth(
        { id: user_id, email: email.trim(), full_name: fullName.trim() },
        access_token,
      );
      // New accounts must finish profile setup before the dashboard/Coach starts.
      router.replace('/onboarding');
    } catch (error: any) {
      Alert.alert(
        'Could not create your account',
        error?.response?.data?.detail || error?.message || 'Please check your connection and try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 16) + 22 }]}
        showsVerticalScrollIndicator={false}
      >
        <Reveal distance={12} duration={500}>
          <View style={styles.hero}>
            <Image
              source={{ uri: REGISTER_HERO_IMAGE }}
              style={StyleSheet.absoluteFillObject}
              contentFit="cover"
              transition={450}
              cachePolicy="memory-disk"
              accessibilityLabel="Athletes running together in a night race"
            />
            <LinearGradient
              colors={['rgba(4,11,13,0.06)', 'rgba(4,11,13,0.36)', 'rgba(4,11,13,0.94)']}
              locations={[0, 0.43, 1]}
              style={StyleSheet.absoluteFillObject}
            />
            <LinearGradient
              colors={['rgba(0,207,240,0.14)', 'rgba(0,207,240,0.00)']}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={StyleSheet.absoluteFillObject}
              pointerEvents="none"
            />
            <View style={styles.heroBrand}>
              <Logo size="md" />
              <Text style={styles.wordmark}>VYRN</Text>
            </View>
            <View style={styles.heroCopy}>
              <Text style={styles.eyebrow}>YOUR PERSONAL AI FITNESS SYSTEM</Text>
              <Text style={styles.heroTitle}>Start your personal AI fitness journey.</Text>
              <Text style={styles.heroBody}>Build your athlete profile once. VYRN connects your training, food and recovery from day one.</Text>
            </View>
          </View>
        </Reveal>

        <View style={styles.formSection}>
          <Text style={styles.formTitle}>Create your account</Text>
          <Text style={styles.formSubtitle}>Your plan starts with a few details.</Text>

          <ProviderAuthButtons compact />

          <View style={styles.separator}>
            <View style={styles.line} />
            <Text style={styles.separatorText}>OR USE EMAIL</Text>
            <View style={styles.line} />
          </View>

          <Text style={styles.label}>FULL NAME</Text>
          <View style={styles.inputWrap}>
            <Ionicons name="person-outline" size={17} color={COLORS.textMuted} />
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="Your name"
              placeholderTextColor={COLORS.textDim}
              accessibilityLabel="Full name"
              style={styles.input}
              autoCapitalize="words"
              autoCorrect={false}
              textContentType="name"
              returnKeyType="next"
            />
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

          <Text style={styles.label}>PASSWORD</Text>
          <View style={styles.inputWrap}>
            <Ionicons name="lock-closed-outline" size={17} color={COLORS.textMuted} />
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="At least 8 characters"
              placeholderTextColor={COLORS.textDim}
              accessibilityLabel="Password, at least 8 characters"
              style={styles.input}
              secureTextEntry={!showPassword}
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={() => void handleRegister()}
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
            label="CREATE MY VYRN ACCOUNT"
            onPress={() => void handleRegister()}
            loading={loading}
            size="lg"
            fullWidth
            style={{ marginTop: 4 }}
          />
          <Text style={styles.legalText}>By continuing, you agree to use accurate training and health information. Your data stays linked to your account and powers your private coaching experience.</Text>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Already have an account?</Text>
            <PressableScale onPress={() => router.replace('/login')}>
              <Text style={styles.footerLink}>Sign in</Text>
            </PressableScale>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: 17, gap: 18 },
  hero: { minHeight: 244, borderRadius: 21, overflow: 'hidden', backgroundColor: COLORS.backgroundTop, borderWidth: 1, borderColor: 'rgba(0,207,240,0.20)', justifyContent: 'space-between', padding: 17 },
  heroBrand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wordmark: { color: '#FFFFFF', fontFamily: FONTS.numericBold, fontSize: 17, letterSpacing: 2.2 },
  heroCopy: { gap: 6, paddingBottom: 2 },
  eyebrow: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.4 },
  heroTitle: { color: '#FFFFFF', fontFamily: FONTS.numericBold, fontSize: 27, lineHeight: 33, letterSpacing: -0.6, maxWidth: 330 },
  heroBody: { color: 'rgba(255,255,255,0.84)', fontFamily: FONTS.regular, fontSize: 11, lineHeight: 17, maxWidth: 340 },
  formSection: { paddingHorizontal: 3, gap: 11 },
  formTitle: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 24, letterSpacing: -0.4 },
  formSubtitle: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 12, marginTop: -7 },
  separator: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 1 },
  line: { height: 1, flex: 1, backgroundColor: COLORS.border },
  separatorText: { color: COLORS.textDim, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1 },
  label: { color: COLORS.textSecondary, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.1 },
  inputWrap: { minHeight: 50, paddingHorizontal: 13, gap: 10, flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.inputBg, borderRadius: 13, borderWidth: 1, borderColor: COLORS.border },
  input: { flex: 1, minHeight: 49, color: COLORS.text, fontFamily: FONTS.regular, fontSize: 13, paddingVertical: 10 },
  legalText: { color: COLORS.textDim, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 14, marginTop: 0 },
  footerRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 2 },
  footerText: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11 },
  footerLink: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 11 },
});
