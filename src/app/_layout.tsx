import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Card, Screen, T } from '@/components/ui';
import { StoreProvider, useStore } from '@/data/store';
import { isConfigured } from '@/lib/supabase';
import { C } from '@/theme';

/** Web: pull the cartoon fonts from Google Fonts. Native uses the system font. */
function useWebFonts() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.title = 'RB360 Secret Santa';
    if (document.getElementById('rb360-fonts')) return;
    const link = document.createElement('link');
    link.id = 'rb360-fonts';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;700&family=Lilita+One&display=swap';
    document.head.appendChild(link);
  }, []);
}

/** Web: pin #root to the viewport so the green frame fills the screen on Android browsers. */
function useWebViewportFix() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (document.getElementById('rb360-viewport')) return;
    const style = document.createElement('style');
    style.id = 'rb360-viewport';
    style.textContent = `
      html, body { background: ${C.forest}; overscroll-behavior: none; }
      #root { position: fixed; inset: 0; height: auto; overflow: hidden; }
    `;
    document.head.appendChild(style);
  }, []);
}

function Shell() {
  const { status } = useStore();
  if (!isConfigured) {
    return (
      <Screen nav={false}>
        <Card tone="gold" style={{ marginTop: 60 }}>
          <T font="display" size={28} center>
            Not connected yet 🔌
          </T>
          <T size={16} center>
            This app needs its Supabase keys. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY, then rebuild.
          </T>
        </Card>
      </Screen>
    );
  }
  if (status === 'loading') return <View style={{ flex: 1, backgroundColor: C.forest }} />;
  return <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: C.forest } }} />;
}

export default function RootLayout() {
  useWebFonts();
  useWebViewportFix();
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
