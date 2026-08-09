import React, { useState, useEffect, useContext, useRef, useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform, TextInput, ActivityIndicator, Alert, RefreshControl, Keyboard, Image, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { UserPlus, Search, Users, Mail, X, User, ListFilter, CheckCircle2, MessageCircle, QrCode, ScanLine, ArrowLeft, Bell } from 'lucide-react-native';
import { BottomSheetModal, BottomSheetView, BottomSheetBackdrop, BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import * as Linking from 'expo-linking';

import { apiGetFriends, apiAddFriend, apiGetBalances, apiSendPushNotification } from '../services/api';
import { supabase } from '../supabase';
import { ThemeContext } from '../ThemeContext';
import SettleUpModal from '../components/SettleUpModal';

type FilterType = 'all' | 'outstanding' | 'settled';
type InviteStep = 'menu' | 'email' | 'qr-show' | 'qr-scan';

export default function FriendsScreen() {
  const [friends, setFriends] = useState<any[]>([]);
  const [filteredFriends, setFilteredFriends] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  
  const [myId, setMyId] = useState('');
  const [myEmail, setMyEmail] = useState('');
  const [myName, setMyName] = useState('');
  const [listDisplayLimit, setListDisplayLimit] = useState(25);
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  
  const [inviteStep, setInviteStep] = useState<InviteStep>('menu');
  const [permission, requestPermission] = useCameraPermissions();

  const { isDark, currency, currencySymbol, formatAmount } = useContext(ThemeContext);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const addFriendSheetRef = useRef<BottomSheetModal>(null);
  const filterSheetRef = useRef<BottomSheetModal>(null);
  const settleSheetRef = useRef<BottomSheetModal>(null);
  
  const [isSettleOpen, setIsSettleOpen] = useState(false);
  const [settleTarget, setSettleTarget] = useState<any>(null);

  const addSnapPoints = useMemo(() => ['50%', '80%'], []);
  const filterSnapPoints = useMemo(() => ['35%'], []);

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

  useEffect(() => {
    const handleDeepLink = (url: string | null) => {
      if (!url) return;
      const parsed = Linking.parse(url);
      if (parsed.path === 'invite' || parsed.hostname === 'invite') {
        const { email, name } = parsed.queryParams || {};
        if (email) {
          setEmailInput(email as string);
          setNameInput((name as string) || '');
          setInviteStep('email');
          addFriendSheetRef.current?.present();
        }
      }
    };

    Linking.getInitialURL().then(handleDeepLink);
    const subscription = Linking.addEventListener('url', ({ url }) => handleDeepLink(url));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (route.params?.openAddFriend) {
      setInviteStep('menu');
      addFriendSheetRef.current?.present();
      navigation.setParams({ openAddFriend: false });
    }
  }, [route.params?.openAddFriend]);

  useEffect(() => {
    setListDisplayLimit(25);
  }, [searchQuery, activeFilter]);

  useEffect(() => {
    let result = friends;
    if (activeFilter === 'outstanding') {
      result = result.filter(f => f.youOwe > 0 || f.owesYou > 0);
    } else if (activeFilter === 'settled') {
      result = result.filter(f => f.youOwe === 0 && f.owesYou === 0);
    }

    if (searchQuery.trim()) {
      const lowerQuery = searchQuery.toLowerCase();
      result = result.filter(f => 
        (f.friend_name?.toLowerCase().includes(lowerQuery)) ||
        (f.friend_email?.toLowerCase().includes(lowerQuery))
      );
    }
    
    setFilteredFriends(result);
  }, [searchQuery, activeFilter, friends]);

  const paginatedFriendsList = useMemo(() => {
    return filteredFriends.slice(0, listDisplayLimit);
  }, [filteredFriends, listDisplayLimit]);

  const loadFriendsData = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setMyId(user.id);
        setMyEmail(user.email || '');
        setMyName(user.user_metadata?.custom_name || user.user_metadata?.full_name || 'My Friend');
      }

      const [friendsRes, balancesRes] = await Promise.all([
        apiGetFriends(),
        apiGetBalances({ target_currency: currency })
      ]);

      const friendList = friendsRes.data?.friends || friendsRes.data || [];

      if (friendList) {
        const settlements = balancesRes.data?.suggested_settlements || [];
        
        const enrichedFriends = friendList.map((f: any) => {
          let youOwe = 0;
          let owesYou = 0;

          settlements.forEach((s: any) => {
            if (s.to_user_id === user?.id && s.from_user_id === f.friend_id) owesYou += s.amount;
            if (s.from_user_id === user?.id && s.to_user_id === f.friend_id) youOwe += s.amount;
          });

          return { ...f, youOwe, owesYou };
        });

        setFriends(enrichedFriends);
      }
    } catch (err) {
      console.error("UI Fetch Friends failure:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { loadFriendsData(); }, [currency]));

  const handleRefresh = () => {
    setRefreshing(true);
    loadFriendsData();
  };

  const handleOpenSettle = (friend: any) => {
    setSettleTarget(friend);
    setIsSettleOpen(true);
    settleSheetRef.current?.present();
  };

  const handleRemind = (friend: any) => {
    Alert.alert("Send Reminder", `Remind ${friend.friend_name} to pay their balance of ${currencySymbol}${formatAmount(friend.owesYou)}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Send", onPress: () => {
        if (typeof apiSendPushNotification === 'function') {
          apiSendPushNotification({
            type: 'debt_reminder',
            target_id: friend.friend_id,
            amount: friend.owesYou,
            currency: currency
          });
          Alert.alert("Sent", `Reminder sent to ${friend.friend_name}.`);
        }
      }}
    ]);
  };

  const renderBackdrop = useCallback((props: any) => <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} pressBehavior="close" />, []);

  const onAddFriendSubmit = async () => {
    if (!nameInput.trim() || !emailInput.trim() || !emailInput.includes('@')) {
      Alert.alert("Invalid Data", "Please provide a valid name and email address.");
      return;
    }

    setSubmitting(true);
    const { error } = await apiAddFriend(nameInput.trim(), emailInput.trim().toLowerCase());
    setSubmitting(false);

    if (error) {
      Alert.alert("Action Required", error.message);
    } else {
      Alert.alert("Success!", `${nameInput} is now in your friends list.`);
      Keyboard.dismiss();
      addFriendSheetRef.current?.dismiss();
      setNameInput('');
      setEmailInput('');
      setLoading(true);
      loadFriendsData(); 
    }
  };

  const generateInviteLink = () => Linking.createURL('invite', { queryParams: { email: myEmail, name: myName } });

  const handleWhatsAppInvite = () => {
    const inviteLink = generateInviteLink();
    const textMessage = `Hey! Let's split expenses on Billxer without stress. Add me instantly via this link: ${inviteLink}`;
    Linking.openURL(`whatsapp://send?text=${encodeURIComponent(textMessage)}`);
  };

  const handleBarcodeScanned = async ({ data }: { data: string }) => {
    if (submitting) return;
    setSubmitting(true);

    let targetEmail = data;
    let targetName = 'Scanned Account';

    if (data.includes('invite?') || data.startsWith('exp://')) {
      const parsed = Linking.parse(data);
      targetEmail = (parsed.queryParams?.email as string) || data;
      targetName = (parsed.queryParams?.name as string) || targetName;
    }

    if (targetEmail && targetEmail.includes('@')) {
      const { error } = await apiAddFriend(targetName, targetEmail.trim().toLowerCase());
      setSubmitting(false);
      
      if (!error) {
        Alert.alert("Success", `${targetName} verified and linked!`);
        addFriendSheetRef.current?.dismiss();
        loadFriendsData();
      } else {
        Alert.alert("Failed", error.message);
      }
    } else {
      setSubmitting(false);
      Alert.alert("Invalid QR", "This barcode structure does not match a valid account profile.");
    }
  };

  if (loading && !refreshing) {
    return (
      <View style={[styles.centerContainer, themeStyles.container]}><ActivityIndicator size="large" color="#10B981" /></View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <View style={styles.fixedHeader}>
        {isSearching ? (
           <Animated.View entering={FadeInDown.duration(300)} style={[styles.searchInputWrapper, themeStyles.inputWrapper]}>
             <Search color="#94A3B8" size={20} style={styles.inputIcon} />
             <TextInput style={[styles.input, { color: isDark ? '#F8FAFC' : '#0F172A' }]} placeholder="Search friends..." placeholderTextColor="#64748B" value={searchQuery} onChangeText={setSearchQuery} autoFocus />
             <TouchableOpacity onPress={() => { setIsSearching(false); setSearchQuery(''); }}><X color="#94A3B8" size={20} /></TouchableOpacity>
           </Animated.View>
        ) : (
          <Animated.View entering={FadeInDown.duration(600)} style={styles.header}>
            <Text style={[styles.title, themeStyles.textPrimary]} allowFontScaling={false}>Friends</Text>
            <View style={styles.headerActions}>
              <TouchableOpacity style={[styles.iconButton, themeStyles.iconBackground]} onPress={() => filterSheetRef.current?.present()}><ListFilter size={20} color={activeFilter !== 'all' ? '#10B981' : (isDark ? '#F8FAFC' : '#0F172A')} /></TouchableOpacity>
              <TouchableOpacity style={[styles.iconButton, themeStyles.iconBackground]} onPress={() => setIsSearching(true)}><Search size={20} color={isDark ? '#F8FAFC' : '#0F172A'} /></TouchableOpacity>
              <TouchableOpacity style={styles.primaryButton} onPress={() => { setInviteStep('menu'); addFriendSheetRef.current?.present(); }} activeOpacity={0.8}><UserPlus size={20} color="#FFFFFF" /></TouchableOpacity>
            </View>
          </Animated.View>
        )}
      </View>

      <View style={{ flex: 1 }}>
        <FlatList
          data={paginatedFriendsList}
          keyExtractor={(item) => item.id || item.friend_id}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          initialNumToRender={20}
          maxToRenderPerBatch={20}
          windowSize={5}
          onEndReached={() => setListDisplayLimit(prev => prev + 25)}
          onEndReachedThreshold={0.4}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#10B981" />}
          renderItem={({ item: friend }) => (
            <View style={[styles.friendCard, themeStyles.cardBackground]}>
              <View style={[styles.avatarContainer, friend.avatar_url && { backgroundColor: 'transparent' }]}>
                {friend.avatar_url ? (
                  <Image source={{ uri: friend.avatar_url }} style={{ width: '100%', height: '100%', borderRadius: 24 }} resizeMode="cover" />
                ) : (
                  <Text style={styles.avatarText}>{friend.friend_name ? friend.friend_name.charAt(0).toUpperCase() : '?'}</Text>
                )}
              </View>
              <View style={styles.friendInfo}>
                <Text style={[styles.friendName, themeStyles.textPrimary]} numberOfLines={1}>{friend.friend_name}</Text>
                {friend.owesYou > 0 ? (
                  <Text style={styles.statusPositive}>Owes you {currencySymbol}{formatAmount(friend.owesYou)}</Text>
                ) : friend.youOwe > 0 ? (
                  <Text style={styles.statusNegative}>You owe {currencySymbol}{formatAmount(friend.youOwe)}</Text>
                ) : (
                  <Text style={[styles.statusNeutral, themeStyles.textSecondary]}>Settled up</Text>
                )}
              </View>

              {friend.owesYou > 0 ? (
                <TouchableOpacity style={[styles.settleBtn, { backgroundColor: '#F59E0B' }]} onPress={() => handleRemind(friend)}>
                  <Bell size={16} color="#FFF" style={{ marginRight: 4 }} />
                  <Text style={styles.settleBtnTxt}>Remind</Text>
                </TouchableOpacity>
              ) : friend.youOwe > 0 ? (
                <TouchableOpacity style={styles.settleBtn} onPress={() => handleOpenSettle(friend)}>
                  <Text style={styles.settleBtnTxt}>Settle</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.emptyStateContainer}>
              <View style={[styles.emptyIconCircle, themeStyles.iconBackground]}><Users size={32} color={searchQuery || activeFilter !== 'all' ? "#94A3B8" : "#10B981"} /></View>
              <Text style={[styles.emptyStateTitle, themeStyles.textPrimary]} allowFontScaling={false}>{searchQuery || activeFilter !== 'all' ? "No matches found" : "No friends added yet"}</Text>
              <Text style={[styles.emptyStateText, themeStyles.textSecondary]} allowFontScaling={false}>Add friends to start splitting bills and settling up easily.</Text>
            </View>
          }
        />
      </View>

      <BottomSheetModal ref={addFriendSheetRef} index={0} snapPoints={addSnapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} keyboardBehavior="extend" onDismiss={() => setInviteStep('menu')}>
        <BottomSheetView style={styles.bottomSheetContainer}>
          
          {inviteStep === 'menu' && (
            <View>
              <Text style={[styles.sheetTitle, themeStyles.textPrimary, { marginBottom: 20 }]} allowFontScaling={false}>Add a Friend</Text>
              
              <TouchableOpacity style={[styles.menuLinkCard, themeStyles.cardBackground]} onPress={() => setInviteStep('email')}>
                <View style={[styles.menuIconBox, { backgroundColor: 'rgba(59, 130, 246, 0.1)' }]}><Mail size={22} color="#3B82F6" /></View>
                <Text style={[styles.menuLinkTitle, themeStyles.textPrimary]} allowFontScaling={false}>Add via Email Ledger</Text>
              </TouchableOpacity>

              <TouchableOpacity style={[styles.menuLinkCard, themeStyles.cardBackground]} onPress={handleWhatsAppInvite}>
                <View style={[styles.menuIconBox, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}><MessageCircle size={22} color="#10B981" /></View>
                <Text style={[styles.menuLinkTitle, themeStyles.textPrimary]} allowFontScaling={false}>Share WhatsApp Invite Link</Text>
              </TouchableOpacity>

              <TouchableOpacity style={[styles.menuLinkCard, themeStyles.cardBackground]} onPress={() => setInviteStep('qr-show')}>
                <View style={[styles.menuIconBox, { backgroundColor: 'rgba(139, 92, 246, 0.1)' }]}><QrCode size={22} color="#8B5CF6" /></View>
                <Text style={[styles.menuLinkTitle, themeStyles.textPrimary]} allowFontScaling={false}>Display My QR Code</Text>
              </TouchableOpacity>

              <TouchableOpacity style={[styles.menuLinkCard, themeStyles.cardBackground]} onPress={async () => {
                if (!permission?.granted) await requestPermission();
                setInviteStep('qr-scan');
              }}>
                <View style={[styles.menuIconBox, { backgroundColor: 'rgba(245, 158, 11, 0.1)' }]}><ScanLine size={22} color="#F59E0B" /></View>
                <Text style={[styles.menuLinkTitle, themeStyles.textPrimary]} allowFontScaling={false}>Scan a Friend's QR</Text>
              </TouchableOpacity>
            </View>
          )}

          {inviteStep === 'email' && (
            <View>
              <View style={styles.sheetSubHeader}>
                <TouchableOpacity onPress={() => setInviteStep('menu')} style={styles.backArrowBtn}><ArrowLeft size={22} color={isDark ? '#F8FAFC' : '#0F172A'} /></TouchableOpacity>
                <Text style={[styles.sheetTitle, themeStyles.textPrimary, { marginBottom: 0 }]} allowFontScaling={false}>Add via Email</Text>
              </View>
              <View style={[styles.inputWrapper, themeStyles.inputWrapper, { marginTop: 16 }]}>
                <User color="#94A3B8" size={20} style={styles.inputIcon} />
                <BottomSheetTextInput style={[styles.input, { color: isDark ? '#F8FAFC' : '#0F172A' }]} placeholder="Friend's Name" placeholderTextColor="#64748B" value={nameInput} onChangeText={setNameInput} autoCapitalize="words" editable={!submitting} />
              </View>
              <View style={[styles.inputWrapper, themeStyles.inputWrapper]}>
                <Mail color="#94A3B8" size={20} style={styles.inputIcon} />
                <BottomSheetTextInput style={[styles.input, { color: isDark ? '#F8FAFC' : '#0F172A' }]} placeholder="Email Address (Required)" placeholderTextColor="#64748B" value={emailInput} onChangeText={setEmailInput} autoCapitalize="none" keyboardType="email-address" editable={!submitting} />
              </View>
              <TouchableOpacity style={styles.formSubmitButton} onPress={onAddFriendSubmit} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.formSubmitButtonText}>Send Invite</Text>}
              </TouchableOpacity>
            </View>
          )}

          {inviteStep === 'qr-show' && (
            <View style={{ alignItems: 'center', paddingVertical: 12 }}>
              <View style={[styles.sheetSubHeader, { width: '100%', justifyContent: 'center' }]}>
                <TouchableOpacity onPress={() => setInviteStep('menu')} style={[styles.backArrowBtn, { position: 'absolute', left: 0 }]}><ArrowLeft size={22} color={isDark ? '#F8FAFC' : '#0F172A'} /></TouchableOpacity>
                <Text style={[styles.sheetTitle, themeStyles.textPrimary, { flex: 1, textAlign: 'center', marginBottom: 0 }]} allowFontScaling={false}>My QR Code</Text>
              </View>
              <View style={styles.qrMatrixOutline}>
                <QRCode value={generateInviteLink()} size={180} quietZone={10} backgroundColor="#FFFFFF" color="#0F172A" />
              </View>
              <Text style={[themeStyles.textSecondary, { marginTop: 16, textAlign: 'center', fontWeight: '500' }]} allowFontScaling={false}>Have your friend scan this image frame to pair profiles.</Text>
            </View>
          )}

          {inviteStep === 'qr-scan' && (
            <View>
              <View style={styles.sheetSubHeader}>
                <TouchableOpacity onPress={() => setInviteStep('menu')} style={styles.backArrowBtn}><ArrowLeft size={22} color={isDark ? '#F8FAFC' : '#0F172A'} /></TouchableOpacity>
                <Text style={[styles.sheetTitle, themeStyles.textPrimary, { marginBottom: 0 }]} allowFontScaling={false}>Scan Code</Text>
              </View>
              <View style={styles.cameraBoxViewport}>
                {permission?.granted ? (
                  <CameraView style={{ flex: 1 }} barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={handleBarcodeScanned} />
                ) : (
                  <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}><Text style={themeStyles.textPrimary}>Permissions missing to open hardware camera lens context.</Text></View>
                )}
              </View>
              {submitting && (
                 <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', borderRadius: 20 }}>
                   <ActivityIndicator size="large" color="#10B981" />
                 </View>
              )}
            </View>
          )}

        </BottomSheetView>
      </BottomSheetModal>

      <BottomSheetModal ref={filterSheetRef} index={0} snapPoints={filterSnapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator}>
        <BottomSheetView style={styles.bottomSheetContainer}>
          <Text style={[styles.sheetTitle, themeStyles.textPrimary, { marginBottom: 16 }]} allowFontScaling={false}>Filter Friends</Text>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { setActiveFilter('all'); filterSheetRef.current?.dismiss(); }}>
            <Text style={[styles.optionText, themeStyles.textPrimary, activeFilter === 'all' && { color: '#10B981' }]} allowFontScaling={false}>All Friends</Text>
            {activeFilter === 'all' && <CheckCircle2 size={20} color="#10B981" />}
          </TouchableOpacity>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground]} onPress={() => { setActiveFilter('outstanding'); filterSheetRef.current?.dismiss(); }}>
            <Text style={[styles.optionText, themeStyles.textPrimary, activeFilter === 'outstanding' && { color: '#10B981' }]} allowFontScaling={false}>Outstanding Balances</Text>
            {activeFilter === 'outstanding' && <CheckCircle2 size={20} color="#10B981" />}
          </TouchableOpacity>
          <TouchableOpacity style={[styles.optionRow, themeStyles.cardBackground, { borderBottomWidth: 0 }]} onPress={() => { setActiveFilter('settled'); filterSheetRef.current?.dismiss(); }}>
            <Text style={[styles.optionText, themeStyles.textPrimary, activeFilter === 'settled' && { color: '#10B981' }]} allowFontScaling={false}>Settled Up</Text>
            {activeFilter === 'settled' && <CheckCircle2 size={20} color="#10B981" />}
          </TouchableOpacity>
        </BottomSheetView>
      </BottomSheetModal>

      <SettleUpModal
        isOpen={isSettleOpen}
        onClose={() => setIsSettleOpen(false)}
        sheetRef={settleSheetRef}
        debts={settleTarget ? [{ userId: settleTarget.friend_id, name: settleTarget.friend_name, amount: settleTarget.youOwe }] : []}
        onSuccess={() => loadFriendsData()}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  fixedHeader: { paddingHorizontal: 24, paddingTop: Platform.OS === 'ios' ? 10 : 40, paddingBottom: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 32, fontWeight: '800', letterSpacing: -0.5 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconButton: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  primaryButton: { backgroundColor: '#10B981', justifyContent: 'center', alignItems: 'center', width: 44, height: 44, borderRadius: 12 },
  searchInputWrapper: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, height: 48 },
  scrollContent: { paddingHorizontal: 24, paddingBottom: 100, width: '100%', maxWidth: 600, alignSelf: 'center' },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, height: 52, marginBottom: 16 },
  inputIcon: { marginRight: 12 },
  input: { flex: 1, fontSize: 16, height: '100%' },
  emptyStateContainer: { paddingVertical: 48, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  emptyIconCircle: { width: 64, height: 64, borderRadius: 32, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  emptyStateTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  emptyStateText: { fontSize: 15, fontWeight: '500', textAlign: 'center', lineHeight: 22 },
  friendCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  avatarContainer: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#3B82F6', justifyContent: 'center', alignItems: 'center', marginRight: 16, overflow: 'hidden' },
  avatarText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  friendInfo: { flex: 1, paddingRight: 12 },
  friendName: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  statusPositive: { color: '#10B981', fontSize: 13, fontWeight: '600' },
  statusNegative: { color: '#EF4444', fontSize: 13, fontWeight: '600' },
  statusNeutral: { fontSize: 13, fontWeight: '600' },
  bottomSheetContainer: { paddingHorizontal: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24, paddingTop: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '700', marginBottom: 8, textAlign: 'center' },
  formSubmitButton: { backgroundColor: '#10B981', borderRadius: 12, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  formSubmitButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  optionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1 },
  optionText: { fontSize: 16, fontWeight: '500' },
  settleBtn: { backgroundColor: '#3B82F6', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12 },
  settleBtnTxt: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  menuLinkCard: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  menuIconBox: { width: 40, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  menuLinkTitle: { fontSize: 16, fontWeight: '600' },
  sheetSubHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  backArrowBtn: { padding: 4, marginRight: 8 },
  qrMatrixOutline: { padding: 16, backgroundColor: '#FFFFFF', borderRadius: 20, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
  cameraBoxViewport: { height: 350, borderRadius: 20, overflow: 'hidden', marginTop: 12 }
});