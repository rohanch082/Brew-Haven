import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, getErrorMessage } from '../lib/api';
import type { OrderType, QuoteItemInput, QuoteResponse } from '../types';

interface UseQuoteParams {
  items: QuoteItemInput[];
  orderType: OrderType;
  couponCode?: string | null;
  enabled?: boolean;
}

/**
 * Server-authoritative cart quote. Recalculated whenever priced inputs change;
 * typing a kitchen note does not trigger a request.
 */
export function useQuote({ items, orderType, couponCode, enabled = true }: UseQuoteParams) {
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [nonce, setNonce] = useState(0);
  const key = JSON.stringify({ items, orderType, couponCode: couponCode?.trim().toUpperCase() || null });
  const hasItems = items.length > 0;

  useEffect(() => {
    if (!enabled || !hasItems) {
      setQuote(null);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const data = await api<QuoteResponse>('/public/quote', {
          method: 'POST',
          body: { items, orderType, couponCode: couponCode?.trim().toUpperCase() || null },
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setQuote(data);
      } catch (err) {
        if (controller.signal.aborted || (err as { name?: string })?.name === 'AbortError') return;
        setQuote(null);
        setError(err instanceof ApiError ? err : new ApiError(getErrorMessage(err), 0));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, nonce]);

  const refresh = useCallback(() => setNonce((value) => value + 1), []);

  return { quote, loading, error, refresh };
}
