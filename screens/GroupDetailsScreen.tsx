import React, { useState, useContext, useRef, useCallback, useMemo, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Platform, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import ExpenseDetailsModal from '../components/ExpenseDetailsModal';
import SettleUpModal from '../components/SettleUpModal';
import { ArrowLeft, Plus, Receipt, Utensils, Car, Home as HomeIcon, Film, Lightbulb, ShoppingCart, Sofa, MoreHorizontal, Settings, Users, ChevronRight, MoreVertical, Edit2, Trash2, ShieldCheck, CheckCircle2, FileText, Info, Bell, Download, BarChart3 } from 'lucide-react-native';
import { BottomSheetModal, BottomSheetView, BottomSheetBackdrop, BottomSheetScrollView, BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { ThemeContext } from '../ThemeContext';
import { apiGetBalances, apiGetGroupDetails, apiGetExpenses, apiDeleteExpense, apiGetActivities, apiUpdateGroupNotes, apiSendPushNotification, apiExportGroupData } from '../services/api';
import { supabase } from '../supabase';
import { generateAndShareExport } from '../utils/exportUtils'; 

type FeedFilter = 'Both' | 'Expenses' | 'Activity';

const getCategoryIcon = (category: string, size = 20, color = "#10B981") => {
  switch(category) {
    case 'Food': return <Utensils size={size} color={color} />;
    case 'Transport': return <Car size={size} color={color} />;
    case 'Housing': return <HomeIcon size={size} color={color} />;
    case 'Entertainment': return <Film size={size} color={color} />;
    case 'Utilities': return <Lightbulb size={size} color={color} />;
    case 'Shopping': return <ShoppingCart size={size} color={color} />;
    case 'Bill': return <Receipt size={size} color={color} />;
    case 'Household': return <Sofa size={size} color={color} />;
    default: return <MoreHorizontal size={size} color={color} />;
  }
};

export default function GroupDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { groupId, groupName } = route.params;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [members, setMembers] = useState<any[]>([]);
  const [myBalance, setMyBalance] = useState(0);
  
  const [myId, setMyId] = useState('');
  const [isGroupOwner, setIsGroupOwner] = useState(false);
  const [suggestedSettlements, setSuggestedSettlements] = useState<any[]>([]);
  const [allBalances, setAllBalances] = useState<any[]>([]);

  const [feedFilter, setFeedFilter] = useState<FeedFilter>('Both');
  const [expenses, setExpenses] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const LIMIT = 20;

  const [groupNotes, setGroupNotes] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  // --- EXPORT STATE ---
  const [isExporting, setIsExporting] = useState(false);
  const [exportFormat, setExportFormat] = useState<'csv' | 'pdf'>('pdf');
  const [exportType, setExportType] = useState<'expenses' | 'settlements' | 'both'>('both');
  const [exportRange, setExportRange] = useState<'30' | '90' | '365' | 'all'>('all');

  const { isDark, currency, currencySymbol, convertAmount, formatAmount } = useContext(ThemeContext);

  const settleSheetRef = useRef<BottomSheetModal>(null);
  const settingsSheetRef = useRef<BottomSheetModal>(null);
  const expenseActionsSheetRef = useRef<BottomSheetModal>(null);
  const expenseDetailsSheetRef = useRef<BottomSheetModal>(null);
  const notesSheetRef = useRef<BottomSheetModal>(null);
  const exportSheetRef = useRef<BottomSheetModal>(null); 

  const [isSettleOpen, setIsSettleOpen] = useState(false);
  const [activeExpenseId, setActiveExpenseId] = useState<string | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  const myDebts = suggestedSettlements.filter(s => s.from_user_id === myId);
  const myCredits = suggestedSettlements.filter(s => s.to_user_id === myId);
  const debtObjects = myDebts.map(d => ({ userId: d.to_user_id, name: d.to_name, amount: d.amount }));

  const settingsSnapPoints = useMemo(() => ['65%'], []);
  const actionSnapPoints = useMemo(() => ['40%'], []);
  const notesSnapPoints = useMemo(() => ['65%', '90%'], []);
  const exportSnapPoints = useMemo(() => ['70%'], []); 

  const themeStyles = {
    container: { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' },
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    cardBackground: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    iconBackground: { backgroundColor: isDark ? '#334155' : '#F1F5F9' },
    bottomSheet: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' },
    handleIndicator: { backgroundColor: isDark ? '#334155' : '#CBD5E1' },
    inputWrapper: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
  };

  useEffect(() => {
    if (route.params?.openExpenseId) {
      setActiveExpenseId(route.params.openExpenseId);
      setIsDetailsOpen(true);
      expenseDetailsSheetRef.current?.present();
      navigation.setParams({ openExpenseId: undefined });
    }

    if (route.params?.openSettlement) {
      setIsSettleOpen(true);
      settleSheetRef.current?.present();
      navigation.setParams({ openSettlement: undefined });
    }
  }, [route.params]);

  const loadGroupData = async (isRefreshing = false) => {
    try {
      if (!isRefreshing) setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setMyId(user.id);

      const [groupRes, expensesRes, balancesRes, activityRes] = await Promise.all([
        apiGetGroupDetails(groupId),
        apiGetExpenses({ group_id: groupId, limit: LIMIT, offset: 0 }),
        apiGetBalances({ group_id: groupId, target_currency: currency }),
        apiGetActivities({ group_id: groupId, limit: LIMIT, offset: 0 })
      ]);

      if (groupRes.data && groupRes.data.success) {
        setGroupNotes(groupRes.data.group?.notes || '');
        setNotesInput(groupRes.data.group?.notes || '');

        let processedMembers: any[] = [];
        let ownerId = null;
        let oldestDate = new Date().getTime();

        (groupRes.data.members || []).forEach((m: any) => {
          const joinTime = new Date(m.joined_at || Date.now()).getTime();
          if (joinTime < oldestDate) {
            oldestDate = joinTime;
            ownerId = m.user_id;
          }
          processedMembers.push({
            id: m.profiles?.id || m.user_id,
            name: m.profiles?.name || 'Unknown',
            email: m.profiles?.email || '',
            joined_at: m.joined_at
          });
        });
        setMembers(processedMembers);
        setIsGroupOwner(user?.id === ownerId);
      }

      if (expensesRes.data && expensesRes.data.success) setExpenses(expensesRes.data.expenses || []);
      if (activityRes.data && activityRes.data.success) setActivities(activityRes.data.activities || []);

      const expCount = expensesRes.data?.expenses?.length || 0;
      const actCount = activityRes.data?.activities?.length || 0;
      setHasMore(expCount === LIMIT || actCount === LIMIT);
      setOffset(0);

      if (balancesRes && balancesRes.data) {
        setAllBalances(balancesRes.data.balances || []);
        setSuggestedSettlements(balancesRes.data.suggested_settlements || []);
        let net = 0;
        balancesRes.data.balances?.forEach((b: any) => {
          if (b.user_id === user?.id) net = b.net_balance;
        });
        setMyBalance(net);
      }
    } catch (e) {
      console.error("Error loading group details:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { loadGroupData(); }, [groupId, currency]));

  const mergedFeed = useMemo(() => {
    let arr: any[] = [];
    if (feedFilter === 'Expenses' || feedFilter === 'Both') {
      expenses.forEach(e => arr.push({ feedType: 'expense', timestamp: new Date(e.created_at).getTime(), data: e }));
    }
    if (feedFilter === 'Activity' || feedFilter === 'Both') {
      activities.forEach(a => arr.push({ feedType: 'activity', timestamp: new Date(a.created_at).getTime(), data: a }));
    }
    return arr.sort((a, b) => b.timestamp - a.timestamp);
  }, [expenses, activities, feedFilter]);

  const loadMoreFeed = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);

    const nextOffset = offset + LIMIT;
    try {
      const [expRes, actRes] = await Promise.all([
        apiGetExpenses({ group_id: groupId, limit: LIMIT, offset: nextOffset }),
        apiGetActivities({ group_id: groupId, limit: LIMIT, offset: nextOffset })
      ]);
      
      const newExp = expRes.data?.expenses || [];
      const newAct = actRes.data?.activities || [];
      
      if (newExp.length < LIMIT && newAct.length < LIMIT) setHasMore(false);
      
      setExpenses(prev => [...prev, ...newExp]);
      setActivities(prev => [...prev, ...newAct]);
      setOffset(nextOffset);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    const { data, error } = await apiUpdateGroupNotes(groupId, notesInput.trim());
    setSavingNotes(false);

    if (error || !data?.success) Alert.alert("Error", error?.message || data?.error || "Failed to update notes.");
    else { setGroupNotes(notesInput.trim()); notesSheetRef.current?.dismiss(); }
  };

  const handleDeleteExpense = () => {
    const expenseToDelete = expenses.find(e => e.id === activeExpenseId);
    const description = expenseToDelete?.description || 'an expense';
    const involvedUsers = expenseToDelete?.splits?.map((s: any) => s.user_id) || [];

    Alert.alert("Delete Expense", "Are you sure you want to permanently delete this expense?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        expenseActionsSheetRef.current?.dismiss();
        if (!activeExpenseId) return;
        setLoading(true);
        
        try {
          if (typeof apiDeleteExpense !== 'function') throw new Error("Missing apiDeleteExpense.");
          const { data, error } = await apiDeleteExpense(activeExpenseId);
          if (error || !data?.success) throw new Error(error?.message || data?.error || "Failed to delete expense");
          
          if (typeof apiSendPushNotification === 'function') {
            apiSendPushNotification({ 
              type: 'expense_deleted', 
              expense_id: activeExpenseId, 
              group_id: groupId,
              expense_description: description,
              involved_users: involvedUsers 
            });
          }
        } catch (err: any) {
          Alert.alert("Error", err.message);
        } finally {
          loadGroupData(true);
        }
      }}
    ]);
  };

  const handleRemind = (userId: string, name: string, amount: number) => {
    Alert.alert("Send Reminder", `Remind ${name} to pay their balance of ${currencySymbol}${formatAmount(amount)}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Send", onPress: () => {
        if (typeof apiSendPushNotification === 'function') {
          apiSendPushNotification({
            type: 'debt_reminder',
            target_id: userId,
            amount: amount,
            currency: currency
          });
          Alert.alert("Sent", `Reminder sent to ${name}.`);
        }
      }}
    ]);
  };

  // --- EXPORT TRIGGER ---
  const triggerExport = async () => {
    setIsExporting(true);
    try {
      console.log(`[GroupDetails] Fetching export data for range: ${exportRange}, type: ${exportType}`);
      const { data, error } = await apiExportGroupData({
        group_id: groupId,
        type: exportType,
        range: exportRange,
        currency: currency
      });

      if (error || !data?.success) {
        throw new Error(error?.message || data?.error || "Failed to fetch export data");
      }

      await generateAndShareExport(exportFormat, exportType, {
        groupName: groupName,
        currencySymbol: currencySymbol,
        members: members,
        expenses: data.expenses || [],
        settlements: data.settlements || [],
        balances: data.balances || [],
        convertAmount,
        formatAmount
      });

      exportSheetRef.current?.dismiss();
    } catch (err: any) {
      console.error(err);
      Alert.alert("Export Error", err.message);
    } finally {
      setIsExporting(false);
    }
  };

  const formatLocalTime = (dateStr: string) => {
    const date = new Date(dateStr);
    return `${date.toLocaleDateString()} at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  const renderBackdrop = useCallback((props: any) => <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} pressBehavior="close" />, []);

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backButton, themeStyles.iconBackground]}>
          <ArrowLeft size={24} color={isDark ? '#F8FAFC' : '#0F172A'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, themeStyles.textPrimary]} numberOfLines={1}>{groupName}</Text>
        <TouchableOpacity onPress={() => settingsSheetRef.current?.present()} style={[styles.backButton, themeStyles.iconBackground]}>
          <Settings size={22} color={isDark ? '#F8FAFC' : '#0F172A'} />
        </TouchableOpacity>
      </View>

      {loading && !refreshing ? (
        <View style={styles.centerContainer}><ActivityIndicator size="large" color="#10B981" /></View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadGroupData(true)} tintColor="#10B981" />}>
          
          <Animated.View entering={FadeInDown.duration(600)} style={[styles.heroCard, themeStyles.cardBackground]}>
            <Text style={[styles.heroSub, themeStyles.textSecondary]}>Your Group Balance</Text>
            <Text style={[styles.heroAmount, { color: myBalance < 0 ? '#EF4444' : myBalance > 0 ? '#10B981' : themeStyles.textPrimary.color }]}>
              {myBalance < 0 ? '-' : myBalance > 0 ? '+' : ''}{currencySymbol}{formatAmount(myBalance)}
            </Text>
            
            {(myDebts.length > 0 || myCredits.length > 0) && (
              <View style={styles.summaryListContainer}>
                {myDebts.slice(0, 2).map((s, idx) => (
                  <Text key={`d_${idx}`} style={[styles.summaryText, themeStyles.textSecondary]}>
                    You owe <Text style={{ fontWeight: '700' }}>{currencySymbol}{formatAmount(s.amount)}</Text> to {s.to_name}
                  </Text>
                ))}
                
                {myCredits.slice(0, 2).map((s, idx) => (
                  <View key={`c_${idx}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
                    <Text style={[styles.summaryText, themeStyles.textSecondary, { marginBottom: 0, marginRight: 8 }]}>
                      {s.from_name} owes you <Text style={{ fontWeight: '700', color: '#10B981' }}>{currencySymbol}{formatAmount(s.amount)}</Text>
                    </Text>
                    <TouchableOpacity onPress={() => handleRemind(s.from_user_id, s.from_name, s.amount)}>
                      <Bell size={14} color="#F59E0B" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
            
            <View style={styles.heroButtonRow}>
              <TouchableOpacity onPress={() => navigation.navigate('GroupBalances', { groupId, groupName })} style={styles.pillButton}>
                <Text style={styles.pillText}>View balances</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { setNotesInput(groupNotes); notesSheetRef.current?.present(); }} style={[styles.pillButton, { backgroundColor: 'rgba(59, 130, 246, 0.1)' }]}>
                <FileText size={14} color="#3B82F6" style={{ marginRight: 4 }} />
                <Text style={[styles.pillText, { color: '#3B82F6' }]}>Notes</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>

          <Animated.View entering={FadeInDown.duration(600).delay(100)} style={styles.actionRow}>
            <TouchableOpacity style={styles.addExpenseButton} onPress={() => navigation.navigate('AddExpense', { groupId, groupName, members })}>
              <Plus size={20} color="#FFFFFF" />
              <Text style={styles.addExpenseText} allowFontScaling={false}>Add Expense</Text>
            </TouchableOpacity>
            
            {myDebts.length > 0 && (
              <TouchableOpacity style={styles.settleButton} onPress={() => { setIsSettleOpen(true); settleSheetRef.current?.present(); }}>
                <Text style={styles.settleButtonText} allowFontScaling={false}>Settle Up</Text>
              </TouchableOpacity>
            )}
          </Animated.View>

          <Animated.View entering={FadeInDown.duration(600).delay(200)} style={styles.expenseList}>
            <View style={styles.filterContainer}>
              {['Both', 'Expenses', 'Activity'].map((f) => (
                <TouchableOpacity key={f} onPress={() => setFeedFilter(f as FeedFilter)} style={[styles.filterChip, feedFilter === f ? styles.filterChipActive : themeStyles.iconBackground]}>
                  <Text style={[styles.filterChipText, feedFilter === f ? { color: '#FFFFFF' } : themeStyles.textSecondary]}>{f}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {mergedFeed.length === 0 ? (
              <Text style={[styles.emptyText, themeStyles.textSecondary]} allowFontScaling={false}>No history found for this view.</Text>
            ) : (
              <>
                {mergedFeed.map(item => {
                  if (item.feedType === 'expense') {
                    const exp = item.data;
                    return (
                      <TouchableOpacity key={`exp_${exp.id}`} activeOpacity={0.7} style={[styles.expenseCard, themeStyles.cardBackground]} onPress={() => { setActiveExpenseId(exp.id); setIsDetailsOpen(true); expenseDetailsSheetRef.current?.present(); }}>
                        <View style={[styles.expenseIcon, themeStyles.iconBackground]}>{getCategoryIcon(exp.category)}</View>
                        <View style={styles.expenseInfo}>
                          <Text style={[styles.expenseDesc, themeStyles.textPrimary]} numberOfLines={1}>{exp.description}</Text>
                          <Text style={[styles.expenseDate, themeStyles.textSecondary]}>{formatLocalTime(exp.created_at)}</Text>
                        </View>
                        <View style={styles.expenseRight}>
                          <Text style={[styles.expenseTotal, themeStyles.textPrimary]}>{currencySymbol}{formatAmount(convertAmount(exp.total_amount, exp.currency))}</Text>
                          <TouchableOpacity style={styles.actionDots} onPress={() => { setActiveExpenseId(exp.id); expenseActionsSheetRef.current?.present(); }}>
                            <MoreVertical size={20} color="#64748B" />
                          </TouchableOpacity>
                        </View>
                      </TouchableOpacity>
                    );
                  }

                  if (item.feedType === 'activity') {
                    const act = item.data;
                    const isSettlement = act.action_type === 'settlement_confirmed';
                    const isDelete = act.action_type === 'expense_deleted';
                    const isEdit = act.action_type === 'expense_updated';
                    
                    return (
                      <View key={`act_${act.id}`} style={[styles.activityRow, themeStyles.cardBackground]}>
                        <View style={[styles.activityIconBox, { backgroundColor: isSettlement ? '#D1FAE5' : isDelete ? '#FEE2E2' : '#FEF3C7' }]}>
                          {isSettlement ? <CheckCircle2 size={16} color="#059669" /> : isDelete ? <Trash2 size={16} color="#DC2626" /> : <Edit2 size={16} color="#D97706" />}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.activityText, themeStyles.textPrimary]}>{act.description}</Text>
                          <Text style={styles.activityDateMini}>{formatLocalTime(act.created_at)}</Text>
                        </View>
                        {act.amount && (
                          <Text style={[styles.activityAmount, { color: isSettlement ? '#059669' : themeStyles.textSecondary.color }]}>
                            {currencySymbol}{formatAmount(convertAmount(Number(act.amount), act.currency))}
                          </Text>
                        )}
                      </View>
                    );
                  }
                })}

                {hasMore && (
                  <TouchableOpacity style={styles.loadMoreButton} onPress={loadMoreFeed} disabled={loadingMore}>
                    {loadingMore ? <ActivityIndicator size="small" color="#10B981" /> : <Text style={styles.loadMoreText}>Load More</Text>}
                  </TouchableOpacity>
                )}
              </>
            )}
          </Animated.View>
        </ScrollView>
      )}

      {/* MODALS */}
      <BottomSheetModal ref={notesSheetRef} index={0} snapPoints={notesSnapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} keyboardBehavior="extend">
        <BottomSheetView style={styles.actionSheetContainer}>
          <Text style={[styles.sheetMainTitle, themeStyles.textPrimary, { marginBottom: 8 }]} allowFontScaling={false}>Group Notes</Text>
          <Text style={[themeStyles.textSecondary, { marginBottom: 16 }]} allowFontScaling={false}>Store important shared info like WiFi passwords or landlord bank details here.</Text>
          <BottomSheetTextInput
            style={[styles.notesInput, themeStyles.inputWrapper, { color: isDark ? '#F8FAFC' : '#0F172A', borderWidth: 1 }]}
            multiline textAlignVertical="top" placeholder="Type notes here..." placeholderTextColor="#64748B" value={notesInput} onChangeText={setNotesInput}
          />
          <TouchableOpacity style={styles.saveNotesBtn} onPress={handleSaveNotes} disabled={savingNotes}>
            {savingNotes ? <ActivityIndicator color="#FFF" /> : <Text style={styles.saveNotesTxt}>Save Notes</Text>}
          </TouchableOpacity>
        </BottomSheetView>
      </BottomSheetModal>

      <BottomSheetModal ref={expenseActionsSheetRef} index={0} snapPoints={actionSnapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator}>
        <BottomSheetView style={styles.actionSheetContainer}>
          <Text style={[styles.sheetMainTitle, themeStyles.textPrimary, { marginBottom: 16 }]} allowFontScaling={false}>Expense Actions</Text>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { expenseActionsSheetRef.current?.dismiss(); navigation.navigate('AddExpense', { editExpenseId: activeExpenseId, groupId, groupName, members }); }}>
            <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(59, 130, 246, 0.1)' }]}><Edit2 size={20} color="#3B82F6" /></View>
            <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>Edit Expense</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground, { borderColor: 'rgba(239, 68, 68, 0.3)' }]} onPress={handleDeleteExpense}>
            <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(239, 68, 68, 0.1)' }]}><Trash2 size={20} color="#EF4444" /></View>
            <Text style={[styles.optionText, { color: '#EF4444' }]} allowFontScaling={false}>Delete Expense</Text>
          </TouchableOpacity>
        </BottomSheetView>
      </BottomSheetModal>

      {/* SETTINGS MENU */}
      <BottomSheetModal ref={settingsSheetRef} index={0} snapPoints={settingsSnapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator}>
        <BottomSheetView style={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: 16 }}>
          <Text style={[styles.sheetMainTitle, themeStyles.textPrimary]} allowFontScaling={false}>Group Settings</Text>
        </BottomSheetView>
        <BottomSheetScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 40 }}>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { settingsSheetRef.current?.dismiss(); navigation.navigate('GroupAnalytics', { groupId, groupName }); }}>
            <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(139, 92, 246, 0.1)' }]}><BarChart3 size={20} color="#8B5CF6" /></View>
            <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>View Analytics</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { settingsSheetRef.current?.dismiss(); navigation.navigate('GroupMembers', { groupId, groupName, isOwner: isGroupOwner }); }}>
            <View style={styles.optionIconContainer}><Users size={20} color="#10B981" /></View>
            <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>Manage Group Members</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { settingsSheetRef.current?.dismiss(); navigation.navigate('GroupBalances', { groupId, groupName }); }}>
            <View style={styles.optionIconContainer}><Receipt size={20} color="#3B82F6" /></View>
            <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>View Balances</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { settingsSheetRef.current?.dismiss(); navigation.navigate('Settlements', { groupId, groupName }); }}>
            <View style={styles.optionIconContainer}><ShieldCheck size={20} color="#8B5CF6" /></View>
            <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>View Settlements</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { settingsSheetRef.current?.dismiss(); exportSheetRef.current?.present(); }}>
            <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(99, 102, 241, 0.1)' }]}><Download size={20} color="#6366F1" /></View>
            <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>Export Data</Text>
          </TouchableOpacity>
        </BottomSheetScrollView>
      </BottomSheetModal>

      {/* EXPORT CONFIGURATION MODAL */}
      <BottomSheetModal ref={exportSheetRef} index={0} snapPoints={exportSnapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator}>
        <BottomSheetView style={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: 16 }}>
          <Text style={[styles.sheetMainTitle, themeStyles.textPrimary]} allowFontScaling={false}>Export Data</Text>
          <Text style={[themeStyles.textSecondary, { marginBottom: 24 }]} allowFontScaling={false}>Generate a report of your group's financial history.</Text>
          
          <Text style={[styles.segmentLabel, themeStyles.textPrimary]} allowFontScaling={false}>Format</Text>
          <View style={styles.segmentContainer}>
            {['pdf', 'csv'].map((fmt) => (
              <TouchableOpacity key={fmt} style={[styles.segmentBtn, exportFormat === fmt ? { backgroundColor: '#10B981' } : themeStyles.cardBackground]} onPress={() => setExportFormat(fmt as any)}>
                <Text style={[styles.segmentTxt, exportFormat === fmt ? { color: '#FFF' } : themeStyles.textSecondary]} allowFontScaling={false}>{fmt.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.segmentLabel, themeStyles.textPrimary]} allowFontScaling={false}>Include</Text>
          <View style={styles.segmentContainer}>
            {['expenses', 'settlements', 'both'].map((type) => (
              <TouchableOpacity key={type} style={[styles.segmentBtn, exportType === type ? { backgroundColor: '#10B981' } : themeStyles.cardBackground]} onPress={() => setExportType(type as any)}>
                <Text style={[styles.segmentTxt, exportType === type ? { color: '#FFF' } : themeStyles.textSecondary]} allowFontScaling={false}>
                  {type.charAt(0).toUpperCase() + type.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.segmentLabel, themeStyles.textPrimary]} allowFontScaling={false}>Time Range</Text>
          <View style={[styles.segmentContainer, { flexWrap: 'wrap' }]}>
            {[ { label: '30 Days', val: '30' }, { label: '90 Days', val: '90' }, { label: 'This Year', val: '365' }, { label: 'All Time', val: 'all' } ].map((range) => (
              <TouchableOpacity key={range.val} style={[styles.segmentBtn, { minWidth: '45%', marginBottom: 8 }, exportRange === range.val ? { backgroundColor: '#10B981' } : themeStyles.cardBackground]} onPress={() => setExportRange(range.val as any)}>
                <Text style={[styles.segmentTxt, exportRange === range.val ? { color: '#FFF' } : themeStyles.textSecondary]} allowFontScaling={false}>
                  {range.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity style={[styles.saveNotesBtn, isExporting && { opacity: 0.7 }]} onPress={triggerExport} disabled={isExporting}>
            {isExporting ? <ActivityIndicator color="#FFF" /> : <Text style={styles.saveNotesTxt} allowFontScaling={false}>Generate & Share</Text>}
          </TouchableOpacity>
        </BottomSheetView>
      </BottomSheetModal>

      <ExpenseDetailsModal expenseId={activeExpenseId} isOpen={isDetailsOpen} onClose={() => setIsDetailsOpen(false)} sheetRef={expenseDetailsSheetRef} />
      <SettleUpModal isOpen={isSettleOpen} onClose={() => setIsSettleOpen(false)} sheetRef={settleSheetRef} debts={debtObjects} groupId={groupId} onSuccess={() => loadGroupData(true)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 },
  backButton: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 20, fontWeight: '700', flex: 1, textAlign: 'center', paddingHorizontal: 16 },
  scrollContent: { paddingHorizontal: 24, paddingBottom: 40 },
  heroCard: { padding: 24, borderRadius: 24, borderWidth: 1, alignItems: 'center', marginBottom: 24 },
  heroSub: { fontSize: 14, fontWeight: '500', marginBottom: 4 },
  heroAmount: { fontSize: 30, fontWeight: '800', letterSpacing: -1, marginBottom: 12 },
  summaryListContainer: { width: '100%', marginTop: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(148, 163, 184, 0.2)' },
  summaryText: { fontSize: 13, fontWeight: '500', marginBottom: 4, textAlign: 'center' },
  heroButtonRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  pillButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.1)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  pillText: { color: '#10B981', fontWeight: '600', fontSize: 13 },
  actionRow: { flexDirection: 'row', gap: 12, marginBottom: 24, width: '100%' },
  addExpenseButton: { flex: 1, backgroundColor: '#10B981', flexDirection: 'row', height: 56, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  addExpenseText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', marginLeft: 8 },
  settleButton: { flex: 1, backgroundColor: '#3B82F6', flexDirection: 'row', height: 56, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  settleButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  expenseList: { flex: 1 },
  filterContainer: { flexDirection: 'row', marginBottom: 16, gap: 8 },
  filterChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  filterChipActive: { backgroundColor: '#10B981' },
  filterChipText: { fontSize: 13, fontWeight: '600' },
  emptyText: { fontSize: 15, fontStyle: 'italic', marginTop: 12 },
  expenseCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  expenseIcon: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  expenseInfo: { flex: 1, paddingRight: 8 },
  expenseDesc: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  expenseDate: { fontSize: 13, fontWeight: '500' },
  expenseTotal: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  expenseRight: { alignItems: 'flex-end', justifyContent: 'center' },
  actionDots: { padding: 4, marginRight: -8 },
  activityRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 12, borderWidth: 1, marginBottom: 8 },
  activityIconBox: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  activityText: { fontSize: 14, fontWeight: '500', marginBottom: 2 },
  activityDateMini: { fontSize: 11, color: '#94A3B8' },
  activityAmount: { fontSize: 14, fontWeight: '700' },
  actionSheetContainer: { paddingHorizontal: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24, paddingTop: 12 },
  sheetMainTitle: { fontSize: 20, fontWeight: '700' },
  notesInput: { height: 150, padding: 16, fontSize: 16, borderRadius: 12 },
  saveNotesBtn: { backgroundColor: '#10B981', paddingVertical: 16, borderRadius: 12, alignItems: 'center', marginTop: 16 },
  saveNotesTxt: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  optionRow: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  optionIconContainer: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(16, 185, 129, 0.1)', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  optionText: { fontSize: 16, fontWeight: '600' },
  loadMoreButton: { paddingVertical: 16, alignItems: 'center', justifyContent: 'center', marginTop: 8, marginBottom: 24, borderRadius: 12, borderWidth: 1, borderColor: '#10B981', borderStyle: 'dashed' },
  loadMoreText: { color: '#10B981', fontWeight: '600', fontSize: 15 },
  segmentLabel: { fontSize: 14, fontWeight: '700', marginBottom: 8, textTransform: 'uppercase' },
  segmentContainer: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  segmentBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: 'transparent' },
  segmentTxt: { fontWeight: '600', fontSize: 14 },
});