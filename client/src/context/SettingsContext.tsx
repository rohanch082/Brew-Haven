import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, getErrorMessage } from '../lib/api';
import { getSocket } from '../lib/socket';
import type { PaymentMode, PublicSettings, SettingsResponse } from '../types';

interface SettingsContextValue {
  settings: PublicSettings | null;
  paymentMode: PaymentMode;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function usePublicSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('usePublicSettings must be used inside SettingsProvider');
  return context;
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (showLoader = false) => {
    if (showLoader) setLoading(true);
    setError(null);
    try {
      const response = await api<SettingsResponse>('/public/settings');
      setData(response);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const socket = getSocket();
    const handleMenuUpdated = (payload: { reason?: string } | undefined) => {
      if (payload?.reason === 'settings-updated') void load();
    };
    socket.on('menu:updated', handleMenuUpdated);
    return () => {
      socket.off('menu:updated', handleMenuUpdated);
    };
  }, [load]);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings: data?.settings ?? null,
      paymentMode: data?.paymentMode ?? 'unavailable',
      loading,
      error,
      refresh: () => load(true),
    }),
    [data, loading, error, load],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
