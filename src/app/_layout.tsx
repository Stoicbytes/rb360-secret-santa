import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider, useStore } from '@/data/store';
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

function Shell() {
  const { hydrated } = useStore();
  if (!hydrated) return <View style={{ flex: 1, backgroundColor: C.forest }} />;
  return <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: C.forest } }} />;
}

export default function RootLayout() {
  useWebFonts();
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
