import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// Replace these placeholders with your actual Supabase credentials
const SUPABASE_URL = 'https://rmxubmvftvnkicqxciyt.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_6TkzD5QfWEI5kZpx1mn6aQ_4V0JJ0Ue';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false, // Prevents compilation warnings in native mobile environments
  },
});

console.log("DEBUG: Supabase Client initialized successfully.");