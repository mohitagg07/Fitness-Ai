import React, { useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { authApi } from '../../utils/api';
import { storage } from '../../utils/storage';
import { COLORS, alpha } from '../../theme/colors';
import { FONTS } from '../../theme/typography';
import PressableScale from '../ui/PressableScale';

type Provider = 'google' | 'apple';

export default function ProviderAuthButtons({ compact = false }: { compact?: boolean }) {
  const [loadingProvider, setLoadingProvider] = useState<Provider | null>(null);

  const start = async (provider: Provider) => {
    if (loadingProvider) return;
    if (Platform.OS === 'web') {
      Alert.alert(
        'Use the mobile app',
        'Google and Apple sign-in use the VYRN app callback. Use email and password on this web build.',
      );
      return;
    }
    setLoadingProvider(provider);
    try {
      const response = await authApi.oauthStart(provider);
      const { authorization_url, flow_id, client_nonce } = response.data || {};
      if (
        typeof authorization_url !== 'string'
        || !authorization_url.startsWith('https://')
        || typeof flow_id !== 'string'
        || typeof client_nonce !== 'string'
      ) {
        throw new Error('The sign-in provider did not return a valid secure handoff.');
      }
      // The PKCE flow ID and one-time client nonce stay in secure app storage.
      // Only the authorization URL is opened; neither secret is placed in the URL.
      await storage.setItem('vyrn_oauth_flow_id', flow_id);
      await storage.setItem('vyrn_oauth_nonce', client_nonce);
      await Linking.openURL(authorization_url);
    } catch (error: any) {
      await Promise.all([
        storage.deleteItem('vyrn_oauth_flow_id'),
        storage.deleteItem('vyrn_oauth_nonce'),
      ]).catch(() => undefined);
      Alert.alert(
        'Sign-in unavailable',
        error?.response?.data?.detail || error?.message || 'Could not start secure sign-in. Try email and password instead.',
      );
    } finally {
      setLoadingProvider(null);
    }
  };

  return (
    <View style={[styles.row, compact && styles.rowCompact]}>
      <PressableScale
        style={[styles.providerButton, compact && styles.providerCompact, loadingProvider !== null && styles.disabled]}
        onPress={() => void start('google')}
        disabled={loadingProvider !== null}
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
      >
        {loadingProvider === 'google' ? (
          <Text style={styles.providerLoading}>…</Text>
        ) : (
          <Ionicons name="logo-google" size={18} color="#FFFFFF" />
        )}
        <Text style={styles.providerText}>Google</Text>
      </PressableScale>
      <PressableScale
        style={[styles.providerButton, compact && styles.providerCompact, loadingProvider !== null && styles.disabled]}
        onPress={() => void start('apple')}
        disabled={loadingProvider !== null}
        accessibilityRole="button"
        accessibilityLabel="Continue with Apple"
      >
        {loadingProvider === 'apple' ? (
          <Text style={styles.providerLoading}>…</Text>
        ) : (
          <Ionicons name="logo-apple" size={19} color="#FFFFFF" />
        )}
        <Text style={styles.providerText}>Apple</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, marginBottom: 17 },
  rowCompact: { marginBottom: 11 },
  providerButton: { minHeight: 48, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, borderRadius: 13, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: COLORS.cardElevated },
  providerCompact: { minHeight: 43 },
  providerText: { color: COLORS.text, fontFamily: FONTS.semibold, fontSize: 12 },
  providerLoading: { color: COLORS.primaryGreen, fontFamily: FONTS.bold, fontSize: 18 },
  disabled: { opacity: 0.55 },
});
