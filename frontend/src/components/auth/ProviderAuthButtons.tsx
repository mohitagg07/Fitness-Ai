import React, { useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, View } from 'react-native';

import { authApi } from '../../utils/api';
import { storage } from '../../utils/storage';
import Button from '../ui/Button';

export default function ProviderAuthButtons({ compact = false }: { compact?: boolean }) {
  const [loading, setLoading] = useState(false);

  const startGoogleSignIn = async () => {
    if (loading) return;
    if (Platform.OS === 'web') {
      Alert.alert(
        'Use the mobile app',
        'Google sign-in uses the VYRN app callback. Use email and password on this web build.',
      );
      return;
    }

    setLoading(true);
    try {
      const response = await authApi.oauthStart('google');
      const { authorization_url, flow_id, client_nonce } = response.data || {};
      if (
        typeof authorization_url !== 'string'
        || !authorization_url.startsWith('https://')
        || typeof flow_id !== 'string'
        || typeof client_nonce !== 'string'
      ) {
        throw new Error('Google did not return a valid secure sign-in handoff.');
      }

      // Keep the one-time flow handle and nonce in secure device storage.
      // Neither secret is placed in the provider URL or a deep link.
      await storage.setItem('vyrn_oauth_flow_id', flow_id);
      await storage.setItem('vyrn_oauth_nonce', client_nonce);
      await Linking.openURL(authorization_url);
    } catch (error: any) {
      await Promise.all([
        storage.deleteItem('vyrn_oauth_flow_id'),
        storage.deleteItem('vyrn_oauth_nonce'),
      ]).catch(() => undefined);
      Alert.alert(
        'Google sign-in unavailable',
        error?.response?.data?.detail
          || error?.message
          || 'Could not start secure Google sign-in. Please try again or use email and password.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, compact && styles.compact]}>
      <Button
        label="CONTINUE WITH GOOGLE"
        icon="logo-google"
        loading={loading}
        onPress={() => void startGoogleSignIn()}
        size={compact ? 'md' : 'lg'}
        fullWidth
        accessibilityHint="Opens Google's secure sign-in page and returns to VYRN."
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', marginBottom: 17 },
  compact: { marginBottom: 11 },
});
