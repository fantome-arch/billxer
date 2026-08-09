import React, { useState, useContext, useEffect } from 'react';
import { 
  View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, 
  KeyboardAvoidingView, Platform, Alert, ScrollView, Image
} from 'react-native';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { Mail, KeyRound, ArrowRight, Sun, Moon, Monitor, Lock, User } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { supabase } from '../supabase';
import { ThemeContext } from '../ThemeContext';

const GoogleIcon = () => (
  <Svg width="20" height="20" viewBox="0 0 24 24" style={{ marginRight: 12 }}>
    <Path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
    <Path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
    <Path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05" />
    <Path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335" />
  </Svg>
);

type AuthMode = 'login' | 'signup' | 'forgot';

export default function AuthScreen() {
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  
  const { themeMode, setThemeMode, isDark } = useContext(ThemeContext);

  useEffect(() => {
    GoogleSignin.configure({
      webClientId: '149460639184-folna1sc2er2sicme4em6aknkvr3f62r.apps.googleusercontent.com', 
      scopes: ['profile', 'email'],
    });
  }, []);

  const toggleTheme = () => {
    if (themeMode === 'system') setThemeMode('light');
    else if (themeMode === 'light') setThemeMode('dark');
    else setThemeMode('system');
  };

  const themeStyles = {
    container: { backgroundColor: isDark ? '#0F172A' : '#F8FAFC' },
    title: { color: isDark ? '#F8FAFC' : '#0F172A' },
    subtitle: { color: isDark ? '#94A3B8' : '#64748B' },
    inputWrapper: { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? '#334155' : '#E2E8F0' },
    input: { color: isDark ? '#F8FAFC' : '#0F172A' },
    dividerLine: { backgroundColor: isDark ? '#334155' : '#E2E8F0' },
    dividerText: { color: isDark ? '#64748B' : '#94A3B8' },
    googleButton: { backgroundColor: isDark ? '#FFFFFF' : '#F1F5F9', borderWidth: isDark ? 0 : 1, borderColor: '#E2E8F0' },
    googleButtonText: { color: '#0F172A' },
    resetButtonText: { color: isDark ? '#94A3B8' : '#64748B' },
    toggleButton: { backgroundColor: isDark ? '#1E293B' : '#E2E8F0', borderColor: isDark ? '#334155' : '#CBD5E1' },
    toggleText: { color: isDark ? '#94A3B8' : '#475569' },
    switchModeText: { color: isDark ? '#94A3B8' : '#475569' },
    switchModeLink: { color: '#10B981' }
  };

  const validatePassword = (pass: string) => {
    if (pass.length < 8) {
      Alert.alert('Weak Password', 'Password must be at least 8 characters long.');
      return false;
    }
    if (!/[A-Za-z]/.test(pass) || !/\d/.test(pass)) {
      Alert.alert('Weak Password', 'Password must contain at least one letter and one number.');
      return false;
    }
    return true;
  };

  const handleAuthAction = async () => {
    if (!email.includes('@')) return Alert.alert('Invalid Email', 'Please enter a valid email address.');
    setLoading(true);

    if (authMode === 'signup') {
      if (!fullName.trim()) { setLoading(false); return Alert.alert('Missing Name', 'Please enter your full name.'); }
      if (!validatePassword(password)) { setLoading(false); return; }
      if (password !== confirmPassword) { setLoading(false); return Alert.alert('Password Mismatch', 'Your passwords do not match.'); }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(), 
        password: password, 
        options: { data: { full_name: fullName.trim() } }
      });
      
      if (error) {
        Alert.alert('Sign Up Failed', error.message);
      } else if (data?.user?.identities && data.user.identities.length === 0) {
        // The sneaky Supabase empty identity array! This means the email is already in use.
        Alert.alert(
          'Account Already Exists', 
          'This email is already connected to an account (possibly via Google). Please log in instead.'
        );
        setAuthMode('login'); // Smoothly transition them to the login screen
        setPassword(''); 
      } else { 
        setIsOtpSent(true); 
        Alert.alert('Account Created!', 'Check your email for the 6-digit confirmation code.'); 
      }
    } 
    else if (authMode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: password });
      if (error) Alert.alert('Login Failed', error.message);
    } 
    else if (authMode === 'forgot') {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
      if (error) Alert.alert('Reset Error', error.message);
      else { setIsOtpSent(true); Alert.alert('Reset Code Sent', 'Check your email for the 6-digit password reset code.'); }
    }
    setLoading(false);
  };

  const verifyOtpAction = async () => {
    if (otp.length !== 6) return Alert.alert('Invalid Code', 'Please enter the 6-digit verification code.');
    setLoading(true);

    if (authMode === 'signup') {
      const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: otp, type: 'signup' });
      if (error) Alert.alert('Verification Failed', error.message);
    } 
    else if (authMode === 'forgot') {
      if (!validatePassword(password)) { setLoading(false); return; }
      const { error: verifyError } = await supabase.auth.verifyOtp({ email: email.trim(), token: otp, type: 'recovery' });
      if (verifyError) Alert.alert('Verification Failed', verifyError.message);
      else {
        const { error: updateError } = await supabase.auth.updateUser({ password: password });
        if (updateError) Alert.alert('Update Failed', updateError.message);
        else Alert.alert('Success', 'Your password has been reset successfully!');
      }
    }
    setLoading(false);
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    try {
      await GoogleSignin.hasPlayServices();
      const userInfo = await GoogleSignin.signIn();
      const idToken = userInfo.data?.idToken || userInfo.idToken;
      if (!idToken) throw new Error('No ID token was returned by Google.');
      const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
      if (error) throw error;
    } catch (error: any) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) {
      } else if (error.code === statusCodes.IN_PROGRESS) {
      } else if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        Alert.alert('Google Play Services Not Available');
      } else {
        Alert.alert('Google Sign-In Error', error.message);
      }
    } finally {
      setLoading(false); 
    }
  };

  const getPrimaryButtonText = () => {
    if (isOtpSent) return authMode === 'signup' ? 'Verify Account' : 'Set New Password';
    if (authMode === 'login') return 'Log In';
    if (authMode === 'signup') return 'Sign Up';
    return 'Send Reset Code';
  };

  const shouldShowPasswordInput = () => {
    if (authMode === 'login' || authMode === 'signup') return !isOtpSent;
    if (authMode === 'forgot') return isOtpSent; 
    return false;
  };

  return (
    <KeyboardAvoidingView 
      style={[styles.container, themeStyles.container]} 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
    >
      <View style={styles.topBar}>
        <TouchableOpacity style={[styles.toggleButton, themeStyles.toggleButton]} onPress={toggleTheme} activeOpacity={0.8}>
          {themeMode === 'system' && <Monitor size={16} color={isDark ? '#94A3B8' : '#475569'} />}
          {themeMode === 'light' && <Sun size={16} color="#F59E0B" />}
          {themeMode === 'dark' && <Moon size={16} color="#6366F1" />}
          <Text style={[styles.toggleText, themeStyles.toggleText]} allowFontScaling={false}>{themeMode.charAt(0).toUpperCase() + themeMode.slice(1)}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContainer} bounces={false} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.innerContainer}>
          <Animated.View entering={FadeInDown.duration(800)} style={styles.headerContainer}>
            <Image source={require('../assets/logo-transparent.png')} style={styles.appIcon} resizeMode="contain" />
            <Text style={[styles.title, themeStyles.title]} adjustsFontSizeToFit numberOfLines={1}>Billxer</Text>
            <Text style={[styles.subtitle, themeStyles.subtitle]} adjustsFontSizeToFit numberOfLines={1}>
              {authMode === 'forgot' && !isOtpSent ? 'Reset your password.' : 'Settle up without the stress.'}
            </Text>
          </Animated.View>

          <Animated.View entering={FadeInUp.duration(800).delay(200)} style={styles.formContainer}>
            {authMode === 'signup' && !isOtpSent && (
              <Animated.View entering={FadeInDown.duration(400)}>
                <View style={[styles.inputWrapper, themeStyles.inputWrapper]}>
                  <User color="#94A3B8" size={20} style={styles.inputIcon} />
                  <TextInput style={[styles.input, themeStyles.input]} placeholder="Full Name" placeholderTextColor="#64748B" value={fullName} onChangeText={setFullName} autoCapitalize="words" editable={!isOtpSent} />
                </View>
              </Animated.View>
            )}

            {!(authMode === 'signup' && isOtpSent) && (
              <View style={[styles.inputWrapper, themeStyles.inputWrapper]}>
                <Mail color="#94A3B8" size={20} style={styles.inputIcon} />
                <TextInput style={[styles.input, themeStyles.input]} placeholder="Email address" placeholderTextColor="#64748B" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" editable={!isOtpSent} />
              </View>
            )}

            {isOtpSent && (
              <Animated.View entering={FadeInDown.duration(400)}>
                <View style={[styles.inputWrapper, themeStyles.inputWrapper]}>
                  <KeyRound color="#94A3B8" size={20} style={styles.inputIcon} />
                  <TextInput style={[styles.input, themeStyles.input]} placeholder="6-Digit Code" placeholderTextColor="#64748B" value={otp} onChangeText={setOtp} keyboardType="number-pad" maxLength={6} />
                </View>
              </Animated.View>
            )}

            {shouldShowPasswordInput() && (
              <Animated.View entering={FadeInDown.duration(400)}>
                <View style={[styles.inputWrapper, themeStyles.inputWrapper]}>
                  <Lock color="#94A3B8" size={20} style={styles.inputIcon} />
                  <TextInput style={[styles.input, themeStyles.input]} placeholder={authMode === 'forgot' ? "New Password" : "Password"} placeholderTextColor="#64748B" value={password} onChangeText={setPassword} secureTextEntry />
                </View>
              </Animated.View>
            )}

            {authMode === 'signup' && !isOtpSent && (
              <Animated.View entering={FadeInDown.duration(400)}>
                <View style={[styles.inputWrapper, themeStyles.inputWrapper]}>
                  <Lock color="#94A3B8" size={20} style={styles.inputIcon} />
                  <TextInput style={[styles.input, themeStyles.input]} placeholder="Confirm Password" placeholderTextColor="#64748B" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry />
                </View>
              </Animated.View>
            )}

            {authMode === 'login' && !isOtpSent && (
              <View style={styles.forgotPasswordContainer}>
                <TouchableOpacity onPress={() => setAuthMode('forgot')}>
                  <Text style={[themeStyles.switchModeText, { fontWeight: '600' }]} allowFontScaling={false}>Forgot Password?</Text>
                </TouchableOpacity>
              </View>
            )}

            <TouchableOpacity style={styles.primaryButton} onPress={isOtpSent ? verifyOtpAction : handleAuthAction} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFFFFF" /> : <><Text style={styles.primaryButtonText} allowFontScaling={false}>{getPrimaryButtonText()}</Text><ArrowRight color="#FFFFFF" size={20} /></>}
            </TouchableOpacity>

            {!isOtpSent && authMode !== 'forgot' && (
              <TouchableOpacity style={styles.switchModeButton} onPress={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}>
                <Text style={[styles.switchModeText, themeStyles.switchModeText]} allowFontScaling={false}>
                  {authMode === 'signup' ? "Already have an account? " : "Don't have an account? "}
                  <Text style={themeStyles.switchModeLink}>{authMode === 'signup' ? "Log In" : "Sign Up"}</Text>
                </Text>
              </TouchableOpacity>
            )}

            {!isOtpSent && authMode === 'forgot' && (
              <TouchableOpacity style={styles.switchModeButton} onPress={() => setAuthMode('login')}>
                <Text style={[styles.switchModeText, themeStyles.switchModeText]} allowFontScaling={false}>
                  Remember your password? <Text style={themeStyles.switchModeLink}>Log In</Text>
                </Text>
              </TouchableOpacity>
            )}

            {!isOtpSent && authMode !== 'forgot' && (
              <View style={styles.dividerContainer}>
                <View style={[styles.dividerLine, themeStyles.dividerLine]} />
                <Text style={[styles.dividerText, themeStyles.dividerText]} allowFontScaling={false}>OR</Text>
                <View style={[styles.dividerLine, themeStyles.dividerLine]} />
              </View>
            )}

            {!isOtpSent && authMode !== 'forgot' && (
              <TouchableOpacity style={[styles.googleButton, themeStyles.googleButton]} onPress={handleGoogleSignIn}>
                <GoogleIcon />
                <Text style={[styles.googleButtonText, themeStyles.googleButtonText]} allowFontScaling={false}>Continue with Google</Text>
              </TouchableOpacity>
            )}

            {isOtpSent && (
              <TouchableOpacity style={styles.resetButton} onPress={() => { setIsOtpSent(false); setOtp(''); if (authMode === 'forgot') setAuthMode('login'); }}>
                <Text style={[styles.resetButtonText, themeStyles.resetButtonText]} allowFontScaling={false}>Start over</Text>
              </TouchableOpacity>
            )}
          </Animated.View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: { position: 'absolute', top: Platform.OS === 'ios' ? 60 : 50, right: 20, zIndex: 10 },
  toggleButton: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, gap: 6 },
  toggleText: { fontSize: 12, fontWeight: '600' },
  scrollContainer: { flexGrow: 1, justifyContent: 'center' },
  innerContainer: { paddingHorizontal: 24, paddingVertical: 24, flex: 1, justifyContent: 'center', alignItems: 'center', width: '100%', maxWidth: 600, alignSelf: 'center' },
  headerContainer: { alignItems: 'center', marginBottom: 24, width: '100%' },
  appIcon: { width: 72, height: 72, marginBottom: 12 }, 
  title: { fontSize: 32, fontWeight: '800', marginBottom: 6, letterSpacing: -0.5 }, 
  subtitle: { fontSize: 15 },
  formContainer: { width: '100%' },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, borderWidth: 1, marginBottom: 12, paddingHorizontal: 16, height: 56, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2, elevation: 1 },
  inputIcon: { marginRight: 12 },
  input: { flex: 1, fontSize: 16, height: '100%' },
  forgotPasswordContainer: { width: '100%', alignItems: 'flex-end', marginBottom: 16, marginTop: -2 },
  primaryButton: { backgroundColor: '#10B981', borderRadius: 14, height: 56, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 4, shadowColor: '#10B981', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 6, elevation: 3 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', marginRight: 8 },
  switchModeButton: { marginTop: 16, alignItems: 'center', width: '100%' },
  switchModeText: { fontSize: 14, fontWeight: '500' },
  dividerContainer: { flexDirection: 'row', alignItems: 'center', marginVertical: 20 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { paddingHorizontal: 16, fontSize: 14, fontWeight: '500' },
  googleButton: { borderRadius: 14, height: 56, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2 },
  googleButtonText: { fontSize: 16, fontWeight: '600' },
  resetButton: { marginTop: 24, alignItems: 'center' },
  resetButtonText: { fontSize: 14, fontWeight: '500' },
});