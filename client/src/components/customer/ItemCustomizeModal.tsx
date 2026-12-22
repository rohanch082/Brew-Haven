import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Clock3, Minus, Plus, ShoppingBag, Sparkles, X } from 'lucide-react';
import type { CustomizedItem, MenuItem } from '../../types';
import { cn, formatINR } from '../../lib/format';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { ImageWithFallback, VegBadge } from '../ui/Feedback';

export const SUGAR_OPTIONS = ['Regular Sugar', 'Less Sugar', 'No Sugar', 'Extra Sugar'] as const;
export const ICE_OPTIONS = ['Normal Ice', 'Less Ice', 'No Ice', 'Extra Ice'] as const;

const BEVERAGE_CATEGORIES = ['Hot Coffee', 'Cold Coffee', 'Tea', 'Mocktails', 'Shakes'];

export interface CustomizeInitial {
  sizeId?: number | null;
  addOnIds?: number[];
  sugarPreference?: string | null;
  icePreference?: string | null;
  specialInstructions?: string;
  quantity?: number;
}

interface ItemCustomizeModalProps {
  item: MenuItem | null;
  open: boolean;
  onClose: () => void;
  onAdd: (item: CustomizedItem) => void;
  initial?: CustomizeInitial | null;
  editingLineId?: string | null;
  submitLabel?: string;
}

