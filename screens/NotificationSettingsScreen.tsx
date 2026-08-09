import React, { useState, useEffect, useContext } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Switch, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Bell, Users, UserPlus, Wallet, Receipt, Edit2, Trash2, ShieldCheck, MessageCircle } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { ThemeContext } from '../ThemeContext';
import { apiGetNotificationPrefs, apiUpdateNotificationPrefs } from '../services/api';

export default function NotificationSettingsScreen() {
  const { isDark } = useContext(ThemeContext);
  const navigation = useNavigation<any>();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  
  const [prefs, setPrefs] = useState({
    notify_group_expense: false,
    notify_involved_expense: true,
    notify_settlement_request: true,
    notify_debt_reminder: true,
    notify_edit_expense: false,
    notify_delete_expense: false,
    notify_group_addition: true,
    notify_friend_confirmation: true,
    notify_settlement_resolution: true,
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
      setPrefs(data.preferences);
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
      setPrefs(prev => ({ ...prev, [key]: !newValue }));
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
        <Text style={[styles.headerTitle, themeStyles.textPrimary]} allowFontScaling={false}>Notifications</Text>
        <View style={{ width: 44 }}>
          {saving && <ActivityIndicator size="small" color="#10B981" />}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        
        <Text style={[styles.sectionHeader, themeStyles.textSecondary]} allowFontScaling={false}>Expenses & Splits</Text>
        {renderToggle('notify_involved_expense', 'Expenses Involving You', 'Get alerted when someone adds an expense you are part of.', Receipt, '#10B981')}
        {renderToggle('notify_group_expense', 'All Group Expenses', 'Get alerted for every expense added in your groups, even if you are not involved.', Users, '#3B82F6')}
        {renderToggle('notify_edit_expense', 'Edited Expenses', 'Notify me when an expense I am involved in is updated.', Edit2, '#F59E0B')}
        {renderToggle('notify_delete_expense', 'Deleted Expenses', 'Notify me when an expense I am involved in is deleted.', Trash2, '#EF4444')}

        <Text style={[styles.sectionHeader, themeStyles.textSecondary, { marginTop: 12 }]} allowFontScaling={false}>Settlements & Debts</Text>
        {renderToggle('notify_settlement_request', 'Settlement Requests', 'When someone sends a request to settle up.', Wallet, '#8B5CF6')}
        {renderToggle('notify_settlement_resolution', 'Settlement Confirmations', 'When your settle request is confirmed or rejected.', ShieldCheck, '#10B981')}
        {renderToggle('notify_debt_reminder', 'Debt Reminders', 'When a friend nudges you to pay them back.', Bell, '#EC4899')}

        <Text style={[styles.sectionHeader, themeStyles.textSecondary, { marginTop: 12 }]} allowFontScaling={false}>Social</Text>
        {renderToggle('notify_friend_confirmation', 'Friend Connections', 'When someone accepts your friend request.', UserPlus, '#14B8A6')}
        {renderToggle('notify_group_addition', 'Group Additions', 'When you are added to a new group.', MessageCircle, '#6366F1')}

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