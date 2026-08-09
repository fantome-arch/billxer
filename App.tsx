import React, { useEffect, useState, useCallback } from 'react';
import { View, ActivityIndicator, useColorScheme, Platform, Text } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainer, DefaultTheme, DarkTheme, useNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Home, Users, Activity, ShieldCheck } from 'lucide-react-native';
import { Session } from '@supabase/supabase-js';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { supabase } from './supabase';
import { apiRegisterPushToken } from './services/api';
import { ThemeContext, ThemeMode } from './ThemeContext';

import AuthScreen from './screens/AuthScreen';
import DashboardScreen from './screens/DashboardScreen';
import FriendsScreen from './screens/FriendsScreen';
import ActivityScreen from './screens/ActivityScreen';
import SettlementsScreen from './screens/SettlementsScreen';
import GroupDetailsScreen from './screens/GroupDetailsScreen';
import GroupMembersScreen from './screens/GroupMembersScreen';
import GroupBalancesScreen from './screens/GroupBalancesScreen';
import GroupAnalyticsScreen from './screens/GroupAnalyticsScreen';
import AddExpenseScreen from './screens/AddExpenseScreen';
import ProfileScreen from './screens/ProfileScreen';
import NotificationSettingsScreen from './screens/NotificationSettingsScreen';
import EmailSettingsScreen from './screens/EmailSettingsScreen';
import AnimatedSplash from './components/AnimatedSplash';

// Prevent native splash screen from auto-hiding
SplashScreen.preventAutoHideAsync();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const CURRENCY_MAP: Record<string, string> = {
  USD: '$', EUR: '€', GBP: '£', JPY: '¥', CAD: 'C$', AUD: 'A$', INR: '₹',BDT:'৳', CNY: '¥', KRW: '₩', RUB: '₽', BRL: 'R$', ZAR: 'R', MXN: '$', SGD: 'S$', HKD: 'HK$', NZD: 'NZ$', SEK: 'kr', NOK: 'kr', DKK: 'kr', CHF: 'CHF', PLN: 'zł', TRY: '₺', THB: '฿', IDR: 'Rp', MYR: 'RM', PHP: '₱', VND: '₫'
};

