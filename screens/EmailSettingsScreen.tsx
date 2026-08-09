import React, { useState, useEffect, useContext } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Switch, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Wallet, ShieldCheck, Bell, Receipt, MessageCircle } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { ThemeContext } from '../ThemeContext';
import { apiGetNotificationPrefs, apiUpdateNotificationPrefs } from '../services/api';

export default function EmailSettingsScreen() {
  const { isDark } = useContext(ThemeContext);
  const navigation = useNavigation<any>();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  
  // Notice the defaults: only settlements are true by default!
  const [prefs, setPrefs] = useState({
    email_settlement_request: true,
    email_settlement_resolution: true,
    email_debt_reminder: false,
    email_involved_expense: false,
    email_group_addition: false,
  });

  const themeStyles = {
    container: { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' },
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    cardBackground: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    iconBackground: { backgroundColor: isDark ? '#334155' : '#F1F5F9' },
  };

  useEffect(() => {
    loadPreferences();
  }, []);

  const loadPreferences = async () => {
    setLoading(true);
    const { data } = await apiGetNotificationPrefs();
    if (data?.success && data.preferences) {
      // Merge fetched data with our local state to avoid undefined errors if columns are missing
      setPrefs(prev => ({ ...prev, ...data.preferences }));
    }
    setLoading(false);
  };

  const toggleSwitch = async (key: keyof typeof prefs) => {
    const newValue = !prefs[key];
    setPrefs(prev => ({ ...prev, [key]: newValue }));
    
    setSaving(true);
    const { data, error } = await apiUpdateNotificationPrefs({ [key]: newValue });
    setSaving(false);

    if (error || !data?.success) {
      setPrefs(prev => ({ ...prev, [key]: !newValue })); // Revert on failure
    }
  };

  const renderToggle = (key: keyof typeof prefs, title: string, subtitle: string, Icon: any, color: string) => (
    <View style={[styles.settingRow, themeStyles.cardBackground]}>
      <View style={styles.settingLeft}>
        <View style={[styles.iconBox, { backgroundColor: `${color}15` }]}>
          <Icon size={20} color={color} />
        </View>
        <View style={styles.textContainer}>
          <Text style={[styles.settingTitle, themeStyles.textPrimary]} allowFontScaling={false}>{title}</Text>
          <Text style={[styles.settingSub, themeStyles.textSecondary]} allowFontScaling={false}>{subtitle}</Text>
        </View>
      </View>
      <Switch
        trackColor={{ false: isDark ? '#334155' : '#CBD5E1', true: '#10B981' }}
        thumbColor="#FFFFFF"
        ios_backgroundColor={isDark ? '#334155' : '#CBD5E1'}
        onValueChange={() => toggleSwitch(key)}
        value={prefs[key]}
      />
    </View>
  );

  if (loading) {
    return (
      <View style={[styles.centerContainer, themeStyles.container]}>
        <ActivityIndicator size="large" color="#10B981" />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backButton, themeStyles.iconBackground]}>
          <ArrowLeft size={24} color={isDark ? '#F8FAFC' : '#0F172A'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, themeStyles.textPrimary]} allowFontScaling={false}>Email Settings</Text>
        <View style={{ width: 44 }}>
          {saving && <ActivityIndicator size="small" color="#10B981" />}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        
        <Text style={[styles.sectionHeader, themeStyles.textSecondary]} allowFontScaling={false}>Settlements</Text>
        {renderToggle('email_settlement_request', 'Settlement Requests', 'Receive an email when someone asks you to settle up.', Wallet, '#8B5CF6')}
        {renderToggle('email_settlement_resolution', 'Settlement Receipts', 'Receive an email receipt when your payment is confirmed.', ShieldCheck, '#10B981')}

        <Text style={[styles.sectionHeader, themeStyles.textSecondary, { marginTop: 12 }]} allowFontScaling={false}>Activity & Nudges</Text>
        {renderToggle('email_debt_reminder', 'Debt Reminders', 'Get an email nudge when a friend reminds you to pay.', Bell, '#EC4899')}
        {renderToggle('email_involved_expense', 'New Expenses', 'Receive an email breakdown when you are added to an expense.', Receipt, '#10B981')}
        {renderToggle('email_group_addition', 'Group Invites', 'Receive an email when you are added to a new split group.', MessageCircle, '#6366F1')}

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
  backButton: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 20, fontWeight: '700', flex: 1, textAlign: 'center' },
  content: { paddingHorizontal: 24, paddingBottom: 40 },
  sectionHeader: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12, marginLeft: 4, marginTop: 8 },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  settingLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, paddingRight: 16 },
  iconBox: { width: 40, height: 40, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  textContainer: { flex: 1 },
  settingTitle: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  settingSub: { fontSize: 13, lineHeight: 18 },
});