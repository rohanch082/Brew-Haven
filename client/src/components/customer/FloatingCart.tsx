import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { formatINR } from '../../lib/format';

export function FloatingCart() {
  const { cartCount, isCartOpen, openCart, quote, localSubtotal, quoteLoading } = useCart();
  const visible = cartCount > 0 && !isCartOpen;

  return (
    <AnimatePresence>
      {visible ? (
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 28, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          whileTap={{ scale: 0.975 }}
          onClick={openCart}
          className="safe-bottom fixed inset-x-4 bottom-4 z-30 flex items-center justify-between gap-4 rounded-2xl bg-espresso px-5 py-4 text-left text-cream shadow-lift ring-1 ring-white/10 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-auto sm:min-w-[300px]"
          aria-label={`Open cart with ${cartCount} items`}
        >
          <span className="flex items-center gap-3">
            <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-caramel text-espresso-950">
              <ShoppingBag className="h-4.5 w-4.5 h-[18px] w-[18px]" />
              <motion.span
                key={cartCount}
                initial={{ scale: 0.4 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-porcelain px-1 text-[10px] font-bold text-espresso shadow"
              >
                {cartCount}
              </motion.span>
            </span>
            <span>
              <span className="block text-[11px] font-medium uppercase tracking-[0.16em] text-cream/55">View your bag</span>
              <span className="block text-sm font-semibold">
                {cartCount} {cartCount === 1 ? 'item' : 'items'}
              </span>
            </span>
          </span>
          <span className="flex items-center gap-2">
            <span className="font-display text-lg font-bold">
              {quoteLoading && !quote ? '…' : formatINR(quote?.total ?? localSubtotal)}
            </span>
            <ArrowRight className="h-4 w-4 text-caramel-200" />
          </span>
        </motion.button>
      ) : null}
    </AnimatePresence>
  );
}
