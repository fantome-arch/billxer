import React, { useState, useMemo, useContext, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Image, Keyboard } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Check, Utensils, Car, Home as HomeIcon, Film, Lightbulb, ShoppingCart, Receipt, Sofa, MoreHorizontal, ChevronDown, Camera, X, StickyNote, CheckCircle2, Circle, Search } from 'lucide-react-native';
import { BottomSheetModal, BottomSheetView, BottomSheetBackdrop, BottomSheetScrollView, BottomSheetTextInput, BottomSheetFlatList } from '@gorhom/bottom-sheet';
import { useNavigation, useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { ThemeContext } from '../ThemeContext'; 
import { apiAddExpense, apiEditExpense, apiGetExpenseDetails, apiGetFriends, apiGetGroupDetails, apiSendPushNotification } from '../services/api';
import { supabase } from '../supabase';

const CATEGORIES = [
  { name: 'Food', icon: Utensils }, { name: 'Transport', icon: Car },
  { name: 'Housing', icon: HomeIcon }, { name: 'Entertainment', icon: Film },
  { name: 'Utilities', icon: Lightbulb }, { name: 'Shopping', icon: ShoppingCart },
  { name: 'Bill', icon: Receipt }, { name: 'Household', icon: Sofa }, { name: 'Other', icon: MoreHorizontal }
];

const CURRENCY_MAP: Record<string, string> = {
  USD: '$', EUR: '€', GBP: '£', JPY: '¥', CAD: 'C$', AUD: 'A$', INR: '₹'
};

type SplitMode = 'EQUAL' | 'EXACT' | 'PERCENT';
type PayerMode = 'SINGLE' | 'MULTIPLE';

// Global safe math evaluator for inline additions like "120+67"
const evaluateMath = (str: string): number => {
  try {
    const sanitized = str.replace(/[^0-9+\-*/.]/g, '');
    if (!sanitized) return 0;
    
    if (/[\+\-\*\/]$/.test(sanitized)) return parseFloat(str) || 0;
    
    // eslint-disable-next-line no-new-func
    const result = new Function(`return ${sanitized}`)();
    return isNaN(result) || !isFinite(result) || result < 0 ? 0 : Number(result);
  } catch {
    return parseFloat(str) || 0;
  }
};

export default function AddExpenseScreen() {
  const { isDark, currency: displayCurrency, currencySymbol: defaultSymbol, convertAmount } = useContext(ThemeContext);
  const navigation = useNavigation();
  const route = useRoute<any>();
  
  const groupId = route.params?.groupId || null;
  const friendId = route.params?.friendId || null; 
  const editExpenseId = route.params?.editExpenseId || null;

  const snapPoints = useMemo(() => ['65%', '90%'], []);
  const notesSnapPoints = useMemo(() => ['50%', '80%'], []);
  const currencySnapPoints = useMemo(() => ['70%', '90%'], []);

  const [loading, setLoading] = useState(false);
  const [fetchingEditData, setFetchingEditData] = useState(!!editExpenseId);
  const [members, setMembers] = useState<any[]>([]);
  const [myId, setMyId] = useState('');

  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState('Other');
  
  const [expenseCurrency, setExpenseCurrency] = useState(displayCurrency);
  const [currencies, setCurrencies] = useState<string[]>(['USD', 'EUR', 'GBP', 'TRY', 'CAD', 'AUD', 'JPY', 'INR']);
  const [currencySearch, setCurrencySearch] = useState('');

  const activeSymbol = useMemo(() => CURRENCY_MAP[expenseCurrency] || `${expenseCurrency} `, [expenseCurrency]);
  
  const [notes, setNotes] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [involvedMemberIds, setInvolvedMemberIds] = useState<string[]>([]);
  const [payerMode, setPayerMode] = useState<PayerMode>('SINGLE');
  const [singlePayerId, setSinglePayerId] = useState<string>('');
  const [multiplePayers, setMultiplePayers] = useState<Record<string, string>>({});
  const [splitMode, setSplitMode] = useState<SplitMode>('EQUAL');
  const [exactSplits, setExactSplits] = useState<Record<string, string>>({}); 
  const [percentSplits, setPercentSplits] = useState<Record<string, string>>({}); 

  const involvedSheetRef = useRef<BottomSheetModal>(null);
  const splitSheetRef = useRef<BottomSheetModal>(null);
  const payerSheetRef = useRef<BottomSheetModal>(null);
  const notesSheetRef = useRef<BottomSheetModal>(null);
  const currencySheetRef = useRef<BottomSheetModal>(null);

  const themeStyles = {
    container: { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' },
    textPrimary: { color: isDark ? '#F8FAFC' : '#0F172A' },
    textSecondary: { color: isDark ? '#94A3B8' : '#64748B' },
    cardBackground: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    bottomSheet: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' },
    handleIndicator: { backgroundColor: isDark ? '#64748B' : '#CBD5E1' },
    inputWrapper: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
  };

  // 1. INACTIVITY DEBOUNCE (1.5 seconds)
  useEffect(() => {
    // Only auto-evaluate if there is a math operator AND the string currently ends in a number.
    if (amountStr && /[+\-*/]/.test(amountStr) && /[0-9]$/.test(amountStr)) {
      const timer = setTimeout(() => {
        const val = evaluateMath(amountStr);
        if (val > 0) setAmountStr(String(val.toFixed(2)));
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [amountStr]);

  // 2. KEYBOARD HIDE LISTENER
  useEffect(() => {
    const keyboardDidHideListener = Keyboard.addListener('keyboardDidHide', () => {
      // Evaluate main amount
      setAmountStr(prev => {
        if (!prev || !/[+\-*/]/.test(prev)) return prev;
        const val = evaluateMath(prev);
        return val > 0 ? String(val.toFixed(2)) : '';
      });

      // Evaluate multiple payers
      setMultiplePayers(prev => {
        let hasChanges = false;
        const next = { ...prev };
        Object.keys(next).forEach(k => {
          if (next[k] && /[+\-*/]/.test(next[k])) {
            const val = evaluateMath(next[k]);
            next[k] = val > 0 ? String(val.toFixed(2)) : '';
            hasChanges = true;
          }
        });
        return hasChanges ? next : prev;
      });

      // Evaluate exact splits
      setExactSplits(prev => {
        let hasChanges = false;
        const next = { ...prev };
        Object.keys(next).forEach(k => {
          if (next[k] && /[+\-*/]/.test(next[k])) {
            const val = evaluateMath(next[k]);
            next[k] = val > 0 ? String(val.toFixed(2)) : '';
            hasChanges = true;
          }
        });
        return hasChanges ? next : prev;
      });

      // Evaluate percent splits
      setPercentSplits(prev => {
        let hasChanges = false;
        const next = { ...prev };
        Object.keys(next).forEach(k => {
          if (next[k] && /[+\-*/]/.test(next[k])) {
            const val = evaluateMath(next[k]);
            next[k] = val > 0 ? String(val.toFixed(2)) : '';
            hasChanges = true;
          }
        });
        return hasChanges ? next : prev;
      });
    });

    return () => {
      keyboardDidHideListener.remove();
    };
  }, []);

  useEffect(() => {
    const initData = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        setMyId(user.id);
        
        fetch('https://open.er-api.com/v6/latest/USD')
          .then(res => res.ok ? res.json() : null)
          .then(data => { if (data?.rates) setCurrencies(Object.keys(data.rates)); })
          .catch(() => console.warn("Forex fallback active inside AddExpense context setup"));

        let loadedMembers: any[] = [];
        const initialMembers = route.params?.members;

        if (initialMembers && initialMembers.length > 0) {
          loadedMembers = initialMembers.map((m: any) => ({
            id: m.id || m.profiles?.id,
            name: m.name || m.profiles?.name
          }));
        } else if (groupId) {
          const { data } = await apiGetGroupDetails(groupId);
          if (data && data.members) {
            loadedMembers = data.members.map((m: any) => ({ id: m.profiles.id, name: m.profiles.name }));
          }
        } else if (friendId) {
          const { data: friendsData } = await apiGetFriends();
          const friend = friendsData?.friends?.find((f: any) => f.friend_id === friendId);
          loadedMembers = [
            { id: user.id, name: 'You' },
            { id: friendId, name: friend?.friend_name || 'Friend' }
          ];
        }

        setMembers(loadedMembers);

        if (editExpenseId) {
          if (typeof apiGetExpenseDetails !== 'function') {
            console.warn("apiGetExpenseDetails is missing");
            setFetchingEditData(false);
            return;
          }
          const { data, error } = await apiGetExpenseDetails(editExpenseId);
          if (error || !data?.success) throw new Error("Failed to load edit details");

          const exp = data.expense;
          setDescription(exp.description);
          setExpenseCurrency(exp.currency || displayCurrency);
          setAmountStr(String(convertAmount(exp.total_amount, exp.currency).toFixed(2)));
          setCategory(exp.category);
          setNotes(exp.notes || '');
          setReceiptUrl(exp.receipt_url || null);

          if (exp.payers && exp.payers.length === 1) {
            setPayerMode('SINGLE');
            setSinglePayerId(exp.payers[0].user_id);
          } else if (exp.payers) {
            setPayerMode('MULTIPLE');
            const mPayers: Record<string, string> = {};
            exp.payers.forEach((p: any) => mPayers[p.user_id] = String(convertAmount(p.amount_paid, exp.currency).toFixed(2)));
            setMultiplePayers(mPayers);
          }

          setSplitMode('EXACT');
          const eSplits: Record<string, string> = {};
          const involvedIds: string[] = [];
          
          exp.splits.forEach((s: any) => {
            if (Number(s.amount_owed) > 0) {
              eSplits[s.user_id] = String(convertAmount(s.amount_owed, exp.currency).toFixed(2));
              involvedIds.push(s.user_id);
            }
          });
          setExactSplits(eSplits);
          setInvolvedMemberIds(involvedIds);

          setFetchingEditData(false);
        } else {
          setSinglePayerId(user.id);
          setInvolvedMemberIds(loadedMembers.map((m: any) => m.id)); 
        }

      } catch (err) {
        console.error("Initialization error:", err);
        setFetchingEditData(false);
      }
    };
    initData();
  }, []); 

  const pickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.7,
      });

      if (!result.canceled && result.assets[0].uri) {
        setUploadingImage(true);
        const response = await fetch(result.assets[0].uri);
        const blob = await response.blob();
        const fileExt = result.assets[0].uri.split('.').pop() || 'jpg';
        const fileName = `receipt_${Date.now()}_${myId}.${fileExt}`;

        const { error: uploadError } = await supabase.storage.from('photos').upload(fileName, blob, { contentType: `image/${fileExt}` });
        if (uploadError) throw uploadError;

        const { data: signedUrlData, error: signError } = await supabase.storage.from('photos').createSignedUrl(fileName, 60 * 60 * 24 * 365);
        if (signError || !signedUrlData?.signedUrl) throw signError || new Error("Failed to generate signed URL");

        setReceiptUrl(signedUrlData.signedUrl);
      }
    } catch (err: any) {
      Alert.alert("Upload Failed", err.message || "Failed to upload the image.");
    } finally {
      setUploadingImage(false);
    }
  };

  const totalAmount = evaluateMath(amountStr);
  const activeMembers = members.filter(m => involvedMemberIds.includes(m.id));

  const handleAmountBlur = () => {
    if (!amountStr) return;
    const val = evaluateMath(amountStr);
    setAmountStr(val > 0 ? val.toFixed(2) : '');
  };

  const getPayerDisplayValue = (mId: string) => {
    if (multiplePayers[mId] !== undefined && multiplePayers[mId] !== '') return multiplePayers[mId];
    const emptyMembers = members.filter(m => multiplePayers[m.id] === undefined || multiplePayers[m.id] === '');
    if (emptyMembers.length === 1 && emptyMembers[0].id === mId) {
      const sum = members.reduce((s, m) => s + evaluateMath(multiplePayers[m.id]), 0);
      if (totalAmount > sum) return (totalAmount - sum).toFixed(2);
    }
    return '';
  };

  const getSplitDisplayValue = (mId: string) => {
    if (exactSplits[mId] !== undefined && exactSplits[mId] !== '') return exactSplits[mId];
    const emptyMembers = activeMembers.filter(m => exactSplits[m.id] === undefined || exactSplits[m.id] === '');
    if (emptyMembers.length === 1 && emptyMembers[0].id === mId) {
      const sum = activeMembers.reduce((s, m) => s + evaluateMath(exactSplits[m.id]), 0);
      if (totalAmount > sum) return (totalAmount - sum).toFixed(2);
    }
    return '';
  };

  const getPercentDisplayValue = (mId: string) => {
    if (percentSplits[mId] !== undefined && percentSplits[mId] !== '') return percentSplits[mId];
    const emptyMembers = activeMembers.filter(m => percentSplits[m.id] === undefined || percentSplits[m.id] === '');
    if (emptyMembers.length === 1 && emptyMembers[0].id === mId) {
      const sum = activeMembers.reduce((s, m) => s + evaluateMath(percentSplits[m.id]), 0);
      if (100 > sum) return (100 - sum).toFixed(0); 
    }
    return '';
  };

  const getCurrentPayerTotal = () => payerMode === 'SINGLE' ? totalAmount : members.reduce((sum, m) => sum + evaluateMath(getPayerDisplayValue(m.id)), 0);
  const getCurrentSplitTotal = () => {
    if (splitMode === 'EQUAL') return totalAmount;
    if (splitMode === 'EXACT') return activeMembers.reduce((sum, m) => sum + evaluateMath(getSplitDisplayValue(m.id)), 0);
    if (splitMode === 'PERCENT') return activeMembers.reduce((sum, m) => sum + evaluateMath(getPercentDisplayValue(m.id)), 0);
    return totalAmount; 
  };

  const getPayerSummaryText = () => payerMode === 'SINGLE' ? (singlePayerId === myId ? 'You' : members.find(m => m.id === singlePayerId)?.name || 'Someone') : 'Multiple People';
  const getSplitSummaryText = () => splitMode === 'EQUAL' ? 'Equally' : splitMode === 'EXACT' ? 'Unequally' : 'by Percentages';

  const handleSubmit = async () => {
    const finalTotalAmount = evaluateMath(amountStr);

    if (!description.trim() || finalTotalAmount <= 0) {
      return Alert.alert("Missing Details", "Please enter a valid description and amount.");
    }

    let finalPayers: any[] = [];
    let finalSplits: any[] = [];

    if (payerMode === 'SINGLE') {
      finalPayers.push({ user_id: singlePayerId, amount_paid: finalTotalAmount });
    } else {
      const cTotal = getCurrentPayerTotal();
      if (Math.abs(cTotal - finalTotalAmount) > 0.05) return Alert.alert("Math Error", `The total paid (${activeSymbol}${cTotal.toFixed(2)}) doesn't match the expense amount (${activeSymbol}${finalTotalAmount.toFixed(2)}).`);
      members.forEach(m => {
        const val = evaluateMath(getPayerDisplayValue(m.id));
        if (val > 0) finalPayers.push({ user_id: m.id, amount_paid: val });
      });
    }

    if (splitMode === 'EQUAL') {
      if (involvedMemberIds.length === 0) return Alert.alert("Error", "You must include at least one person in the split.");
      const splitAmount = finalTotalAmount / involvedMemberIds.length;
      members.forEach(m => {
        if (involvedMemberIds.includes(m.id)) {
          finalSplits.push({ user_id: m.id, amount_owed: Number(splitAmount.toFixed(2)) });
        } else {
          finalSplits.push({ user_id: m.id, amount_owed: 0 });
        }
      });
    } 
    else if (splitMode === 'EXACT') {
      const cTotal = getCurrentSplitTotal();
      if (Math.abs(cTotal - finalTotalAmount) > 0.05) return Alert.alert("Math Error", `Your splits (${activeSymbol}${cTotal.toFixed(2)}) don't match the expense amount (${activeSymbol}${finalTotalAmount.toFixed(2)}).`);
      members.forEach(m => {
        if (involvedMemberIds.includes(m.id)) {
          const val = evaluateMath(getSplitDisplayValue(m.id));
          finalSplits.push({ user_id: m.id, amount_owed: val });
        } else {
          finalSplits.push({ user_id: m.id, amount_owed: 0 });
        }
      });
    }
    else if (splitMode === 'PERCENT') {
      const cTotal = getCurrentSplitTotal();
      if (Math.abs(cTotal - 100) > 0.05) return Alert.alert("Math Error", `Your percentages (${cTotal}%) do not add up to 100%.`);
      members.forEach(m => {
        if (involvedMemberIds.includes(m.id)) {
          const percent = evaluateMath(getPercentDisplayValue(m.id));
          finalSplits.push({ user_id: m.id, amount_owed: Number(((percent / 100) * finalTotalAmount).toFixed(2)) });
        } else {
          finalSplits.push({ user_id: m.id, amount_owed: 0 });
        }
      });
    }

    const paidSum = finalPayers.reduce((acc, p) => acc + p.amount_paid, 0);
    const splitSum = finalSplits.reduce((acc, s) => acc + s.amount_owed, 0);

    const paidDiff = Number((finalTotalAmount - paidSum).toFixed(2));
    if (paidDiff !== 0 && Math.abs(paidDiff) <= 0.10 && finalPayers.length > 0) {
        finalPayers[0].amount_paid = Number((finalPayers[0].amount_paid + paidDiff).toFixed(2));
    }

    const splitDiff = Number((finalTotalAmount - splitSum).toFixed(2));
    if (splitDiff !== 0 && Math.abs(splitDiff) <= 0.10) {
        const firstInvolved = finalSplits.find(s => s.amount_owed > 0) || finalSplits[0];
        if (firstInvolved) {
            firstInvolved.amount_owed = Number((firstInvolved.amount_owed + splitDiff).toFixed(2));
        }
    }

    setLoading(true);
    
    const payload = {
      group_id: groupId,
      description: description.trim(),
      total_amount: finalTotalAmount,
      currency: expenseCurrency, 
      category,
      notes: notes.trim(),
      receipt_url: receiptUrl,
      payers: finalPayers,
      splits: finalSplits
    };

    try {
      if (editExpenseId) {
        if (typeof apiEditExpense !== 'function') throw new Error("apiEditExpense is missing in services/api.ts");
        
        const { data, error } = await apiEditExpense({ expense_id: editExpenseId, ...payload });
        
        if (error || !data?.success) {
          Alert.alert("Error", error?.message || (typeof error === 'string' ? error : "Failed to update expense."));
        } else {
          if (typeof apiSendPushNotification === 'function') {
            apiSendPushNotification({ type: 'expense_edited', expense_id: editExpenseId, group_id: groupId });
          }
          navigation.goBack();
        }
      } else {
        if (typeof apiAddExpense !== 'function') throw new Error("apiAddExpense is missing in services/api.ts");
        
        const { data, error } = await apiAddExpense(payload);
        
        if (error || !data?.success) {
          Alert.alert("Error", error?.message || (typeof error === 'string' ? error : "Failed to add expense."));
        } else {
          const newExpenseId = data?.expense_id || data?.id || data?.data?.id;
          if (newExpenseId && typeof apiSendPushNotification === 'function') {
            apiSendPushNotification({ type: 'expense_added', expense_id: newExpenseId, group_id: groupId });
          }
          navigation.goBack();
        }
      }
    } catch (err: any) {
      console.error("[AddExpenseScreen] Crash during submit:", err);
      Alert.alert("Submission Error", err.message || "An unexpected error occurred while saving.");
    } finally {
      setLoading(false);
    }
  };

  const renderBackdrop = useCallback((props: any) => (
    <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} pressBehavior="close" />
  ), []);

  const filteredCurrencies = useMemo(() => {
    return currencies.filter(c => c.toLowerCase().includes(currencySearch.toLowerCase()));
  }, [currencies, currencySearch]);

  const renderCurrencyItem = useCallback(({ item: c }: { item: string }) => {
    const isSelected = expenseCurrency === c;
    const itemSymbol = CURRENCY_MAP[c] || `${c} `;
    return (
      <TouchableOpacity 
        style={[styles.memberRow, themeStyles.cardBackground, isSelected && { borderColor: '#10B981', borderWidth: 2 }]}
        onPress={() => { setExpenseCurrency(c); currencySheetRef.current?.dismiss(); }}
      >
        <Text style={[styles.rowText, themeStyles.textPrimary, isSelected && { fontWeight: '700' }]} allowFontScaling={false}>
          {c} ({itemSymbol.trim()})
        </Text>
        {isSelected ? <CheckCircle2 size={24} color="#10B981" /> : <Circle size={24} color="#94A3B8" />}
      </TouchableOpacity>
    );
  }, [expenseCurrency, isDark]);

  const renderCurrencyHeader = () => (
    <View style={{ paddingBottom: 16 }}>
      <Text style={[styles.sheetTitle, themeStyles.textPrimary]} allowFontScaling={false}>Select Transaction Currency</Text>
      <View style={[styles.currencySearchWrapper, themeStyles.inputWrapper]}>
        <Search size={20} color="#94A3B8" style={{ marginRight: 12 }} />
        <TextInput 
          style={[styles.currencySearchInput, { color: isDark ? '#F8FAFC' : '#0F172A' }]}
          placeholder="Search..."
          placeholderTextColor="#64748B"
          value={currencySearch}
          onChangeText={setCurrencySearch}
          autoCapitalize="characters"
          autoCorrect={false}
        />
      </View>
    </View>
  );

  if (fetchingEditData) return <View style={[styles.container, themeStyles.container, { justifyContent: 'center', alignItems: 'center' }]}><ActivityIndicator size="large" color="#10B981" /></View>;

  return (
    <SafeAreaView style={[styles.container, themeStyles.container]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <ArrowLeft size={24} color={isDark ? '#F8FAFC' : '#0F172A'} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, themeStyles.textPrimary]} allowFontScaling={false}>{editExpenseId ? "Edit Expense" : "Add Expense"}</Text>
          <TouchableOpacity onPress={handleSubmit} disabled={loading || uploadingImage}>
            {loading ? <ActivityIndicator color="#10B981" /> : <Check size={28} color={(loading || uploadingImage) ? "#94A3B8" : "#10B981"} />}
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.formContainer}>
            <TextInput style={[styles.descInput, themeStyles.textPrimary]} placeholder="What was this for?" placeholderTextColor="#64748B" value={description} onChangeText={setDescription} />
            
            <View style={styles.amountWrapper}>
              <TouchableOpacity style={[styles.currencyPickerButton, themeStyles.cardBackground]} onPress={() => currencySheetRef.current?.present()}>
                <Text style={[styles.currencyPickerText, themeStyles.textPrimary]}>{expenseCurrency}</Text>
                <ChevronDown size={14} color="#10B981" style={{ marginLeft: 4 }} />
              </TouchableOpacity>
              
              <TextInput 
                style={[styles.amountInput, themeStyles.textPrimary]} 
                placeholder="0.00" 
                placeholderTextColor="#64748B" 
                keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'} 
                value={amountStr} 
                onChangeText={(val) => {
                  const mathOnly = val.replace(/[^0-9+\-*/.]/g, '');
                  setAmountStr(mathOnly);
                }} 
                onBlur={handleAmountBlur}
                onSubmitEditing={handleAmountBlur}
                numberOfLines={1}
              />
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll} contentContainerStyle={styles.categoryScrollContent} keyboardShouldPersistTaps="handled">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const isSelected = category === cat.name;
                return (
                  <TouchableOpacity key={cat.name} activeOpacity={0.7} style={[styles.catBadge, isSelected ? { backgroundColor: '#10B981', borderColor: '#10B981' } : themeStyles.cardBackground]} onPress={() => setCategory(cat.name)}>
                    <Icon size={16} color={isSelected ? '#FFF' : '#64748B'} />
                    <Text style={[styles.catText, { color: isSelected ? '#FFF' : '#64748B' }]} allowFontScaling={false}>{cat.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.extrasRow}>
              <TouchableOpacity style={[styles.extraPill, themeStyles.cardBackground, notes.length > 0 && { borderColor: '#10B981' }]} onPress={() => notesSheetRef.current?.present()}>
                <StickyNote size={18} color={notes.length > 0 ? "#10B981" : "#94A3B8"} />
                <Text style={[styles.extraPillText, themeStyles.textPrimary, notes.length > 0 && { color: '#10B981' }]} allowFontScaling={false}>
                  {notes.length > 0 ? 'Edit Notes' : 'Add Notes'}
                </Text>
              </TouchableOpacity>
              
              {!receiptUrl && (
                <TouchableOpacity style={[styles.extraPill, themeStyles.cardBackground]} onPress={pickImage} disabled={uploadingImage}>
                  {uploadingImage ? <ActivityIndicator size="small" color="#10B981" /> : <><Camera size={18} color="#94A3B8" /><Text style={[styles.extraPillText, themeStyles.textPrimary]} allowFontScaling={false}>Add Receipt</Text></>}
                </TouchableOpacity>
              )}
            </View>

            {receiptUrl && (
              <View style={styles.imagePickerContainer}>
                <View style={styles.receiptPreviewWrapper}>
                  <Image source={{ uri: receiptUrl }} style={styles.receiptPreview} />
                  <TouchableOpacity style={styles.removeReceiptBtn} onPress={() => setReceiptUrl(null)}><X size={16} color="#FFF" /></TouchableOpacity>
                </View>
              </View>
            )}

            <View style={styles.actionPillsContainer}>
              <View style={styles.pillRow}>
                <Text style={[styles.pillLabel, themeStyles.textSecondary]} allowFontScaling={false}>Paid by</Text>
                <TouchableOpacity style={[styles.actionPill, themeStyles.cardBackground]} onPress={() => payerSheetRef.current?.present()}>
                  <Text style={styles.actionPillText} allowFontScaling={false}>{getPayerSummaryText()}</Text>
                  <ChevronDown size={16} color="#10B981" />
                </TouchableOpacity>
              </View>

              {groupId && (
                <View style={styles.pillRow}>
                  <Text style={[styles.pillLabel, themeStyles.textSecondary]} allowFontScaling={false}>For</Text>
                  <TouchableOpacity style={[styles.actionPill, themeStyles.cardBackground]} onPress={() => involvedSheetRef.current?.present()}>
                    <Text style={styles.actionPillText} allowFontScaling={false}>
                      {involvedMemberIds.length === members.length ? 'Everyone' : `${involvedMemberIds.length} people`}
                    </Text>
                    <ChevronDown size={16} color="#10B981" />
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.pillRow}>
                <Text style={[styles.pillLabel, themeStyles.textSecondary]} allowFontScaling={false}>Split</Text>
                <TouchableOpacity style={[styles.actionPill, themeStyles.cardBackground]} onPress={() => splitSheetRef.current?.present()}>
                  <Text style={styles.actionPillText} allowFontScaling={false}>{getSplitSummaryText()}</Text>
                  <ChevronDown size={16} color="#10B981" />
                </TouchableOpacity>
              </View>
            </View>

          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* NOTES BOTTOM SHEET */}
      <BottomSheetModal ref={notesSheetRef} index={0} snapPoints={notesSnapPoints} enableDynamicSizing={false} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} keyboardBehavior="extend" keyboardBlurBehavior="restore">
        <BottomSheetView style={styles.sheetHeader}>
          <Text style={[styles.sheetTitle, themeStyles.textPrimary]} allowFontScaling={false}>Expense Notes</Text>
        </BottomSheetView>
        <BottomSheetScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent} keyboardShouldPersistTaps="handled">
          <View style={[styles.notesContainerModal, themeStyles.cardBackground]}>
            <BottomSheetTextInput
              style={[styles.notesInputModal, themeStyles.textPrimary]}
              placeholder="Type your notes here..."
              placeholderTextColor="#64748B"
              multiline
              value={notes}
              onChangeText={setNotes}
            />
          </View>
        </BottomSheetScrollView>
      </BottomSheetModal>

      {/* CURRENCY SELECTOR SHEET */}
      <BottomSheetModal ref={currencySheetRef} index={0} snapPoints={currencySnapPoints} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} keyboardBehavior="extend">
        <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 12 }}>
          <BottomSheetFlatList
            data={filteredCurrencies}
            keyExtractor={(item) => item}
            renderItem={renderCurrencyItem}
            ListHeaderComponent={renderCurrencyHeader}
            contentContainerStyle={{ paddingBottom: 40 }}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={15}
            maxToRenderPerBatch={20}
            windowSize={5}
            showsVerticalScrollIndicator={false}
          />
        </View>
      </BottomSheetModal>

      {/* WHO PAID BOTTOM SHEET */}
      <BottomSheetModal ref={payerSheetRef} index={0} snapPoints={snapPoints} enableDynamicSizing={false} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} keyboardBehavior="extend" keyboardBlurBehavior="restore">
        <BottomSheetView style={styles.sheetContainer}>
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, themeStyles.textPrimary]} allowFontScaling={false}>Who Paid?</Text>
            <View style={styles.tabRow}>
              {['SINGLE', 'MULTIPLE'].map((mode) => (
                <TouchableOpacity key={mode} style={[styles.tabBtn, payerMode === mode ? { backgroundColor: '#10B981' } : themeStyles.cardBackground]} onPress={() => setPayerMode(mode as PayerMode)}>
                  <Text style={{ color: payerMode === mode ? '#FFF' : '#64748B', fontWeight: '600' }} allowFontScaling={false}>{mode === 'SINGLE' ? 'One Person' : 'Multiple People'}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {payerMode === 'MULTIPLE' && (
              <Text style={[styles.remainingText, { color: (totalAmount - getCurrentPayerTotal()) === 0 ? '#10B981' : '#EF4444' }]} allowFontScaling={false}>
                {activeSymbol}{Math.abs(totalAmount - getCurrentPayerTotal()).toFixed(2)} left of {activeSymbol}{totalAmount.toFixed(2)}
              </Text>
            )}
          </View>
          <BottomSheetScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent} keyboardShouldPersistTaps="handled">
            {members.map((m) => (
              <View key={m.id} style={[styles.memberRow, themeStyles.cardBackground]}>
                <View style={styles.memberInfo}>
                  <View style={styles.memberAvatar}><Text style={styles.avatarText}>{m.name.charAt(0)}</Text></View>
                  <Text style={[styles.memberName, themeStyles.textPrimary]} allowFontScaling={false}>{m.name}</Text>
                </View>
                {payerMode === 'SINGLE' ? (
                  <TouchableOpacity style={[styles.radioCircle, singlePayerId === m.id && styles.radioActive]} onPress={() => setSinglePayerId(m.id)}>
                    {singlePayerId === m.id && <View style={styles.radioInner} />}
                  </TouchableOpacity>
                ) : (
                  <View style={styles.inputFlex}>
                    <Text style={themeStyles.textSecondary}>{activeSymbol}</Text>
                    <BottomSheetTextInput 
                      style={[styles.numberInput, themeStyles.textPrimary]} 
                      placeholder="0.00" 
                      placeholderTextColor="#64748B" 
                      keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                      value={multiplePayers[m.id] !== undefined ? multiplePayers[m.id] : getPayerDisplayValue(m.id)} 
                      onChangeText={(val) => {
                        const mathOnly = val.replace(/[^0-9+\-*/.]/g, '');
                        setMultiplePayers(prev => ({...prev, [m.id]: mathOnly}));
                      }} 
                      onBlur={() => {
                        if (multiplePayers[m.id]) {
                          const val = evaluateMath(multiplePayers[m.id]);
                          setMultiplePayers(prev => ({...prev, [m.id]: val > 0 ? String(val.toFixed(2)) : ''}));
                        }
                      }}
                    />
                  </View>
                )}
              </View>
            ))}
          </BottomSheetScrollView>
        </BottomSheetView>
      </BottomSheetModal>

      {/* WHO IS INVOLVED BOTTOM SHEET */}
      <BottomSheetModal ref={involvedSheetRef} index={0} snapPoints={snapPoints} enableDynamicSizing={false} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator}>
        <BottomSheetView style={styles.sheetContainer}>
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, themeStyles.textPrimary]} allowFontScaling={false}>Who is involved?</Text>
            <Text style={[themeStyles.textSecondary, { textAlign: 'center', marginBottom: 16 }]} allowFontScaling={false}>Uncheck anyone who should not pay for this expense.</Text>
          </View>
          <BottomSheetScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent} keyboardShouldPersistTaps="handled">
            {members.map((m) => {
              const isIncluded = involvedMemberIds.includes(m.id);
              return (
                <TouchableOpacity key={m.id} style={[styles.memberRow, themeStyles.cardBackground]} onPress={() => {
                  if (isIncluded) setInvolvedMemberIds(prev => prev.filter(id => id !== m.id));
                  else setInvolvedMemberIds(prev => [...prev, m.id]);
                }}>
                  <View style={styles.memberInfo}>
                    <View style={styles.memberAvatar}><Text style={styles.avatarText}>{m.name.charAt(0)}</Text></View>
                    <Text style={[styles.memberName, themeStyles.textPrimary]} allowFontScaling={false}>{m.name}</Text>
                  </View>
                  {isIncluded ? <CheckCircle2 size={24} color="#10B981" /> : <Circle size={24} color="#94A3B8" />}
                </TouchableOpacity>
              )
            })}
          </BottomSheetScrollView>
        </BottomSheetView>
      </BottomSheetModal>

      {/* HOW TO SPLIT BOTTOM SHEET */}
      <BottomSheetModal ref={splitSheetRef} index={0} snapPoints={snapPoints} enableDynamicSizing={false} backdropComponent={renderBackdrop} backgroundStyle={themeStyles.bottomSheet} handleIndicatorStyle={themeStyles.handleIndicator} keyboardBehavior="extend" keyboardBlurBehavior="restore">
        <BottomSheetView style={styles.sheetContainer}>
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, themeStyles.textPrimary]} allowFontScaling={false}>Adjust Split</Text>
            <View style={styles.tabRow}>
              {['EQUAL', 'EXACT', 'PERCENT'].map((mode) => (
                <TouchableOpacity key={mode} style={[styles.tabBtn, splitMode === mode ? { backgroundColor: '#10B981' } : themeStyles.cardBackground]} onPress={() => setSplitMode(mode as SplitMode)}>
                  <Text style={{ color: splitMode === mode ? '#FFF' : '#64748B', fontWeight: '600' }} allowFontScaling={false}>{mode === 'EQUAL' ? '=' : mode === 'EXACT' ? '1.23' : '%'}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {splitMode !== 'EQUAL' && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={[styles.remainingText, { marginBottom: 0, color: (splitMode === 'EXACT' ? totalAmount : 100) - getCurrentSplitTotal() === 0 ? '#10B981' : '#EF4444' }]} allowFontScaling={false}>
                  {splitMode === 'EXACT' ? activeSymbol : ''}{Math.abs((splitMode === 'EXACT' ? totalAmount : 100) - getCurrentSplitTotal()).toFixed(2)}{splitMode === 'PERCENT' ? '%' : ''} left
                </Text>
              </View>
            )}
          </View>
          <BottomSheetScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent} keyboardShouldPersistTaps="handled">
            {activeMembers.map((m) => {
              const equalDisplayAmount = (totalAmount / activeMembers.length).toFixed(2);
              return (
                <View key={m.id} style={[styles.memberRow, themeStyles.cardBackground]}>
                  <View style={styles.memberInfo}>
                    <View style={styles.memberAvatar}><Text style={styles.avatarText}>{m.name.charAt(0)}</Text></View>
                    <Text style={[styles.memberName, themeStyles.textPrimary]} allowFontScaling={false}>{m.name}</Text>
                  </View>
                  {splitMode === 'EQUAL' ? (
                    <View style={styles.inputFlex}>
                      <Text style={[themeStyles.textPrimary, { fontWeight: '700', fontSize: 18 }]} allowFontScaling={false}>{activeSymbol}{equalDisplayAmount}</Text>
                    </View>
                  ) : (
                    <View style={styles.inputFlex}>
                      <Text style={themeStyles.textSecondary}>{splitMode === 'EXACT' ? activeSymbol : ''}</Text>
                      <BottomSheetTextInput 
                        style={[styles.numberInput, themeStyles.textPrimary]} 
                        placeholder="0" 
                        placeholderTextColor="#64748B" 
                        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                        value={splitMode === 'EXACT' ? (exactSplits[m.id] !== undefined ? exactSplits[m.id] : getSplitDisplayValue(m.id)) : (percentSplits[m.id] !== undefined ? percentSplits[m.id] : getPercentDisplayValue(m.id))} 
                        onChangeText={(val) => {
                          const mathOnly = val.replace(/[^0-9+\-*/.]/g, '');
                          if (splitMode === 'EXACT') setExactSplits(prev => ({...prev, [m.id]: mathOnly}));
                          if (splitMode === 'PERCENT') setPercentSplits(prev => ({...prev, [m.id]: mathOnly}));
                        }}
                        onBlur={() => {
                          if (splitMode === 'EXACT' && exactSplits[m.id]) {
                            const val = evaluateMath(exactSplits[m.id]);
                            setExactSplits(prev => ({...prev, [m.id]: val > 0 ? String(val.toFixed(2)) : ''}));
                          }
                          if (splitMode === 'PERCENT' && percentSplits[m.id]) {
                            const val = evaluateMath(percentSplits[m.id]);
                            setPercentSplits(prev => ({...prev, [m.id]: val > 0 ? String(val.toFixed(2)) : ''}));
                          }
                        }}
                      />
                      <Text style={themeStyles.textSecondary}>{splitMode === 'PERCENT' ? '%' : ''}</Text>
                    </View>
                  )}
                </View>
              )
            })}
          </BottomSheetScrollView>
        </BottomSheetView>
      </BottomSheetModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
  backButton: { padding: 8, marginLeft: -8 },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  formContainer: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 40 },
  descInput: { fontSize: 24, fontWeight: '600', marginBottom: 16, textAlign: 'center' },
  amountWrapper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 32, gap: 16 },
  currencyPickerButton: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, borderWidth: 1, height: 50, marginRight: 8 },
  currencyPickerText: { fontSize: 16, fontWeight: '700' },
  amountInput: { fontSize: 44, fontWeight: '800', minWidth: 120, flexShrink: 1 },
  categoryScroll: { marginBottom: 24, maxHeight: 60 },
  categoryScrollContent: { paddingRight: 24, alignItems: 'center' },
  catBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, borderWidth: 1, marginRight: 12 },
  catText: { marginLeft: 8, fontWeight: '600', fontSize: 14 },
  extrasRow: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginBottom: 24 },
  extraPill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 20, borderWidth: 1 },
  extraPillText: { fontWeight: '600', fontSize: 15, marginLeft: 8 },
  notesContainerModal: { borderRadius: 16, borderWidth: 1, height: 200, padding: 16 },
  notesInputModal: { flex: 1, fontSize: 18, textAlignVertical: 'top' },
  imagePickerContainer: { alignItems: 'center', marginBottom: 24 },
  receiptPreviewWrapper: { position: 'relative' },
  receiptPreview: { width: 100, height: 100, borderRadius: 12, borderWidth: 1, borderColor: '#CBD5E1' },
  removeReceiptBtn: { position: 'absolute', top: -8, right: -8, backgroundColor: '#EF4444', borderRadius: 12, width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  actionPillsContainer: { flexDirection: 'column', alignItems: 'center', gap: 12, marginTop: 8 },
  pillRow: { flexDirection: 'row', alignItems: 'center', width: '100%', justifyContent: 'center', gap: 12 },
  pillLabel: { fontSize: 16, width: 60, textAlign: 'right' },
  actionPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderRadius: 20, borderWidth: 1, minWidth: 180 },
  actionPillText: { color: '#10B981', fontWeight: '700', fontSize: 16, marginRight: 8 },
  sheetContainer: { flex: 1 },
  sheetHeader: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 8 },
  sheetTitle: { fontSize: 20, fontWeight: '700', marginBottom: 16, textAlign: 'center' },
  currencySearchWrapper: { flexDirection: 'row', alignItems: 'center', height: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, marginBottom: 8 },
  currencySearchInput: { flex: 1, fontSize: 16, height: '100%' },
  tabRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 12, borderWidth: 1 },
  remainingText: { fontWeight: '700', fontSize: 16 },
  sheetScroll: { flex: 1 },
  sheetScrollContent: { paddingHorizontal: 24, paddingBottom: 40 },
  memberRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  memberInfo: { flexDirection: 'row', alignItems: 'center' },
  memberAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#3B82F6', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  avatarText: { color: '#FFF', fontWeight: '700', fontSize: 16 },
  memberName: { fontSize: 16, fontWeight: '600' },
  rowText: { fontSize: 16, fontWeight: '500' },
  inputFlex: { flexDirection: 'row', alignItems: 'center' },
  numberInput: { fontSize: 18, fontWeight: '700', minWidth: 60, textAlign: 'right', marginHorizontal: 4, flexShrink: 1 },
  radioCircle: { height: 24, width: 24, borderRadius: 12, borderWidth: 2, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: '#10B981' },
  radioInner: { height: 12, width: 12, borderRadius: 6, backgroundColor: '#10B981' },
});