function TabNavigator() {
  const { isDark } = React.useContext(ThemeContext);
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
          borderTopColor: isDark ? '#334155' : '#E2E8F0',
          paddingTop: 10,
          paddingBottom: Platform.OS === 'ios' ? 25 : 10, 
          minHeight: Platform.OS === 'ios' ? 85 : 70,
        },
        tabBarActiveTintColor: '#10B981',
        tabBarInactiveTintColor: isDark ? '#64748B' : '#94A3B8',
        tabBarIcon: ({ color, size }) => {
          if (route.name === 'Dashboard') return <Home color={color} size={size} />;
          if (route.name === 'Friends') return <Users color={color} size={size} />;
          if (route.name === 'Settlements') return <ShieldCheck color={color} size={size} />;
          if (route.name === 'Activity') return <Activity color={color} size={size} />;
        },
      })}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} />
      <Tab.Screen name="Friends" component={FriendsScreen} />
      <Tab.Screen name="Settlements" component={SettlementsScreen} />
      <Tab.Screen name="Activity" component={ActivityScreen} />
    </Tab.Navigator>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  
  // App initialization states
  const [appLoaded, setAppLoaded] = useState(false);
  const [splashAnimationFinished, setSplashAnimationFinished] = useState(false); 
  
  const systemTheme = useColorScheme();
  const [currency, setCurrency] = useState('USD');
  const [rates, setRates] = useState<Record<string, number>>({ USD: 1 });
  
  const currencySymbol = CURRENCY_MAP[currency] || `${currency} `;
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const isDark = themeMode === 'system' ? systemTheme === 'dark' : themeMode === 'dark';

  const navRef = useNavigationContainerRef(); 

  async function registerForPushNotificationsAsync() {
    let token;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#10B981',
      });
    }

    if (Device.isDevice) {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        console.log('Failed to get push token for push notification!');
        return;
      }
      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      try {
        token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      } catch (e) {
        console.error("Error generating push token:", e);
      }
    }
    return token;
  }

  useEffect(() => {
    async function initializeApp() {
      const { data: { session } } = await supabase.auth.getSession();
      setSession(session);
      
      if (session?.user?.user_metadata?.currency) {
        setCurrency(session.user.user_metadata.currency);
      }

      if (session?.user) {
        const token = await registerForPushNotificationsAsync();
        if (token) {
          await apiRegisterPushToken(token).catch(console.error);
        }
      }

      setAppLoaded(true); 
    }
    
    initializeApp();

    fetch('https://open.er-api.com/v6/latest/USD')
      .then(r => r.json())
      .then(d => { if (d.rates) setRates(d.rates); })
      .catch(() => console.warn("Failed to load ER-API rates on frontend."));

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      setSession(session);
      if (session?.user?.user_metadata?.currency) {
        setCurrency(session.user.user_metadata.currency);
      }

      if (_event === 'SIGNED_IN' && session?.user) {
        const token = await registerForPushNotificationsAsync();
        if (token) {
          await apiRegisterPushToken(token).catch(console.error);
        }
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const responseListener = Notifications.addNotificationResponseReceivedListener(response => {
      const data = response.notification.request.content.data;
      if (data && data.group_id) {
        setTimeout(() => {
          if (navRef.isReady()) {
            navRef.navigate('GroupDetails', {
              groupId: data.group_id,
              groupName: 'Group',
              openExpenseId: (data.type === 'expense_added' || data.type === 'expense_edited') ? data.expense_id : undefined,
              openSettlement: data.type === 'settlement_request'
            });
          }
        }, 300);
      }
    });

    return () => responseListener.remove();
  }, []);

  const convertAmount = useCallback((amount: number, fromCurrency?: string) => {
    if (!fromCurrency || !rates[fromCurrency.toUpperCase()] || !rates[currency]) return amount;
    const inUsd = amount / rates[fromCurrency.toUpperCase()];
    return inUsd * rates[currency];
  }, [rates, currency]);

  const formatAmount = useCallback((amount: number) => {
    const abs = Math.abs(amount);
    if (abs >= 1000000) return (abs / 1000000).toFixed(2) + 'm';
    if (abs >= 1000) return (abs / 1000).toFixed(2) + 'k';
    return abs.toFixed(2);
  }, []);

  return (
    <ThemeContext.Provider value={{ themeMode, setThemeMode, isDark, currency, setCurrency, currencySymbol, convertAmount, formatAmount }}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <BottomSheetModalProvider>
            <StatusBar style={isDark ? 'light' : 'dark'} backgroundColor={isDark ? '#0F172A' : '#F8FAFC'} />
            
            {/* Overlay handles hiding the native OS splash on mount */}
            {!splashAnimationFinished && (
              <AnimatedSplash 
                isAppReady={appLoaded} 
                onAnimationComplete={() => setSplashAnimationFinished(true)} 
              />
            )}

            {/* Main App Background Rendering */}
            {appLoaded && (
              <View key={session ? 'authed' : 'unauthed'} style={{ flex: 1, backgroundColor: isDark ? '#0F172A' : '#F8FAFC' }}>
                {session && session.user ? (
                 <NavigationContainer ref={navRef} theme={isDark ? DarkTheme : DefaultTheme}>
                    <Stack.Navigator screenOptions={{ headerShown: false }}>
                      <Stack.Screen name="MainTabs" component={TabNavigator} />
                      <Stack.Screen name="GroupDetails" component={GroupDetailsScreen} />
                      <Stack.Screen name="GroupMembers" component={GroupMembersScreen} />
                      <Stack.Screen name="GroupBalances" component={GroupBalancesScreen} />
                      <Stack.Screen name="GroupAnalytics" component={GroupAnalyticsScreen} />
                      <Stack.Screen name="Settlements" component={SettlementsScreen} />
                      <Stack.Screen name="AddExpense" component={AddExpenseScreen} options={{ presentation: 'modal' }} />
                      <Stack.Screen name="Profile" component={ProfileScreen} />
                      <Stack.Screen name="Notification Settings" component={NotificationSettingsScreen} />
                      <Stack.Screen name="Email Settings" component={EmailSettingsScreen} />
                    </Stack.Navigator>
                  </NavigationContainer>
                ) : (
                  <AuthScreen />
                )}
              </View>
            )}

          </BottomSheetModalProvider>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </ThemeContext.Provider>
  );
}