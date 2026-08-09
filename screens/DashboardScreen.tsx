import React, { useEffect, useState, useContext, useRef, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl, Platform, Alert, Keyboard, TextInput, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, SlideInRight } from 'react-native-reanimated';
import ExpenseDetailsModal from '../components/ExpenseDetailsModal';
import { Wallet, TrendingUp, TrendingDown, Plus, Users, ChevronRight, Circle, User, Receipt, Utensils, Car, Home as HomeIcon, Film, Lightbulb, ShoppingCart, Sofa, MoreHorizontal, MoreVertical, Edit2, Trash2, Settings, LogOut, Bell, Mail, Monitor, Sun, Moon, ArrowLeft, CheckCircle2, Search, X } from 'lucide-react-native';
import { BottomSheetModal, BottomSheetBackdrop, BottomSheetView, BottomSheetScrollView, BottomSheetFlatList, BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { supabase } from '../supabase';
import { apiGetBalances, apiCreateGroup, apiGetGroups, apiGetFriends, apiDeleteExpense, apiSendPushNotification } from '../services/api';
import { ThemeContext } from '../ThemeContext';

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

export default function DashboardScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userName, setUserName] = useState<string | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  
  const [totalOwedToYou, setTotalOwedToYou] = useState(0);
  const [totalYouOwe, setTotalYouOwe] = useState(0);

  const [groups, setGroups] = useState<any[]>([]);
  const [friends, setFriends] = useState<any[]>([]);
  const [nonGroupExpenses, setNonGroupExpenses] = useState<any[]>([]);
  const [showAllGroups, setShowAllGroups] = useState(false);
  
  const [friendSearchQuery, setFriendSearchQuery] = useState('');
  const [friendLimit, setFriendLimit] = useState(25);

  const [groupNameInput, setGroupNameInput] = useState('');
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  
  const [menuStep, setMenuStep] = useState<1 | 2>(1);

  const { isDark, currency, currencySymbol, convertAmount, formatAmount, themeMode, setThemeMode } = useContext(ThemeContext);
  
  const newGroupSheetRef = useRef<BottomSheetModal>(null);
  const selectFriendSheetRef = useRef<BottomSheetModal>(null);
  const expenseDetailsSheetRef = useRef<BottomSheetModal>(null);
  const expenseActionsSheetRef = useRef<BottomSheetModal>(null);
  const profileMenuSheetRef = useRef<BottomSheetModal>(null);

  const snapPoints = useMemo(() => ['70%', '90%'], []); 
  const selectFriendSnapPoints = useMemo(() => ['75%', '90%'], []);
  const actionSnapPoints = useMemo(() => ['40%'], []);
  const profileSnapPoints = useMemo(() => ['65%'], []);
  
  const [activeExpenseId, setActiveExpenseId] = useState<string | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  
  useEffect(() => {
    if (route.params?.openExpenseId) {
      setActiveExpenseId(route.params.openExpenseId);
      setIsDetailsOpen(true);
      expenseDetailsSheetRef.current?.present();
      navigation.setParams({ openExpenseId: undefined });
    }

    if (route.params?.openSettlement) {
      navigation.navigate('Settlements');
      navigation.setParams({ openSettlement: undefined });
    }
  }, [route.params]);

  useEffect(() => {
    setFriendLimit(25);
  }, [friendSearchQuery]);

  const filteredAndPaginatedFriends = useMemo(() => {
    const lower = friendSearchQuery.toLowerCase();
    const matched = friends.filter(f => 
      f.friend_name?.toLowerCase().includes(lower) || 
      f.friend_email?.toLowerCase().includes(lower)
    );
    return matched.slice(0, friendLimit);
  }, [friends, friendSearchQuery, friendLimit]);

  const handleOpenExpense = (expenseId: string) => {
    setActiveExpenseId(expenseId);
    setIsDetailsOpen(true);
    expenseDetailsSheetRef.current?.present();
  };

  const handleOpenActions = (expenseId: string) => {
    setActiveExpenseId(expenseId);
    expenseActionsSheetRef.current?.present();
  };

  const handleDeleteExpense = () => {
    const expenseToDelete = nonGroupExpenses.find(e => e.id === activeExpenseId);
    const description = expenseToDelete?.description || 'an expense';
    const involvedUsers = expenseToDelete?.splits?.map((s: any) => s.user_id) || [];

    Alert.alert("Delete Expense", "Are you sure you want to permanently delete this expense?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        expenseActionsSheetRef.current?.dismiss();
        if (!activeExpenseId) return;
        setLoading(true);
        try {
          if (typeof apiDeleteExpense !== 'function') throw new Error("Missing apiDeleteExpense configuration.");
          
          const { data, error } = await apiDeleteExpense(activeExpenseId);
          if (error || !data?.success) throw new Error(error?.message || data?.error || "Failed to delete expense");
          
          if (typeof apiSendPushNotification === 'function') {
            apiSendPushNotification({ 
              type: 'expense_deleted', 
              expense_id: activeExpenseId,
              expense_description: description,
              involved_users: involvedUsers
            });
          }
        } catch (err: any) {
          Alert.alert("Error", err.message);
        } finally {
          fetchDashboardData();
        }
      }}
    ]);
  };

  const handleEditExpense = () => {
    expenseActionsSheetRef.current?.dismiss();
    navigation.navigate('AddExpense', { editExpenseId: activeExpenseId });
  };

  const themeStyles = {
    container: { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' },
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    cardBackground: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    iconBackground: { backgroundColor: isDark ? '#334155' : '#F1F5F9' },
    inputWrapper: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    bottomSheet: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' },
    handleIndicator: { backgroundColor: isDark ? '#334155' : '#CBD5E1' }
  };

  const fetchDashboardData = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setMyId(user.id);

      const cachedName = user.user_metadata?.custom_name;
      const cachedAvatar = user.user_metadata?.custom_avatar_url;
      const googleAvatar = user.user_metadata?.avatar_url;

      setUserName(cachedName || user.user_metadata?.full_name || user.user_metadata?.name || 'Guest');
      
      if (cachedAvatar === '') setAvatarUrl(null); 
      else if (cachedAvatar) setAvatarUrl(cachedAvatar);
      else if (googleAvatar) setAvatarUrl(googleAvatar);
      else setAvatarUrl(null);

      const fetchFriends = async () => {
        try { const res = await apiGetFriends(); setFriends(res.data?.friends || res.data || []); } catch (e) {}
      };
      const fetchGroups = async () => {
        try { const res = await apiGetGroups(); setGroups(res.data?.groups || []); } catch (e) {}
      };
      const fetchBalances = async () => {
        try {
          const res = await apiGetBalances({ target_currency: currency });
          if (res.data?.balances) {
            let owedToYou = 0; let youOwe = 0;
            res.data.suggested_settlements?.forEach((s: any) => {
              if (s.to_user_id === user.id) owedToYou += s.amount;
              else if (s.from_user_id === user.id) youOwe += s.amount;
            });
            setTotalOwedToYou(owedToYou); setTotalYouOwe(youOwe);
            setNonGroupExpenses(res.data.non_group_expenses || []);
          } else {
            setTotalOwedToYou(0); setTotalYouOwe(0); setNonGroupExpenses([]);
          }
        } catch (e) {}
      };

      await Promise.all([fetchFriends(), fetchGroups(), fetchBalances()]);
    } catch (err) {
      console.error("DEBUG UI ERROR:", err);
    } finally {
      setLoading(false); setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { fetchDashboardData(); }, [currency]));
  const onRefresh = () => { setRefreshing(true); fetchDashboardData(); };

  const handleSignOut = () => {
    Alert.alert("Sign Out", "Are you sure you want to log out of Billxer?", [
      { text: "Cancel", style: "cancel" },
      { text: "Log Out", style: "destructive", onPress: async () => {
        if (Platform.OS !== 'web') {
          GoogleSignin.configure({ webClientId: '149460639184-folna1sc2er2sicme4em6aknkvr3f62r.apps.googleusercontent.com' });
          if (GoogleSignin.hasPreviousSignIn()) await GoogleSignin.signOut();
        }
        await supabase.auth.signOut();
      }}
    ]);
  };

  const renderBackdrop = useCallback((props: any) => <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} pressBehavior="close" />, []);

  const onCreateGroupSubmit = async () => {
    if (!groupNameInput.trim()) return Alert.alert("Missing Information", "Please give your new group a name.");
    if (selectedFriendIds.length === 0) return Alert.alert("Action Required", "You must select at least one friend to create a group.");
    
    setCreatingGroup(true);
    const { data, error } = await apiCreateGroup(groupNameInput.trim(), selectedFriendIds);
    setCreatingGroup(false);

    if (error || !data?.success) Alert.alert("Error", error?.message || "Failed to create group");
    else {
      Alert.alert("Success!", `'${groupNameInput}' was created.`);
      Keyboard.dismiss();
      newGroupSheetRef.current?.dismiss();
      setGroupNameInput(''); setSelectedFriendIds([]);
      fetchDashboardData();
    }
  };

  const formatLocalTime = (dateStr: string) => {
    const date = new Date(dateStr);
    return `${date.toLocaleDateString()} at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  const getExpenseNetText = (exp: any) => {
    if (!myId || !exp.payers || !exp.splits) return null;
    const paid = exp.payers.find((p: any) => p.user_id === myId)?.amount_paid || 0;
    const owed = exp.splits.find((s: any) => s.user_id === myId)?.amount_owed || 0;
    const netConverted = convertAmount(Number(paid) - Number(owed), exp.currency);
    
    if (Math.abs(netConverted) < 0.01) return null;
    if (netConverted > 0) return { text: `You are owed ${currencySymbol}${formatAmount(netConverted)}`, color: '#10B981' };
    return { text: `You owe ${currencySymbol}${formatAmount(netConverted)}`, color: '#EF4444' };
  };

  const displayedGroups = showAllGroups ? groups : groups.slice(0, 3);

  if (loading && !refreshing) return <View style={[styles.centerContainer, themeStyles.container]}><ActivityIndicator size="large" color="#10B981" /></View>;

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#10B981" />}>
        <Animated.View entering={FadeInDown.duration(600)} style={styles.header}>
          <View style={styles.headerTextContainer}>
            <Text style={[styles.greeting, themeStyles.textSecondary]} allowFontScaling={false}>Welcome back,</Text>
            <Text style={[styles.emailText, themeStyles.textPrimary]} numberOfLines={1} adjustsFontSizeToFit>{userName}</Text>
          </View>
          <TouchableOpacity style={[styles.profileAvatar, avatarUrl && { backgroundColor: 'transparent' }]} onPress={() => { setMenuStep(1); profileMenuSheetRef.current?.present(); }} activeOpacity={0.7}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={{ width: '100%', height: '100%', borderRadius: 24 }} resizeMode="cover" />
            ) : (
              <Text style={styles.avatarText} allowFontScaling={false}>{userName ? userName.charAt(0).toUpperCase() : '?'}</Text>
            )}
          </TouchableOpacity>
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(600).delay(100)} style={[styles.balanceCard, themeStyles.cardBackground]}>
          <View style={styles.balanceHeader}>
            <View style={styles.balanceTitleRow}>
              <Wallet size={20} color="#10B981" />
              <Text style={[styles.balanceTitle, themeStyles.textSecondary]} allowFontScaling={false}>Total Balance</Text>
            </View>
          </View>
          <View style={styles.balanceAmounts}>
            <View style={styles.balanceColumn}>
              <View style={styles.amountRow}>
                <TrendingUp size={16} color="#10B981" style={styles.trendIcon} />
                <Text style={styles.positiveAmount} numberOfLines={1} adjustsFontSizeToFit>{currencySymbol}{formatAmount(totalOwedToYou)}</Text>
              </View>
              <Text style={[styles.amountLabel, themeStyles.textSecondary]} allowFontScaling={false}>you are owed</Text>
            </View>
            <View style={styles.balanceDivider} />
            <View style={styles.balanceColumn}>
              <View style={styles.amountRow}>
                <TrendingDown size={16} color="#EF4444" style={styles.trendIcon} />
                <Text style={styles.negativeAmount} numberOfLines={1} adjustsFontSizeToFit>{currencySymbol}{formatAmount(totalYouOwe)}</Text>
              </View>
              <Text style={[styles.amountLabel, themeStyles.textSecondary]} allowFontScaling={false}>you owe</Text>
            </View>
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(600).delay(200)} style={styles.actionRow}>
          <TouchableOpacity style={styles.actionButtonPrimary} onPress={() => selectFriendSheetRef.current?.present()}>
            <Plus size={20} color="#FFFFFF" />
            <Text style={styles.actionButtonTextPrimary} allowFontScaling={false}>Add Expense</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionButtonSecondary, themeStyles.cardBackground]} onPress={() => newGroupSheetRef.current?.present()}>
            <Users size={20} color="#10B981" />
            <Text style={[styles.actionButtonTextSecondary, themeStyles.textPrimary]} allowFontScaling={false}>New Group</Text>
          </TouchableOpacity>
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(600).delay(300)} style={styles.listSection}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, themeStyles.textPrimary]} allowFontScaling={false}>Your Groups</Text>
            {groups.length > 3 && (
              <TouchableOpacity onPress={() => setShowAllGroups(!showAllGroups)}>
                <Text style={styles.seeAllText} allowFontScaling={false}>{showAllGroups ? "Show Less" : "See All"}</Text>
              </TouchableOpacity>
            )}
          </View>
          {groups.length === 0 ? (
            <View style={styles.emptyStateContainer}><Text style={[styles.emptyStateText, themeStyles.textSecondary]} allowFontScaling={false}>You don't have any active groups yet.</Text></View>
          ) : (
            displayedGroups.map((group, index) => (
              <TouchableOpacity key={group.id} style={[styles.groupCard, themeStyles.cardBackground, index === displayedGroups.length - 1 && styles.lastItem]} onPress={() => navigation.navigate('GroupDetails', { groupId: group.id, groupName: group.name })}>
                <View style={[styles.groupIconContainer, themeStyles.iconBackground]}><Users size={20} color="#10B981" /></View>
                <View style={styles.groupInfo}>
                  <Text style={[styles.groupName, themeStyles.textPrimary]} numberOfLines={1}>{group.name}</Text>
                  <Text style={[styles.groupMembers, themeStyles.textSecondary]}>{group.membersCount} members</Text>
                </View>
                <ChevronRight size={20} color="#64748B" />
              </TouchableOpacity>
            ))
          )}
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(600).delay(400)} style={[styles.listSection, { marginTop: 32 }]}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, themeStyles.textPrimary]} allowFontScaling={false}>Non-Group Expenses</Text>
          </View>
          {nonGroupExpenses.length === 0 ? (
            <View style={styles.emptyStateContainer}><Text style={[styles.emptyStateText, themeStyles.textSecondary]} allowFontScaling={false}>No recent individual expenses.</Text></View>
          ) : (
            nonGroupExpenses.map((exp, index) => (
              <TouchableOpacity key={exp.id} activeOpacity={0.7} style={[styles.expenseCard, themeStyles.cardBackground, index === nonGroupExpenses.length - 1 && styles.lastItem]} onPress={() => handleOpenExpense(exp.id)}>
                <View style={[styles.expenseIcon, themeStyles.iconBackground]}>{getCategoryIcon(exp.category)}</View>
                <View style={styles.expenseInfo}>
                  <Text style={[styles.expenseDesc, themeStyles.textPrimary]} numberOfLines={1}>{exp.description}</Text>
                  <Text style={[styles.expenseDate, themeStyles.textSecondary]} allowFontScaling={false}>{formatLocalTime(exp.created_at)}</Text>
                  {(() => {
                    const netInfo = getExpenseNetText(exp);
                    if (!netInfo) return null;
                    return <Text style={[styles.expenseNetText, { color: netInfo.color }]} allowFontScaling={false}>{netInfo.text}</Text>;
                  })()}
                </View>
                <View style={styles.expenseRight}>
                  <Text style={[styles.expenseTotal, themeStyles.textPrimary]} allowFontScaling={false}>
                    {currencySymbol}{formatAmount(convertAmount(exp.total_amount, exp.currency))}
                  </Text>
                  <TouchableOpacity style={styles.actionDots} onPress={() => handleOpenActions(exp.id)}>
                    <MoreVertical size={20} color="#64748B" />
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            ))
          )}
        </Animated.View>
      </ScrollView>

      {/* MULTI-STEP MENU */}
      <BottomSheetModal ref={profileMenuSheetRef} index={0} snapPoints={profileSnapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} onDismiss={() => setMenuStep(1)}>
        <BottomSheetView style={styles.bottomSheetContainer}>
          {menuStep === 1 && (
            <Animated.View entering={FadeInDown.duration(200)}>
              <Text style={[styles.sheetTitle, themeStyles.textPrimary, { marginBottom: 16 }]} allowFontScaling={false}>Settings</Text>
              <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { profileMenuSheetRef.current?.dismiss(); navigation.navigate('Profile'); }}>
                <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}><User size={20} color="#10B981" /></View>
                <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>Profile</Text>
                <ChevronRight size={20} color="#94A3B8" style={{ marginLeft: 'auto' }} />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { profileMenuSheetRef.current?.dismiss(); navigation.navigate('Email Settings'); }}>
                <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(59, 130, 246, 0.1)' }]}><Mail size={20} color="#3B82F6" /></View>
                <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>Email Settings</Text>
                <ChevronRight size={20} color="#94A3B8" style={{ marginLeft: 'auto' }} />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { profileMenuSheetRef.current?.dismiss(); navigation.navigate('Notification Settings'); }}>
                <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(245, 158, 11, 0.1)' }]}><Bell size={20} color="#F59E0B" /></View>
                <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>Notification Settings</Text>
                <ChevronRight size={20} color="#94A3B8" style={{ marginLeft: 'auto' }} />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => setMenuStep(2)}>
                <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(99, 102, 241, 0.1)' }]}><Monitor size={20} color="#6366F1" /></View>
                <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>App Theme</Text>
                <ChevronRight size={20} color="#94A3B8" style={{ marginLeft: 'auto' }} />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground, { borderColor: 'rgba(239, 68, 68, 0.3)', marginTop: 16 }]} onPress={() => { profileMenuSheetRef.current?.dismiss(); handleSignOut(); }}>
                <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(239, 68, 68, 0.1)' }]}><LogOut size={20} color="#EF4444" /></View>
                <Text style={[styles.optionText, { color: '#EF4444' }]} allowFontScaling={false}>Log Out</Text>
              </TouchableOpacity>
            </Animated.View>
          )}
          {menuStep === 2 && (
            <Animated.View entering={SlideInRight.duration(200)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
                <TouchableOpacity onPress={() => setMenuStep(1)} style={{ padding: 4, marginRight: 8 }}><ArrowLeft size={24} color={isDark ? '#F8FAFC' : '#0F172A'} /></TouchableOpacity>
                <Text style={[styles.sheetTitle, themeStyles.textPrimary, { marginBottom: 0 }]} allowFontScaling={false}>App Theme</Text>
              </View>
              {['system', 'light', 'dark'].map((mode) => {
                const isSelected = themeMode === mode;
                const Icon = mode === 'system' ? Monitor : mode === 'light' ? Sun : Moon;
                return (
                  <TouchableOpacity key={mode} style={[styles.optionRow, themeStyles.cardBackground, isSelected && { borderColor: '#10B981', borderWidth: 2 }]} onPress={() => setThemeMode(mode as any)}>
                    <View style={[styles.optionIconContainer, { backgroundColor: isSelected ? 'rgba(16, 185, 129, 0.1)' : themeStyles.iconBackground.backgroundColor }]}><Icon size={20} color={isSelected ? '#10B981' : '#94A3B8'} /></View>
                    <Text style={[styles.optionText, themeStyles.textPrimary, isSelected && { fontWeight: '700' }]} allowFontScaling={false}>{mode.charAt(0).toUpperCase() + mode.slice(1)}</Text>
                    {isSelected && <CheckCircle2 size={20} color="#10B981" style={{ marginLeft: 'auto' }} />}
                  </TouchableOpacity>
                );
              })}
            </Animated.View>
          )}
        </BottomSheetView>
      </BottomSheetModal>

      {/* EXPENSE ACTIONS */}
      <BottomSheetModal ref={expenseActionsSheetRef} index={0} snapPoints={actionSnapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator}>
        <BottomSheetView style={styles.bottomSheetContainer}>
          <Text style={[styles.sheetTitle, themeStyles.textPrimary, { marginBottom: 16 }]} allowFontScaling={false}>Expense Actions</Text>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={handleEditExpense}>
            <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(59, 130, 246, 0.1)' }]}><Edit2 size={20} color="#3B82F6" /></View>
            <Text style={[styles.optionText, themeStyles.textPrimary]} allowFontScaling={false}>Edit Expense</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground, { borderColor: 'rgba(239, 68, 68, 0.3)' }]} onPress={handleDeleteExpense}>
            <View style={[styles.optionIconContainer, { backgroundColor: 'rgba(239, 68, 68, 0.1)' }]}><Trash2 size={20} color="#EF4444" /></View>
            <Text style={[styles.optionText, { color: '#EF4444' }]} allowFontScaling={false}>Delete Expense</Text>
          </TouchableOpacity>
        </BottomSheetView>
      </BottomSheetModal>

      {/* CREATE GROUP SHEET */}
      <BottomSheetModal ref={newGroupSheetRef} index={0} snapPoints={snapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} keyboardBehavior="interactive" keyboardBlurBehavior="restore">
        <BottomSheetView style={styles.bottomSheetContainer}>
          <Text style={[styles.sheetTitle, themeStyles.textPrimary]} allowFontScaling={false}>Create a New Group</Text>
          <View style={[styles.inputWrapper, themeStyles.inputWrapper, { marginTop: 16 }]}>
            <Users color="#94A3B8" size={20} style={styles.inputIcon} />
            <BottomSheetTextInput style={[styles.input, { color: isDark ? '#F8FAFC' : '#0F172A' }]} placeholder="e.g. Ski Trip" placeholderTextColor="#64748B" value={groupNameInput} onChangeText={setGroupNameInput} autoCapitalize="words" editable={!creatingGroup} />
          </View>
          <Text style={[styles.sheetSubtitle, themeStyles.textPrimary]} allowFontScaling={false}>Add Friends</Text>
          <BottomSheetScrollView style={{ maxHeight: 220 }} showsVerticalScrollIndicator={false}>
            {friends.length === 0 ? (
              <Text style={[styles.emptyFriendsText, themeStyles.textSecondary]} allowFontScaling={false}>You need to add friends first before creating a group.</Text>
            ) : (
              friends.map(f => (
                <TouchableOpacity key={f.id} style={[styles.friendSelectRow, themeStyles.cardBackground, selectedFriendIds.includes(f.friend_id) && { borderColor: '#10B981' }]} onPress={() => {
                  if (selectedFriendIds.includes(f.friend_id)) setSelectedFriendIds(prev => prev.filter(id => id !== f.friend_id));
                  else setSelectedFriendIds(prev => [...prev, f.friend_id]);
                }}>
                  <Text style={[styles.friendSelectName, themeStyles.textPrimary]}>{f.friend_name}</Text>
                  {selectedFriendIds.includes(f.friend_id) ? <CheckCircle2 size={20} color="#10B981" /> : <Circle size={20} color="#94A3B8" />}
                </TouchableOpacity>
              ))
            )}
          </BottomSheetScrollView>
          <TouchableOpacity style={[styles.formSubmitButton, (creatingGroup || selectedFriendIds.length === 0 || !groupNameInput.trim()) && { opacity: 0.5 }]} onPress={onCreateGroupSubmit} disabled={creatingGroup || selectedFriendIds.length === 0 || !groupNameInput.trim()}>
            {creatingGroup ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.formSubmitButtonText}>Create Group</Text>}
          </TouchableOpacity>
        </BottomSheetView>
      </BottomSheetModal>

      {/* SELECT FRIEND SHEET */}
      <BottomSheetModal ref={selectFriendSheetRef} index={0} snapPoints={selectFriendSnapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} keyboardBehavior="extend" keyboardBlurBehavior="restore">
        <View style={[styles.bottomSheetContainer, { flex: 1, paddingBottom: 0 }]}>
          <BottomSheetFlatList
            data={filteredAndPaginatedFriends}
            keyExtractor={(item) => item.id || item.friend_id}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            initialNumToRender={15}
            maxToRenderPerBatch={15}
            windowSize={5}
            onEndReached={() => setFriendLimit(prev => prev + 25)}
            onEndReachedThreshold={0.4}
            ListHeaderComponent={
              <View style={{ paddingBottom: 12 }}>
                <Text style={[styles.sheetTitle, themeStyles.textPrimary]} allowFontScaling={false}>Who are you splitting with?</Text>
                <Text style={[styles.sheetSubtitle, themeStyles.textSecondary, { marginBottom: 16 }]} allowFontScaling={false}>Select a friend to record a 1-on-1 expense.</Text>
                
                {/* SEARCH INPUT BAR */}
                <View style={[styles.inputWrapper, themeStyles.inputWrapper, { height: 44, marginBottom: 4 }]}>
                  <Search color="#94A3B8" size={18} style={styles.inputIcon} />
                  <BottomSheetTextInput 
                    style={[styles.input, { color: isDark ? '#F8FAFC' : '#0F172A', fontSize: 15 }]} 
                    placeholder="Search by name or email..." 
                    placeholderTextColor="#64748B"
                    value={friendSearchQuery}
                    onChangeText={setFriendSearchQuery}
                    autoCorrect={false}
                  />
                  {friendSearchQuery.length > 0 && (
                    <TouchableOpacity onPress={() => setFriendSearchQuery('')}><X color="#94A3B8" size={18} /></TouchableOpacity>
                  )}
                </View>
              </View>
            }
            renderItem={({ item: f }) => (
              <TouchableOpacity style={[styles.friendSelectRow, themeStyles.cardBackground]} onPress={() => { selectFriendSheetRef.current?.dismiss(); navigation.navigate('AddExpense', { friendId: f.friend_id }); }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <User size={20} color="#10B981" style={{ marginRight: 12 }} />
                  <Text style={[styles.friendSelectName, themeStyles.textPrimary]}>{f.friend_name}</Text>
                </View>
                <ChevronRight size={20} color="#64748B" />
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              <Text style={[styles.emptyFriendsText, themeStyles.textSecondary, { textAlign: 'center', marginTop: 24 }]} allowFontScaling={false}>
                {friends.length === 0 ? "You need to add friends first to split expenses." : "No matching friends found."}
              </Text>
            }
          />
        </View>
      </BottomSheetModal>

      <ExpenseDetailsModal expenseId={activeExpenseId} isOpen={isDetailsOpen} onClose={() => setIsDetailsOpen(false)} sheetRef={expenseDetailsSheetRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: 24, paddingTop: Platform.OS === 'ios' ? 10 : 40, paddingBottom: 20, width: '100%', maxWidth: 600, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 },
  headerTextContainer: { flex: 1, paddingRight: 16 },
  greeting: { fontSize: 14, fontWeight: '500', marginBottom: 4 },
  emailText: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  profileAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#10B981', justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  avatarText: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  balanceCard: { borderRadius: 24, padding: 24, borderWidth: 1, marginBottom: 24 },
  balanceHeader: { marginBottom: 20 },
  balanceTitleRow: { flexDirection: 'row', alignItems: 'center' },
  balanceTitle: { fontSize: 16, fontWeight: '600', marginLeft: 8 },
  balanceAmounts: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  balanceColumn: { flex: 1, paddingHorizontal: 4 },
  amountRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  trendIcon: { marginRight: 6 },
  positiveAmount: { fontSize: 32, fontWeight: '800', color: '#10B981', letterSpacing: -0.5, flex: 1 },
  negativeAmount: { fontSize: 32, fontWeight: '800', color: '#EF4444', letterSpacing: -0.5, flex: 1 },
  amountLabel: { fontSize: 14, fontWeight: '500' },
  balanceDivider: { width: 1, height: '100%', backgroundColor: '#334155', marginHorizontal: 16, opacity: 0.5 },
  actionRow: { flexDirection: 'row', gap: 16, marginBottom: 32 },
  actionButtonPrimary: { flex: 1, backgroundColor: '#10B981', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 56, borderRadius: 16 },
  actionButtonTextPrimary: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', marginLeft: 8 },
  actionButtonSecondary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 56, borderRadius: 16, borderWidth: 1 },
  actionButtonTextSecondary: { fontSize: 16, fontWeight: '600', marginLeft: 8 },
  listSection: { flex: 1 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  sectionTitle: { fontSize: 20, fontWeight: '700' },
  seeAllText: { color: '#10B981', fontSize: 14, fontWeight: '600' },
  emptyStateContainer: { paddingVertical: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', borderRadius: 16, borderStyle: 'dashed' },
  emptyStateText: { fontSize: 15, fontWeight: '500' },
  groupCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  lastItem: { marginBottom: 0 },
  groupIconContainer: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  groupInfo: { flex: 1, paddingRight: 8 },
  groupName: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  groupMembers: { fontSize: 13 },
  expenseCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  expenseIcon: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  expenseInfo: { flex: 1, paddingRight: 8 },
  expenseDesc: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  expenseDate: { fontSize: 13, fontWeight: '500' },
  expenseNetText: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  expenseRight: { alignItems: 'flex-end', justifyContent: 'center' },
  expenseTotal: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  actionDots: { padding: 4, marginRight: -8 },
  bottomSheetContainer: { paddingHorizontal: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24, paddingTop: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
  sheetSubtitle: { fontSize: 16, fontWeight: '600', marginBottom: 12, marginTop: 4 },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, height: 52, marginBottom: 16 },
  inputIcon: { marginRight: 12 },
  input: { flex: 1, fontSize: 16, height: '100%' },
  emptyFriendsText: { fontSize: 14, marginBottom: 16, fontStyle: 'italic' },
  friendSelectRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 12, borderWidth: 1, marginBottom: 8 },
  friendSelectName: { fontSize: 15, fontWeight: '500' },
  formSubmitButton: { backgroundColor: '#10B981', borderRadius: 12, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  formSubmitButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  optionRow: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  optionIconContainer: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(16, 185, 129, 0.1)', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  optionText: { fontSize: 16, fontWeight: '600' }
});