import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, MapPin, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { usePublicSettings } from '../../context/SettingsContext';
import { cn, formatINR } from '../../lib/format';
import { Logo } from '../ui/Logo';

interface CustomerNavProps {
  transparent?: boolean;
  showCart?: boolean;
  showContext?: boolean;
  showMenuLink?: boolean;
}

export function CustomerNav({
  transparent = false,
  showCart = true,
  showContext = true,
  showMenuLink = true,
}: CustomerNavProps) {
  const { settings } = usePublicSettings();
  const { cartCount, openCart, orderContext, quote, localSubtotal } = useCart();
  const location = useLocation();
  const cafeName = settings?.cafeName ?? 'Brew Haven';

  const contextLabel = orderContext
    ? orderContext.orderType === 'DINE_IN'
      ? `Dine-In · Table ${orderContext.tableNumber ?? '—'}`
      : 'Parcel / Takeaway'
    : 'Choose order type';
  const contextLink =
    orderContext?.orderType === 'DINE_IN' && orderContext.tableNumber
      ? `/order?table=${orderContext.tableNumber}`
      : '/order';

  return (
    <header
      className={cn(
        'inset-x-0 top-0 z-40',
        transparent ? 'absolute' : 'sticky border-b border-espresso/[0.07] bg-porcelain/85 backdrop-blur-xl',
      )}
    >
      <div className="container-page flex h-[72px] items-center justify-between gap-3">
        <Logo
          onDark={transparent}
          to="/"
          cafeName={cafeName}
          tagline={settings?.tagline}
          imageUrl={settings?.logoUrl}
          compact
          className="shrink-0"
        />

        <div className="flex items-center gap-2 sm:gap-2.5">
          {showMenuLink ? (
            <Link
              to="/menu"
              className={cn(
                'hidden rounded-xl px-3.5 py-2 text-sm font-semibold transition sm:inline-flex',
                transparent
                  ? 'text-porcelain/85 hover:bg-white/10 hover:text-white'
                  : location.pathname === '/menu'
                    ? 'bg-espresso/[0.06] text-espresso'
                    : 'text-espresso/70 hover:bg-espresso/[0.05] hover:text-espresso',
              )}
            >
              Menu
            </Link>
          ) : null}

          {showContext ? (
            <Link
              to={contextLink}
              className={cn(
                'hidden items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition md:inline-flex',
                transparent
                  ? 'border-white/20 bg-white/10 text-porcelain hover:bg-white/15'
                  : 'border-espresso/10 bg-white text-espresso shadow-sm hover:border-caramel/50',
              )}
            >
              {orderContext?.orderType === 'DINE_IN' ? (
                <UtensilsCrossed className="h-3.5 w-3.5 text-caramel" />
              ) : (
                <MapPin className="h-3.5 w-3.5 text-caramel" />
              )}
              {contextLabel}
              <span className={cn('text-[10px] font-medium', transparent ? 'text-porcelain/50' : 'text-coffee/40')}>Edit</span>
            </Link>
          ) : null}

          {showCart ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={openCart}
              className={cn(
                'relative inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition',
                transparent
                  ? 'border border-white/20 bg-white/10 text-porcelain backdrop-blur-md hover:bg-white/20'
                  : 'bg-espresso text-cream shadow-soft hover:bg-espresso-700',
              )}
              aria-label={`Open cart, ${cartCount} items`}
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">{cartCount > 0 ? formatINR(quote?.total ?? localSubtotal) : 'Cart'}</span>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={cartCount}
                  initial={{ scale: 0.4, opacity: 0, y: -6 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.4, opacity: 0, y: 6 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                  className={cn(
                    'flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold',
                    transparent ? 'bg-caramel text-espresso-950' : 'bg-caramel text-espresso-950',
                  )}
                >
                  {cartCount}
                </motion.span>
              </AnimatePresence>
            </motion.button>
          ) : (
            <Link
              to="/menu"
              className={cn(
                'inline-flex h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition',
                transparent
                  ? 'border-white/20 bg-white/10 text-porcelain hover:bg-white/20'
                  : 'border-espresso/15 text-espresso hover:bg-espresso/[0.05]',
              )}
            >
              Menu <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
