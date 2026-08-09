import { createContext } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';

export type ThemeContextType = {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  isDark: boolean;
  currency: string;
  setCurrency: (curr: string) => void;
  currencySymbol: string;
  convertAmount: (amount: number, fromCurrency?: string) => number;
  formatAmount: (amount: number) => string;
};

export const ThemeContext = createContext<ThemeContextType>({
  themeMode: 'system',
  setThemeMode: () => {},
  isDark: false,
  currency: 'USD',
  setCurrency: () => {},
  currencySymbol: '$',
  convertAmount: (a) => a,
  formatAmount: (a) => a.toFixed(2),
});