import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';

import { actions } from '../../src/store';
import { authApi, profileApi } from '../../src/utils/api';
import { storage } from '../../src/utils/storage';
import { COLORS } from '../../src/theme/colors';

function readRedirectParams(url: string | null): URLSearchParams {
  if (!url) return new URLSearchParams();
  const [beforeHash, hash = ''] = url.split('#', 2);
  const query = beforeHash.includes('?') ? beforeHash.slice(beforeHash.indexOf('?') + 1) : '';
  return new URLSearchParams([query, hash].filter(Boolean).join('&'));
}

export default function AuthCallbackScreen() {
  const incomingUrl = Linking.useURL();
  const processedUrl = useRef<string | null>(null);
  const [state, setState] = useState<'waiting' | 'processing' | 'success' | 'error'>('waiting');
  const [title, setTitle] = useState('Returning to VYRN');
  const [message, setMessage] = useState('Confirming your secure sign-in…');

  useEffect(() => {
    if (!incomingUrl || processedUrl.current === incomingUrl) return;
    processedUrl.current = incomingUrl;

    const complete = async () => {
      const params = readRedirectParams(incomingUrl);
      const providerError = params.get('error_description') || params.get('error');
      if (providerError) {
        await Promise.all([
          storage.deleteItem('vyrn_oauth_flow_id'),
          storage.deleteItem('vyrn_oauth_nonce'),
        ]);
        setState('error');
        setTitle('Sign-in was not completed');
        setMessage(providerError.replace(/\+/g, ' '));
        return;
      }

      const flowId = params.get('oauth_flow_id');
      if (flowId) {
        setState('processing');
        setTitle('Securing your account');
        setMessage('Verifying the one-time authorization code with VYRN…');
        try {
          const [storedFlowId, clientNonce] = await Promise.all([
            storage.getItem('vyrn_oauth_flow_id'),
            storage.getItem('vyrn_oauth_nonce'),
          ]);
          if (!storedFlowId || storedFlowId !== flowId || !clientNonce) {
            throw new Error('This sign-in attempt could not be matched to the device that started it. Please try again.');
          }

          const response = await authApi.oauthExchange({
            flow_id: flowId,
            client_nonce: clientNonce,
            callback_url: incomingUrl,
          });
          const data = response.data || {};
          if (!data.access_token || !data.user_id) {
            throw new Error('The provider did not return a complete VYRN session.');
          }

          await actions.setAuth(
            {
              id: data.user_id,
              email: data.email || '',
              full_name: data.full_name || 'Athlete',
            },
            data.access_token,
          );
          await Promise.all([
            storage.deleteItem('vyrn_oauth_flow_id'),
            storage.deleteItem('vyrn_oauth_nonce'),
          ]);

          if (data.password_reset) {
            setState('success');
            setTitle('Identity verified');
            setMessage('Choose a new password to secure your VYRN account.');
            router.replace('/change-password');
            return;
          }

          let onboardingComplete = false;
          try {
            const profileResponse = await profileApi.getMe();
            const profilePayload = profileResponse.data || {};
            actions.setProfile(
              profilePayload.profile || {},
              profilePayload.injuries || [],
              profilePayload.personal_records || [],
            );
            onboardingComplete = profilePayload.profile?.onboarding_complete !== false;
          } catch {
            // The authenticated app shell will retry the profile request.
          }

          setState('success');
          setTitle('You’re signed in');
          setMessage('Your account is ready. Opening your personal training workspace…');
          router.replace(onboardingComplete ? '/(tabs)' : '/onboarding');
        } catch (error: any) {
          await Promise.all([
            storage.deleteItem('vyrn_oauth_flow_id'),
            storage.deleteItem('vyrn_oauth_nonce'),
          ]);
          setState('error');
          setTitle('Could not finish sign-in');
          setMessage(error?.response?.data?.detail || error?.message || 'Start a new sign-in attempt and try again.');
        }
        return;
      }

      // Supabase email confirmation returns to this scheme without a VYRN
      // OAuth flow ID. It only verifies the address; the user signs in next.
      const isSignupConfirmation =
        params.get('type') === 'signup' ||
        params.has('access_token') ||
        params.has('code');
      setState(providerError ? 'error' : 'success');
      setTitle(isSignupConfirmation ? 'Email confirmed' : 'Return to VYRN');
      setMessage(isSignupConfirmation
        ? 'Your email address is verified. Sign in with your email and password to continue.'
        : 'Open the confirmation link from your email on this device. If it expired, request a new link.');
    };

    void complete();
  }, [incomingUrl]);

  return (
    <View style={styles.container}>
      <View style={styles.mark}>
        {state === 'processing' || state === 'waiting' ? (
          <ActivityIndicator size="large" color={COLORS.primaryGreen} />
        ) : (
          <Text style={[styles.check, state === 'error' && { color: COLORS.recoveryLow }]}>{state === 'error' ? '!' : '✓'}</Text>
        )}
      </View>
      <Text style={styles.brand}>VYRN</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {state === 'error' || (!incomingUrl && state === 'waiting') ? (
        <TouchableOpacity style={styles.button} onPress={() => router.replace('/login')}>
          <Text style={styles.buttonText}>RETURN TO SIGN IN</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28 },
  mark: { width: 66, height: 66, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.border, marginBottom: 23 },
  check: { color: COLORS.primaryGreen, fontSize: 34, fontWeight: '800' },
  brand: { color: COLORS.primaryGreen, fontSize: 12, fontWeight: '800', letterSpacing: 4, marginBottom: 18 },
  title: { color: COLORS.text, fontSize: 24, lineHeight: 30, fontWeight: '800', textAlign: 'center', marginBottom: 12 },
  message: { color: COLORS.textSecondary, fontSize: 14, lineHeight: 22, textAlign: 'center', marginBottom: 30 },
  button: { width: '100%', borderRadius: 14, backgroundColor: COLORS.primaryGreen, paddingVertical: 16, alignItems: 'center' },
  buttonText: { color: COLORS.background, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
});
