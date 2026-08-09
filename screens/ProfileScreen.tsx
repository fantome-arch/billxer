import React, { useState, useContext, useEffect, useRef, useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, ActivityIndicator, Alert, Image, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, CheckCircle2, ChevronRight, Circle, Globe, Search, User as UserIcon, Trash2, Edit2, X } from 'lucide-react-native';
import { BottomSheetModal, BottomSheetView, BottomSheetBackdrop, BottomSheetFlatList, BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { ThemeContext } from '../ThemeContext';
import { supabase } from '../supabase';
import { apiDeleteAccount, apiUpdateProfile } from '../services/api';
import { GoogleSignin } from '@react-native-google-signin/google-signin';

export default function ProfileScreen() {
  const { isDark, currency, setCurrency } = useContext(ThemeContext);
  const navigation = useNavigation<any>();

  const [currencies, setCurrencies] = useState<string[]>(['USD', 'EUR', 'GBP', 'TRY', 'CAD', 'AUD', 'JPY', 'INR']);
  const [isFetchingCurrencies, setIsFetchingCurrencies] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [displayedLimit, setDisplayedLimit] = useState(20);
  
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);
  
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  
  const currencySheetRef = useRef<BottomSheetModal>(null);
  const snapPoints = useMemo(() => ['70%', '90%'], []);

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
    const fetchCurrencies = async () => {
      setIsFetchingCurrencies(true);
      try {
        const response = await fetch('https://open.er-api.com/v6/latest/USD');
        if (response.ok) {
          const data = await response.json();
          setCurrencies(Object.keys(data.rates));
        }
      } catch (err) {
        console.warn("Could not fetch currencies. Using defaults.");
      } finally {
        setIsFetchingCurrencies(false);
      }
    };

    const fetchUserProfile = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setUserId(user.id);
        
        const customName = user.user_metadata?.custom_name;
        const fallbackName = user.user_metadata?.full_name || user.user_metadata?.name || 'Guest';
        setUserName(customName || fallbackName);
        
        const customAvatar = user.user_metadata?.custom_avatar_url;
        const googleAvatar = user.user_metadata?.avatar_url;
        
        if (customAvatar === '') setAvatarUrl(null); 
        else if (customAvatar) setAvatarUrl(customAvatar);
        else if (googleAvatar) setAvatarUrl(googleAvatar);
        else setAvatarUrl(null);
      }
    };

    fetchCurrencies();
    fetchUserProfile();
  }, []);

  const handleUpdatePhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
      });

      if (!result.canceled && result.assets[0].uri && userId) {
        setUploadingAvatar(true);
        const response = await fetch(result.assets[0].uri);
        const blob = await response.blob();
        const fileExt = result.assets[0].uri.split('.').pop() || 'jpg';
        const fileName = `avatar_${userId}_${Date.now()}.${fileExt}`;

        const { error: uploadError } = await supabase.storage.from('photos').upload(fileName, blob, { contentType: `image/${fileExt}` });
        if (uploadError) throw uploadError;

        const { data: signedUrlData, error: signError } = await supabase.storage.from('photos').createSignedUrl(fileName, 60 * 60 * 24 * 365 * 10);
        if (signError || !signedUrlData?.signedUrl) throw signError;

        const newAvatarUrl = signedUrlData.signedUrl;
        
        const { data, error: funcError } = await apiUpdateProfile({ 
          name: userName || 'Guest', 
          avatar_url: newAvatarUrl 
        });
        
        if (funcError || !data?.success) throw new Error(funcError?.message || data?.error || "Failed to update profile database.");
        
        await supabase.auth.updateUser({ data: { custom_avatar_url: newAvatarUrl } });
        setAvatarUrl(newAvatarUrl);
      }
    } catch (err: any) {
      Alert.alert("Upload Failed", err.message || "Failed to update profile picture.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!userId) return;
    setUploadingAvatar(true);
    
    const { error, data } = await apiUpdateProfile({ 
      name: userName || 'Guest', 
      avatar_url: '' 
    });
    
    if (error || !data?.success) {
      Alert.alert("Error", error?.message || data?.error || "Failed to remove photo.");
    } else {
      await supabase.auth.updateUser({ data: { custom_avatar_url: '' } });
      setAvatarUrl(null);
    }
    setUploadingAvatar(false);
  };

  const handleSaveName = async () => {
    if (!userName.trim() || !userId) return;
    setIsSavingName(true);
    
    const { error, data } = await apiUpdateProfile({ 
      name: userName.trim() 
    });
    
    if (error || !data?.success) {
      Alert.alert("Error", error?.message || data?.error || "Could not save name.");
    } else {
      await supabase.auth.updateUser({ data: { custom_name: userName.trim() } });
      Alert.alert("Success", "Profile name updated!");
    }
    setIsSavingName(false);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account", 
      "Are you sure? Your account will be permanently deleted. Your past splits will be anonymized to preserve group history.", 
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete Permanently", style: "destructive", onPress: async () => {
          try {
            const { data, error } = await apiDeleteAccount();
            if (error || !data?.success) throw new Error(error?.message || data?.error);
            
            if (Platform.OS !== 'web') {
              GoogleSignin.configure({ webClientId: '149460639184-folna1sc2er2sicme4em6aknkvr3f62r.apps.googleusercontent.com' });
              if (GoogleSignin.hasPreviousSignIn()) await GoogleSignin.signOut();
            }
            await supabase.auth.signOut();
          } catch (err: any) {
            Alert.alert("Failed", err.message || "Could not delete account.");
          }
        }}
      ]
    );
  };

  const handleSelectCurrency = async (selected: string) => {
    currencySheetRef.current?.dismiss();
    const prev = currency;
    setCurrency(selected);

    const { error } = await supabase.auth.updateUser({ data: { currency: selected } });
    if (error) {
      setCurrency(prev);
      Alert.alert("Error", "Failed to sync your currency preference. Check your connection.");
    }
  };

  useEffect(() => {
    setDisplayedLimit(20);
  }, [searchQuery]);

  const filteredCurrencies = useMemo(() => {
    return currencies.filter(c => c.toLowerCase().includes(searchQuery.toLowerCase()));
  }, [currencies, searchQuery]);

  const displayedCurrencies = useMemo(() => {
    return filteredCurrencies.slice(0, displayedLimit);
  }, [filteredCurrencies, displayedLimit]);

  const handleLoadMoreCurrencies = useCallback(() => {
    setDisplayedLimit(prev => prev + 20);
  }, []);

  const renderBackdrop = useCallback((props: any) => <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} pressBehavior="close" />, []);

  const renderCurrencyItem = useCallback(({ item: c }: { item: string }) => {
    const isSelected = currency === c;
    return (
      <TouchableOpacity 
        style={[styles.row, themeStyles.cardBackground, isSelected && { borderColor: '#10B981', borderWidth: 2 }]}
        onPress={() => handleSelectCurrency(c)}
      >
        <Text style={[styles.rowText, themeStyles.textPrimary, isSelected && { fontWeight: '700' }]} allowFontScaling={false}>{c}</Text>
        {isSelected ? <CheckCircle2 size={24} color="#10B981" /> : <Circle size={24} color="#94A3B8" />}
      </TouchableOpacity>
    );
  }, [currency, isDark]);

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backButton, themeStyles.iconBackground]}>
          <ArrowLeft size={24} color={isDark ? '#F8FAFC' : '#0F172A'} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, themeStyles.textPrimary]} allowFontScaling={false}>Profile</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.avatarSection}>
          <TouchableOpacity style={[styles.avatarCircle, { overflow: 'hidden' }]} onPress={handleUpdatePhoto} disabled={uploadingAvatar}>
            {uploadingAvatar ? (
              <ActivityIndicator color="#FFFFFF" size="large" />
            ) : avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <Text style={{ color: '#FFF', fontSize: 36, fontWeight: '700' }} allowFontScaling={false}>
                {userName ? userName.charAt(0).toUpperCase() : '?'}
              </Text>
            )}
          </TouchableOpacity>
          <View style={styles.avatarActionRow}>
            <TouchableOpacity onPress={handleUpdatePhoto} disabled={uploadingAvatar} style={styles.actionPill}>
              <Edit2 size={16} color="#10B981" />
              <Text style={{ color: '#10B981', fontWeight: '600', marginLeft: 6 }} allowFontScaling={false}>Edit</Text>
            </TouchableOpacity>
            {avatarUrl && (
              <TouchableOpacity onPress={handleRemovePhoto} disabled={uploadingAvatar} style={[styles.actionPill, { backgroundColor: 'rgba(239, 68, 68, 0.1)' }]}>
                <X size={16} color="#EF4444" />
                <Text style={{ color: '#EF4444', fontWeight: '600', marginLeft: 6 }} allowFontScaling={false}>Remove</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <Text style={[styles.sectionTitle, themeStyles.textSecondary]} allowFontScaling={false}>Your Details</Text>
        <View style={[styles.inputWrapper, themeStyles.inputWrapper, { height: 56, marginBottom: 32 }]}>
          <Text style={{ fontSize: 16, color: '#94A3B8', marginRight: 12, fontWeight: '600' }} allowFontScaling={false}>Name</Text>
          <TextInput 
            style={[styles.searchInput, { color: isDark ? '#F8FAFC' : '#0F172A' }]}
            placeholder="Full Name"
            placeholderTextColor="#64748B"
            value={userName}
            onChangeText={setUserName}
            autoCapitalize="words"
          />
          <TouchableOpacity onPress={handleSaveName} disabled={isSavingName} style={styles.saveBtn}>
            {isSavingName ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={styles.saveBtnTxt} allowFontScaling={false}>Save</Text>}
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, themeStyles.textSecondary]} allowFontScaling={false}>Preferences</Text>
        <TouchableOpacity style={[styles.settingRow, themeStyles.cardBackground]} onPress={() => currencySheetRef.current?.present()}>
          <View style={styles.settingLeft}>
            <View style={[styles.settingIcon, { backgroundColor: 'rgba(16, 185, 129, 0.1)' }]}><Globe size={20} color="#10B981" /></View>
            <Text style={[styles.settingText, themeStyles.textPrimary]} allowFontScaling={false}>Display Currency</Text>
          </View>
          <View style={styles.settingRight}>
            <Text style={[styles.settingValue, themeStyles.textSecondary]} allowFontScaling={false}>{currency}</Text>
            <ChevronRight size={20} color="#94A3B8" />
          </View>
        </TouchableOpacity>

        <View style={{ marginTop: 40, alignItems: 'center' }}>
          <TouchableOpacity style={styles.deleteBtnRow} onPress={handleDeleteAccount}>
            <Trash2 size={20} color="#EF4444" />
            <Text style={styles.deleteBtnTxt} allowFontScaling={false}>Delete Account</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <BottomSheetModal ref={currencySheetRef} index={0} snapPoints={snapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} keyboardBehavior="extend">
        <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 12 }}>
          
          {/* Moved the Header outside of the FlatList so it is unaffected by list re-renders */}
          <View style={{ paddingBottom: 16 }}>
            <Text style={[styles.sheetTitle, themeStyles.textPrimary]} allowFontScaling={false}>Select Currency</Text>
            <View style={[styles.searchWrapper, themeStyles.inputWrapper]}>
              <Search size={20} color="#94A3B8" style={{ marginRight: 12 }} />
              <BottomSheetTextInput 
                style={[styles.searchInput, { color: isDark ? '#F8FAFC' : '#0F172A' }]}
                placeholder="Search currencies..."
                placeholderTextColor="#64748B"
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCapitalize="characters"
                autoCorrect={false}
              />
            </View>
          </View>

          {isFetchingCurrencies ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingBottom: 40 }}>
              <ActivityIndicator size="large" color="#10B981" />
            </View>
          ) : (
            <BottomSheetFlatList
              data={displayedCurrencies}
              keyExtractor={(item) => item}
              renderItem={renderCurrencyItem}
              contentContainerStyle={{ paddingBottom: 40 }}
              keyboardShouldPersistTaps="handled"
              onEndReached={handleLoadMoreCurrencies}
              onEndReachedThreshold={0.5}
              initialNumToRender={20}
              showsVerticalScrollIndicator={false}
            />
          )}

        </View>
      </BottomSheetModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
  backButton: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 20, fontWeight: '700', flex: 1, textAlign: 'center' },
  content: { paddingHorizontal: 24, paddingBottom: 40 },
  avatarSection: { alignItems: 'center', marginVertical: 32 },
  avatarCircle: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#3B82F6', justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  avatarActionRow: { flexDirection: 'row', gap: 12 },
  actionPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.1)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  sectionTitle: { fontSize: 14, fontWeight: '600', textTransform: 'uppercase', marginBottom: 12, marginLeft: 8 },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 16 },
  settingLeft: { flexDirection: 'row', alignItems: 'center' },
  settingIcon: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  settingText: { fontSize: 16, fontWeight: '600' },
  settingRight: { flexDirection: 'row', alignItems: 'center' },
  settingValue: { fontSize: 16, fontWeight: '500', marginRight: 8 },
  sheetTitle: { fontSize: 20, fontWeight: '700', marginBottom: 16, textAlign: 'center' },
  searchWrapper: { flexDirection: 'row', alignItems: 'center', height: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, marginBottom: 16 },
  searchInput: { flex: 1, fontSize: 16, height: '100%' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  rowText: { fontSize: 16, fontWeight: '500' },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, paddingLeft: 16, paddingRight: 4 },
  saveBtn: { backgroundColor: '#10B981', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  saveBtnTxt: { color: '#FFF', fontWeight: '700' },
  deleteBtnRow: { flexDirection: 'row', alignItems: 'center', padding: 12 },
  deleteBtnTxt: { color: '#EF4444', fontWeight: '700', fontSize: 16, marginLeft: 8 }
});