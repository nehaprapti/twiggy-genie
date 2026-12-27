import { useState } from 'react';
import {
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Clock,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { api, type CartState, type OrderPreview } from '../lib/api';

interface CartPanelProps {
  token: string;
  cart: CartState | null;
  onRefresh: () => Promise<void>;
  onOrderPlaced: () => Promise<void>;
}

export function CartPanel({ token, cart, onRefresh, onOrderPlaced }: CartPanelProps) {
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  const handleQty = async (dishId: string, nextQty: number) => {
    setBusyDishId(dishId);
    setError(null);
    setPreview(null);
    setHighValueAck(false);
    try {
      await api.updateCartItem(token, dishId, nextQty);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cart');
    } finally {
      setBusyDishId(null);
    }
  };

  const handleClear = async () => {
    setError(null);
    setPreview(null);
    setHighValueAck(false);
    try {
      await api.clearCart(token);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear cart');
    }
  };

  const handlePreview = async () => {
    setError(null);
    setHighValueAck(false);
    try {
      const p = await api.previewOrder(token);
      setPreview(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to preview order');
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setPlacing(true);
    setError(null);
    try {
      await api.placeOrder(
        token,
        preview.confirmation_id,
        preview.requires_high_value_confirm ? highValueAck : false
      );
      setPreview(null);
      setHighValueAck(false);
      await onOrderPlaced();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to place order');
    } finally {
      setPlacing(false);
    }
  };

  const isEmpty = !cart || cart.items.length === 0;

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/70">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-orange-100 text-orange-600">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Live Cart</h3>
            {cart?.restaurant && (
              <p className="text-[11px] text-slate-500">{cart.restaurant.name}</p>
            )}
          </div>
        </div>
        {!isEmpty && (
          <button
            onClick={handleClear}
            className="text-xs text-slate-400 hover:text-red-500 flex items-center gap-1 transition"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear
          </button>
        )}
      </div>

      <div className="p-4 space-y-3">
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {isEmpty ? (
          <div className="py-6 text-center">
            <p className="text-sm font-medium text-slate-500">Your cart is empty</p>
            <p className="text-xs text-slate-400 mt-1">
              Ask Genie to find dishes and add them for you
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {cart.items.map((item) => (
                <div
                  key={item.dish_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/50 p-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                          item.veg_type === 'veg'
                            ? 'bg-emerald-500'
                            : item.veg_type === 'egg'
                            ? 'bg-amber-500'
                            : 'bg-red-500'
                        }`}
                      />
                      <p className="text-xs font-semibold text-slate-800 truncate">
                        {item.name}
                      </p>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      ₹{item.unit_price} × {item.quantity} = ₹{item.line_total}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1 py-0.5 shrink-0">
                    <button
                      disabled={busyDishId === item.dish_id}
                      onClick={() => handleQty(item.dish_id, item.quantity - 1)}
                      className="p-1 text-slate-500 hover:text-orange-600 disabled:opacity-40"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="text-xs font-bold w-5 text-center text-slate-800">
                      {item.quantity}
                    </span>
                    <button
                      disabled={busyDishId === item.dish_id}
                      onClick={() => handleQty(item.dish_id, item.quantity + 1)}
                      className="p-1 text-slate-500 hover:text-orange-600 disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-1 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery Fee</span>
                <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxes (5%)</span>
                <span>₹{cart.taxes}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-1 border-t border-slate-100">
                <span>Estimated Total</span>
                <span>₹{cart.estimated_total}</span>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-emerald-700 pt-1">
                <Clock className="w-3 h-3" />
                <span>Est. delivery in {cart.eta_minutes} mins</span>
              </div>
            </div>

            {!preview ? (
              <button
                onClick={handlePreview}
                className="w-full rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
              >
                Preview Order & Get Confirmation ID
              </button>
            ) : (
              <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-3 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-orange-800">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Preview Ready (₹{preview.total_amount})</span>
                </div>
                <p className="text-[10px] font-mono text-orange-700/80 truncate">
                  ID: {preview.confirmation_id}
                </p>
                {preview.requires_high_value_confirm && (
                  <label className="flex items-start gap-2 rounded-lg bg-amber-100/80 border border-amber-300 p-2 text-[11px] text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={highValueAck}
                      onChange={(e) => setHighValueAck(e.target.checked)}
                      className="mt-0.5 accent-orange-600"
                    />
                    <span>
                      <AlertTriangle className="w-3 h-3 inline mr-1" />
                      High-value order (&gt; ₹2,000). I confirm placing this order.
                    </span>
                  </label>
                )}
                <button
                  onClick={handlePlaceOrder}
                  disabled={
                    placing || (preview.requires_high_value_confirm && !highValueAck)
                  }
                  className="w-full rounded-xl bg-orange-500 py-2 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50 transition shadow-xs"
                >
                  {placing ? 'Placing Order...' : 'Confirm & Place Order'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
