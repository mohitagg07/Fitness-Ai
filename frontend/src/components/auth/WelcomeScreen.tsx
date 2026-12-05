import React from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import { HOME_HERO_IMAGE } from '../../assets/homeHeroImage';
import Logo from '../shared/Logo';
import Button from '../ui/Button';
import PressableScale from '../ui/PressableScale';

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const heroHeight = Math.max(260, Math.min(420, Math.round(height * 0.44)));

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={[styles.hero, { height: heroHeight }]}>
          <Image
            source={HOME_HERO_IMAGE}
            style={StyleSheet.absoluteFillObject}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={180}
            accessibilityLabel="Athlete taking a quiet moment between strength sets"
          />
          <LinearGradient
            colors={['rgba(6,11,13,0.28)', 'rgba(6,11,13,0.02)', 'rgba(6,11,13,0.72)']}
            locations={[0, 0.48, 1]}
            style={StyleSheet.absoluteFillObject}
            pointerEvents="none"
          />
          <View style={[styles.brandRow, { paddingTop: insets.top + 14, paddingHorizontal: width < 360 ? 18 : 24 }]}>
            <Logo size="sm" />
            <Text style={styles.wordmark}>VYRN</Text>
            <View style={styles.brandRule} />
            <Text style={styles.brandDescriptor}>TRAINING, MADE PERSONAL</Text>
          </View>
          <View style={styles.imageCaption}>
            <View style={styles.captionRule} />
            <Text style={styles.imageCaptionText}>BUILT AROUND YOUR REAL WEEK</Text>
          </View>
        </View>

        <View style={[styles.copy, { paddingHorizontal: width < 360 ? 20 : 26, paddingBottom: Math.max(insets.bottom, 18) + 20 }]}>
          <Text style={styles.eyebrow}>TRAIN · RECOVER · REPEAT</Text>
          <Text style={styles.title}>A stronger week starts with one clear next step.</Text>
          <Text style={styles.body}>
            VYRN brings your training, recovery and food into one plan that can adapt when life changes.
          </Text>

          <View style={styles.promiseRow}>
            <Ionicons name="checkmark-circle" size={18} color={COLORS.primaryGreen} />
            <Text style={styles.promiseText}>
              Start with your goal and training schedule. Add the rest when it is useful.
            </Text>
          </View>

          <View style={styles.actions}>
            <Button
              label="Build my plan"
              icon="arrow-forward"
              iconPosition="right"
              onPress={() => router.push('/register')}
              size="lg"
              fullWidth
            />
            <PressableScale
              onPress={() => router.replace('/login')}
              style={styles.signInButton}
              accessibilityRole="button"
              accessibilityLabel="Sign in to VYRN"
            >
              <Text style={styles.signInText}>Already have an account?</Text>
              <Text style={styles.signInLink}>Sign in</Text>
            </PressableScale>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { flexGrow: 1, backgroundColor: COLORS.background },
  hero: { position: 'relative', width: '100%', overflow: 'hidden', backgroundColor: COLORS.backgroundTop },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wordmark: { color: COLORS.text, fontFamily: FONTS.numericBold, fontSize: 17, letterSpacing: 2 },
  brandRule: { width: 1, height: 17, backgroundColor: 'rgba(244,246,242,0.38)', marginHorizontal: 5 },
  brandDescriptor: { color: 'rgba(244,246,242,0.82)', fontFamily: FONTS.semibold, fontSize: 10, letterSpacing: 1.05 },
  imageCaption: { position: 'absolute', left: 24, bottom: 22, flexDirection: 'row', alignItems: 'center', gap: 9 },
  captionRule: { width: 24, height: 2, backgroundColor: COLORS.primaryGreen },
  imageCaptionText: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 10, letterSpacing: 1.15 },
  copy: { flexGrow: 1, paddingTop: 25, justifyContent: 'center' },
  eyebrow: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold, fontSize: 11, letterSpacing: 1.25, marginBottom: 10 },
  title: { color: COLORS.text, fontFamily: FONTS.bold, fontSize: 31, lineHeight: 37, letterSpacing: -0.8, maxWidth: 520 },
  body: { color: COLORS.textSecondary, fontFamily: FONTS.regular, fontSize: 15, lineHeight: 22, marginTop: 12, maxWidth: 520 },
  promiseRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 17, maxWidth: 520 },
  promiseText: { flex: 1, color: COLORS.textSecondary, fontFamily: FONTS.medium, fontSize: 13, lineHeight: 19 },
  actions: { marginTop: 23, gap: 13 },
  signInButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  signInText: { color: COLORS.textMuted, fontFamily: FONTS.regular, fontSize: 13 },
  signInLink: { color: COLORS.primaryGreen, fontFamily: FONTS.semibold, fontSize: 13 },
});
