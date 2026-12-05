import React, { useState } from 'react';
import { ImageBackground, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import Logo from '../shared/Logo';
import PressableScale from '../ui/PressableScale';
import Button from '../ui/Button';
import Reveal from '../shared/Reveal';

const SLIDES = [
  {
    eyebrow: 'VYRN · PERFORMANCE SYSTEM',
    image: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=1600&q=85',
    title: 'Train smarter.\nRecover better.',
    accent: 'Build consistency.',
    body: 'A personal fitness system that learns from your training, nutrition and recovery — without losing sight of real life.',
    icon: 'barbell-outline' as const,
  },
  {
    eyebrow: 'ONE CONNECTED WORKSPACE',
    image: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1600&q=85',
    title: 'Everything in\none place.',
    accent: 'One clear plan.',
    body: 'Your workout plan, food diary, body progress, recovery check-ins and coach conversations work from the same athlete profile.',
    icon: 'layers-outline' as const,
  },
  {
    eyebrow: 'YOUR PERSONAL AI FITNESS PARTNER',
    image: 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?auto=format&fit=crop&w=1600&q=85',
    title: 'Progress that\nunderstands you.',
    accent: 'Powered by your data.',
    body: 'VYRN Coach uses your approved plan and logged history through one connected AI workflow. You stay in control of every change.',
    icon: 'sparkles-outline' as const,
  },
];

export default function WelcomeScreen() {
  const [slide, setSlide] = useState(0);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const current = SLIDES[slide];
  const last = slide === SLIDES.length - 1;

  return (
    <View style={styles.root}>
      <ImageBackground source={{ uri: current.image }} resizeMode="cover" style={StyleSheet.absoluteFillObject}>
        <LinearGradient
          colors={['rgba(4,11,13,0.08)', 'rgba(4,11,13,0.48)', '#060B0D']}
          locations={[0, 0.42, 0.98]}
          style={StyleSheet.absoluteFillObject}
        />
        <LinearGradient
          colors={['rgba(0,207,240,0.18)', 'rgba(0,207,240,0.00)', 'rgba(168,255,0,0.13)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
      </ImageBackground>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { minHeight: Math.max(height, 720), paddingTop: insets.top + 18, paddingBottom: Math.max(insets.bottom, 18) + 20 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandRow}>
          <Logo size="md" />
          <Text style={styles.wordmark}>VYRN</Text>
          <View style={styles.brandSpacer} />
          <PressableScale onPress={() => router.replace('/login')} style={styles.skipButton}>
            <Text style={styles.skipText}>SIGN IN</Text>
          </PressableScale>
        </View>

        <Reveal key={slide} distance={12} duration={420} style={styles.heroCopy}>
          <View style={styles.eyebrowRow}>
            <View style={styles.eyebrowLine} />
            <Text style={styles.eyebrow}>{current.eyebrow}</Text>
          </View>
          <Text style={styles.title}>{current.title}</Text>
          <Text style={styles.accent}>{current.accent}</Text>
          <Text style={styles.body}>{current.body}</Text>
        </Reveal>

        <Reveal delay={80} distance={9} duration={440} style={styles.valueRow}>
          <View style={styles.valueCard}>
            <View style={styles.valueIcon}><Ionicons name="barbell-outline" size={17} color={COLORS.primaryGreen} /></View>
            <Text style={styles.valueTitle}>Training</Text>
            <Text style={styles.valueDetail}>Plans & sessions</Text>
          </View>
          <View style={styles.valueCard}>
            <View style={styles.valueIcon}><Ionicons name="nutrition-outline" size={17} color={COLORS.primaryBlue} /></View>
            <Text style={styles.valueTitle}>Nutrition</Text>
            <Text style={styles.valueDetail}>Food & hydration</Text>
          </View>
          <View style={styles.valueCard}>
            <View style={styles.valueIcon}><Ionicons name="moon-outline" size={17} color={COLORS.sleep} /></View>
            <Text style={styles.valueTitle}>Recovery</Text>
            <Text style={styles.valueDetail}>Readiness & rest</Text>
          </View>
        </Reveal>

        <View style={styles.bottom}>
          <View style={styles.pager}>
            {SLIDES.map((item, index) => (
              <PressableScale
                key={item.eyebrow}
                onPress={() => setSlide(index)}
                style={[styles.pagerDot, index === slide && styles.pagerDotActive]}
                accessibilityRole="button"
                accessibilityLabel={'Go to introduction page ' + (index + 1)}
              />
            ))}
          </View>
          <Button
            label={last ? 'START MY JOURNEY' : 'CONTINUE'}
            icon="arrow-forward"
            iconPosition="right"
            onPress={() => last ? router.push('/register') : setSlide((value) => Math.min(SLIDES.length - 1, value + 1))}
            size="lg"
            fullWidth
          />
          <Text style={styles.footerText}>Already training with VYRN? <Text style={styles.footerLink} onPress={() => router.replace('/login')}>Sign in</Text></Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: 22, justifyContent: 'space-between' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wordmark: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 18, letterSpacing: 2.4 },
  brandSpacer: { flex: 1 },
  skipButton: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 999, backgroundColor: 'rgba(6,11,13,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  skipText: { color: COLORS.textSecondary, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1 },
  heroCopy: { paddingTop: 30, gap: 8 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  eyebrowLine: { width: 24, height: 2, backgroundColor: COLORS.primaryGreen },
  eyebrow: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 10, letterSpacing: 1.3 },
  title: { color: '#FFFFFF', fontFamily: FONTS.numericBold, fontSize: 38, lineHeight: 44, letterSpacing: -1.2 },
  accent: { color: COLORS.primaryGreen, fontFamily: FONTS.numericSemibold, fontSize: 22, lineHeight: 28 },
  body: { color: 'rgba(244,246,242,0.82)', fontFamily: FONTS.regular, fontSize: 13, lineHeight: 21, maxWidth: 360, marginTop: 4 },
  valueRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  valueCard: { flex: 1, minHeight: 91, padding: 10, borderRadius: 15, backgroundColor: 'rgba(9,22,24,0.74)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', gap: 4 },
  valueIcon: { width: 29, height: 29, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  valueTitle: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 11 },
  valueDetail: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 10, lineHeight: 12 },
  bottom: { gap: 13, paddingTop: 25 },
  pager: { flexDirection: 'row', justifyContent: 'center', gap: 7 },
  pagerDot: { width: 7, height: 7, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.3)' },
  pagerDotActive: { width: 24, backgroundColor: COLORS.primaryGreen },
  footerText: { textAlign: 'center', color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 11 },
  footerLink: { color: COLORS.primaryGreen, fontFamily: FONTS.bold },
});
