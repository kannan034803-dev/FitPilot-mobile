import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import React from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppStateProvider, useAppState } from './src/AppState';
import CoachScreen from './src/screens/CoachScreen';
import FoodScreen from './src/screens/FoodScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import ProgressScreen from './src/screens/ProgressScreen';
import TodayScreen from './src/screens/TodayScreen';
import { colors, Working } from './src/ui';

const Tab = createBottomTabNavigator();

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.bg, card: colors.card, primary: colors.primary, text: colors.text },
};

// Small text glyphs keep the app free of icon-font setup.
const ICONS: Record<string, string> = { Today: '◎', Food: '◐', Progress: '▤', Coach: '✦', Profile: '◉' };

function TabIcon({ name, color }: { name: string; color: string }) {
  return <Text style={[styles.tabIcon, { color }]}>{ICONS[name]}</Text>;
}

function Tabs() {
  const { ready } = useAppState();
  if (!ready) {
    return (
      <View style={styles.loading}>
        <Working message="Loading your data…" />
      </View>
    );
  }
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerTitleStyle: styles.headerTitle,
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.faint,
        tabBarLabelStyle: styles.tabLabel,
        tabBarIcon: ({ color }) => TabIcon({ name: route.name, color }),
      })}>
      <Tab.Screen name="Today" component={TodayScreen} options={{ title: 'FitPilot', tabBarLabel: 'Today' }} />
      <Tab.Screen name="Food" component={FoodScreen} />
      <Tab.Screen name="Progress" component={ProgressScreen} />
      <Tab.Screen name="Coach" component={CoachScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <AppStateProvider>
        <NavigationContainer theme={theme}>
          <Tabs />
        </NavigationContainer>
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  headerTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  tabLabel: { fontSize: 12, fontWeight: '600' },
  tabIcon: { fontSize: 18 },
});