export function ItemCustomizeModal({
  item,
  open,
  onClose,
  onAdd,
  initial = null,
  editingLineId = null,
  submitLabel = 'Add to Cart',
}: ItemCustomizeModalProps) {
  const [sizeId, setSizeId] = useState<number>(0);
  const [selectedAddOns, setSelectedAddOns] = useState<number[]>([]);
  const [sugar, setSugar] = useState<string | null>(null);
  const [ice, setIce] = useState<string | null>(null);
  const [instructions, setInstructions] = useState('');
  const [quantity, setQuantity] = useState(1);

  const isBeverage = Boolean(item && BEVERAGE_CATEGORIES.includes(item.categoryName));
  const activeAddOns = useMemo(() => (item ? item.addOns.filter((addOn) => addOn.isActive) : []), [item]);
  const resetKey = `${item?.id ?? 'none'}|${open ? 'open' : 'closed'}|${editingLineId ?? ''}|${JSON.stringify(initial ?? {})}`;

  useEffect(() => {
    if (!item) return;
    const size = item.sizes.find((entry) => entry.id === initial?.sizeId) ?? item.sizes.find((entry) => entry.isDefault) ?? item.sizes[0];
    setSizeId(size?.id ?? 0);
    setSelectedAddOns(
      (initial?.addOnIds ?? []).filter((id) => item.addOns.some((addOn) => addOn.id === id && addOn.isActive)),
    );
    setSugar(BEVERAGE_CATEGORIES.includes(item.categoryName) ? initial?.sugarPreference ?? 'Regular Sugar' : null);
    setIce(item.isIced ? initial?.icePreference ?? 'Normal Ice' : null);
    setInstructions((initial?.specialInstructions ?? '').slice(0, 200));
    setQuantity(Math.min(20, Math.max(1, initial?.quantity ?? 1)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  if (!item) {
    return <Modal open={false} onClose={onClose} showClose={false}>{null}</Modal>;
  }

  const selectedSize = item.sizes.find((entry) => entry.id === sizeId) ?? item.sizes[0];
  const chosenAddOns = activeAddOns.filter((addOn) => selectedAddOns.includes(addOn.id));
  const unitPrice =
    Math.round(((selectedSize?.price ?? item.basePrice) + chosenAddOns.reduce((sum, addOn) => sum + addOn.price, 0)) * 100) / 100;
  const totalPrice = Math.round(unitPrice * quantity * 100) / 100;

  const toggleAddOn = (id: number) => {
    setSelectedAddOns((previous) => (previous.includes(id) ? previous.filter((entry) => entry !== id) : [...previous, id]));
  };

  const handleSubmit = () => {
    if (!item || !item.isAvailable || !selectedSize) return;
    onAdd({
      menuItemId: item.id,
      name: item.name,
      imageUrl: item.imageUrl,
      categoryName: item.categoryName,
      isVeg: item.isVeg,
      isIced: item.isIced,
      sizeId: selectedSize.id,
      sizeName: selectedSize.name,
      basePrice: item.basePrice,
      sizePrice: selectedSize.price,
      addOns: chosenAddOns.map((addOn) => ({ id: addOn.id, name: addOn.name, price: addOn.price })),
      sugarPreference: isBeverage ? sugar : null,
      icePreference: item.isIced ? ice : null,
      specialInstructions: instructions.trim(),
      quantity,
      unitPrice,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      showClose={false}
      className="sm:max-w-4xl"
      ariaLabel={`Customize ${item.name}`}
    >
      <div className="thin-scrollbar flex-1 overflow-y-auto">
        <div className="grid md:grid-cols-[0.92fr_1.08fr]">
          <div className="relative h-60 overflow-hidden bg-caramel-100 sm:h-72 md:h-auto md:min-h-[580px]">
            <ImageWithFallback
              src={item.imageUrl}
              alt={item.name}
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-espresso-950/50 via-transparent to-espresso-950/10 md:bg-gradient-to-r md:from-transparent md:to-espresso-950/10" />
            <div className="absolute left-4 top-4 flex flex-wrap gap-2">
              {item.isBestseller ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-caramel px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-espresso-950 shadow-sm">
                  <Sparkles className="h-3 w-3" /> Bestseller
                </span>
              ) : null}
              {item.isRecommended && !item.isBestseller ? (
                <span className="rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-espresso shadow-sm">
                  Chef's pick
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close item details"
              className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-espresso shadow-soft transition hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="absolute bottom-4 left-4 hidden items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-espresso shadow-soft backdrop-blur md:inline-flex">
              <Clock3 className="h-3.5 w-3.5 text-caramel-700" /> Made fresh in ~{item.prepTimeMinutes} min
            </div>
          </div>

          <div className="bg-porcelain p-5 sm:p-7">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="eyebrow">{item.categoryName}</span>
              <span className="h-1 w-1 rounded-full bg-espresso/20" />
              <VegBadge isVeg={item.isVeg} withLabel />
            </div>
            <h2 className="mt-2.5 font-display text-[30px] font-bold leading-[1.08] tracking-tight text-espresso sm:text-[34px]">
              {item.name}
            </h2>
            <p className="mt-2.5 text-[14.5px] leading-relaxed text-coffee/65">{item.description}</p>
            <div className="mt-4 flex items-baseline gap-3">
              <span className="font-display text-2xl font-bold text-espresso">{formatINR(item.basePrice)}</span>
              <span className="text-xs font-medium text-coffee/45">
                {item.sizes.length > 1 ? 'onwards · choose your size' : 'regular price'}
              </span>
            </div>

            {!item.isAvailable ? (
              <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                This item is out of stock right now. Please choose something else.
              </div>
            ) : null}

            <div className="mt-6 space-y-6">
              <section>
                <h3 className="text-sm font-bold text-espresso">Choose size</h3>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {item.sizes.map((size) => {
                    const active = size.id === selectedSize?.id;
                    return (
                      <motion.button
                        key={size.id}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => setSizeId(size.id)}
                        className={cn(
                          'flex min-w-[104px] flex-col items-start rounded-2xl border px-4 py-2.5 text-left transition',
                          active
                            ? 'border-espresso bg-espresso text-cream shadow-soft'
                            : 'border-espresso/12 bg-white text-espresso hover:border-caramel/60',
                        )}
                        aria-pressed={active}
                      >
                        <span className="text-sm font-semibold">{size.name}</span>
                        <span className={cn('mt-0.5 text-xs', active ? 'text-cream/70' : 'text-coffee/50')}>
                          {formatINR(size.price)}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </section>

              {activeAddOns.length > 0 ? (
                <section>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-espresso">Make it yours</h3>
                    <span className="text-[11px] font-medium text-coffee/40">Optional</span>
                  </div>
                  <div className="mt-2.5 space-y-2">
                    {activeAddOns.map((addOn) => {
                      const selected = selectedAddOns.includes(addOn.id);
                      return (
                        <button
                          key={addOn.id}
                          type="button"
                          onClick={() => toggleAddOn(addOn.id)}
                          className={cn(
                            'flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition',
                            selected ? 'border-caramel bg-caramel-50' : 'border-espresso/10 bg-white hover:border-caramel/50',
                          )}
                          aria-pressed={selected}
                        >
                          <span className="flex items-center gap-3">
                            <span
                              className={cn(
                                'flex h-5 w-5 items-center justify-center rounded-md border transition',
                                selected ? 'border-caramel bg-caramel text-espresso-950' : 'border-espresso/20 bg-white',
                              )}
                            >
                              {selected ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                            </span>
                            <span className="text-sm font-medium text-espresso">{addOn.name}</span>
                          </span>
                          <span className="whitespace-nowrap text-sm font-semibold text-coffee/60">
                            {addOn.price > 0 ? `+ ${formatINR(addOn.price)}` : 'Free'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {isBeverage ? (
                <section>
                  <h3 className="text-sm font-bold text-espresso">Sugar preference</h3>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {SUGAR_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setSugar(option)}
                        className={cn(
                          'rounded-full border px-3.5 py-2 text-xs font-semibold transition',
                          sugar === option
                            ? 'border-espresso bg-espresso text-cream'
                            : 'border-espresso/12 bg-white text-espresso/75 hover:border-caramel/60',
                        )}
                        aria-pressed={sugar === option}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}

              {item.isIced ? (
                <section>
                  <h3 className="text-sm font-bold text-espresso">Ice preference</h3>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {ICE_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setIce(option)}
                        className={cn(
                          'rounded-full border px-3.5 py-2 text-xs font-semibold transition',
                          ice === option
                            ? 'border-espresso bg-espresso text-cream'
                            : 'border-espresso/12 bg-white text-espresso/75 hover:border-caramel/60',
                        )}
                        aria-pressed={ice === option}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </section>
              ) : null}

              <section>
                <div className="flex items-center justify-between">
                  <label htmlFor="item-instructions" className="text-sm font-bold text-espresso">
                    Special instructions
                  </label>
                  <span className="text-[11px] font-medium text-coffee/40">{instructions.length}/200</span>
                </div>
                <textarea
                  id="item-instructions"
                  rows={2}
                  maxLength={200}
                  value={instructions}
                  onChange={(event) => setInstructions(event.target.value)}
                  placeholder="e.g. Less sugar, no onion, extra crispy…"
                  className="field-input mt-2.5 resize-none text-sm"
                />
              </section>
            </div>
          </div>
        </div>
      </div>

      <div className="safe-bottom flex flex-col gap-3 border-t border-espresso/10 bg-white/95 px-5 py-4 backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-7">
        <div className="flex items-center justify-between gap-3 sm:justify-start">
          <div className="inline-flex items-center rounded-full border border-espresso/12 bg-cream/70 p-1">
            <motion.button
              type="button"
              whileTap={{ scale: 0.88 }}
              onClick={() => setQuantity((value) => Math.max(1, value - 1))}
              disabled={quantity <= 1}
              className="flex h-9 w-9 items-center justify-center rounded-full text-espresso transition hover:bg-white disabled:opacity-35"
              aria-label="Decrease quantity"
            >
              <Minus className="h-4 w-4" />
            </motion.button>
            <span className="w-9 overflow-hidden text-center text-sm font-bold tabular-nums text-espresso">
              <motion.span
                key={quantity}
                initial={{ y: 8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                className="inline-block"
              >
                {quantity}
              </motion.span>
            </span>
            <motion.button
              type="button"
              whileTap={{ scale: 0.88 }}
              onClick={() => setQuantity((value) => Math.min(20, value + 1))}
              disabled={quantity >= 20}
              className="flex h-9 w-9 items-center justify-center rounded-full text-espresso transition hover:bg-white disabled:opacity-35"
              aria-label="Increase quantity"
            >
              <Plus className="h-4 w-4" />
            </motion.button>
          </div>
          <p className="text-xs text-coffee/45 sm:hidden">{formatINR(unitPrice)} each</p>
        </div>

        <Button
          size="lg"
          onClick={handleSubmit}
          disabled={!item.isAvailable || !selectedSize}
          leftIcon={<ShoppingBag className="h-4 w-4" />}
          className="w-full sm:w-auto sm:min-w-[240px]"
        >
          {submitLabel} · {formatINR(totalPrice)}
        </Button>
      </div>
    </Modal>
  );
}
