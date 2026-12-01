import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
// React Native's SafeAreaView adds no inset on Android, which would put the banner under the status bar.
import { SafeAreaView } from 'react-native-safe-area-context';
import { getString, getStorageFailureCount, subscribeStorageStatus, retryFailedWrites } from './src/storage/storageClient';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NavigatorScreenParams } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';

import { MealProvider } from './src/context/MealContext';
import { migrateStorageIfNeeded } from './src/storage/migrations';
import { STORAGE_KEYS } from './src/storage/storageKeys';
import MainTabNavigator from './src/navigation/MainTabNavigator';
import OnboardingScreen from './src/screens/OnboardingScreen';
import PermissionsScreen from './src/screens/PermissionsScreen';
import GoalsScreen from './src/screens/GoalsScreen';
import CameraScreen from './src/screens/CameraScreen';
import EstimateScreen from './src/screens/EstimateScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import SearchScreen from './src/screens/SearchScreen';
import DebugScreen from './src/screens/DebugScreen';
import { AnalysisResult } from './src/services/visionService';

export type TabParamList = {
  Dashboard: undefined;
  Add:       undefined;
  AICoach:   undefined;
  Profile:   undefined;
};

export type RootStackParamList = {
  Permissions: undefined;
  Onboarding:  undefined;
  Goals:       undefined;
  Debug:       undefined;
  MainTabs:    NavigatorScreenParams<TabParamList> | undefined;
  Camera:      { initialMode?: 'barcode' | 'dining' | 'gallery' } | undefined;
  Estimate: {
    analysisResult?: AnalysisResult;
    imageBase64?: string;
    source?: string;
    analysisError?: boolean;
    analysisErrorMessage?: string;
    addedItem?: { name: string; cal: number; protein: number; carbs: number; fat: number };
  };
  History: undefined;
  Search: {
    query?: string;
    context?: string;
    openCustom?: boolean;
    period?: 'breakfast' | 'lunch' | 'dinner' | 'snacks';
    editMode?: boolean;
    mealId?: string;
    itemIndex?: number;
    existingItem?: {
      name: string; portion: string;
      cal: number; protein: number; carbs: number; fat: number;
    };
  } | undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  const [storageFailures, setStorageFailures] = useState(getStorageFailureCount);
  useEffect(() => subscribeStorageStatus(setStorageFailures), []);
  const [initialRoute, setInitialRoute] =
    useState<keyof RootStackParamList | null>(null);

  useEffect(() => {
    migrateStorageIfNeeded()
      .then(() => Promise.all([
        getString('@dininglens_permissions_done'),
        getString(STORAGE_KEYS.GOALS),
        getString('@dininglens_goals'),
      ]))
      .then(([permDone, goals, legacyGoals]) => {
        if (!permDone) return setInitialRoute('Permissions');
        setInitialRoute((goals || legacyGoals) ? 'MainTabs' : 'Goals');
      })
      .catch(() => setInitialRoute('Permissions'));
  }, []);

  if (!initialRoute) {
    return <View style={{ flex: 1, backgroundColor: '#0F0F0F' }} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {storageFailures > 0 && (
        <SafeAreaView edges={['top']} style={{ backgroundColor: '#8A2020' }}>
          <Text style={{ color: '#FFFFFF', padding: 12 }}>Some changes could not be saved on this phone. Keep the app open, free storage, then retry.</Text>
          <TouchableOpacity onPress={() => { void retryFailedWrites(); }}>
            <Text style={{ color: '#FFFFFF', padding: 12, fontWeight: '700' }}>Retry saving</Text>
          </TouchableOpacity>
        </SafeAreaView>
      )}
      <MealProvider>
        <NavigationContainer>
          <StatusBar style="light" />
          <Stack.Navigator
            initialRouteName={initialRoute}
            screenOptions={{
              headerStyle: { backgroundColor: '#1A1A1A' },
              headerTintColor: '#FFFFFF',
              headerTitleStyle: { fontWeight: '700', color: '#FFFFFF' },
            }}
          >
            <Stack.Screen name="Permissions" component={PermissionsScreen} options={{ headerShown: false }} />
            <Stack.Screen name="Onboarding"  component={OnboardingScreen}  options={{ headerShown: false }} />
            <Stack.Screen name="Goals"       component={GoalsScreen}       options={{ headerShown: false }} />
            <Stack.Screen name="MainTabs"    component={MainTabNavigator}  options={{ headerShown: false }} />
            <Stack.Screen name="Camera"      component={CameraScreen}      options={{ headerShown: false, presentation: 'fullScreenModal' }} />
            <Stack.Screen name="Estimate"    component={EstimateScreen}    options={{ title: 'Meal Estimate' }} />
            <Stack.Screen name="History"     component={HistoryScreen}     options={{ title: 'Meal History' }} />
            <Stack.Screen name="Search"      component={SearchScreen}      options={{ title: 'Food Search' }} />
            <Stack.Screen name="Debug"       component={DebugScreen}       options={{ headerShown: false }} />
          </Stack.Navigator>
        </NavigationContainer>
      </MealProvider>
    </GestureHandlerRootView>
  );
}
