import { useState } from 'react';
import { Package, Clock, XCircle, CheckCircle2, ChefHat, Bike } from 'lucide-react';
import { api, type TrackedOrder } from '../lib/api';

interface OrderTrackerProps {
  token: string;
  orders: TrackedOrder[];
  onRefresh: () => Promise<void>;
}

const STEPS = [
  { key: 'PLACED', label: 'Placed', icon: CheckCircle2 },
  { key: 'ACCEPTED', label: 'Accepted', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way', icon: Bike },
  { key: 'DELIVERED', label: 'Delivered', icon: Package },
] as const;

const STATUS_STYLE: Record<TrackedOrder['status'], string> = {
  PLACED: 'bg-blue-50 text-blue-700 border-blue-200',
  ACCEPTED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PREPARING: 'bg-amber-50 text-amber-700 border-amber-200',
  OUT_FOR_DELIVERY: 'bg-purple-50 text-purple-700 border-purple-200',
  DELIVERED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CANCELLED: 'bg-red-50 text-red-700 border-red-200',
};

export function OrderTracker({ token, orders, onRefresh }: OrderTrackerProps) {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCancel = async (orderId: string) => {
    setCancellingId(orderId);
    setError(null);
    try {
      await api.cancelOrder(token, orderId);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot cancel order');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/70">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-600">
            <Package className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Order Tracker</h3>
            <p className="text-[11px] text-slate-500">Live updates every 5s</p>
          </div>
        </div>
        <span className="text-[11px] font-semibold text-slate-500 bg-white border border-slate-200 rounded-full px-2 py-0.5">
          {orders.length}
        </span>
      </div>

      <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {orders.length === 0 ? (
          <div className="py-6 text-center">
            <p className="text-sm font-medium text-slate-500">No orders yet</p>
            <p className="text-xs text-slate-400 mt-1">
              Confirmed orders will appear here with live tracking
            </p>
          </div>
        ) : (
          orders.map((order) => {
            const currentStepIdx = STEPS.findIndex((s) => s.key === order.status);
            const canCancel =
              order.status === 'PLACED' || order.status === 'ACCEPTED';

            return (
              <div
                key={order.order_id}
                className="rounded-xl border border-slate-200 p-3 space-y-2.5 bg-white"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {order.restaurant.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      ₹{order.total_amount} ·{' '}
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="w-3 h-3 inline" /> {order.eta_minutes}m ETA
                      </span>
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide ${STATUS_STYLE[order.status]}`}
                  >
                    {order.status.replace(/_/g, ' ')}
                  </span>
                </div>

                {order.status !== 'CANCELLED' && (
                  <div className="flex items-center gap-1 pt-1">
                    {STEPS.map((step, idx) => {
                      const done = idx <= currentStepIdx;
                      return (
                        <div key={step.key} className="flex-1 flex flex-col items-center">
                          <div
                            className={`h-1.5 w-full rounded-full transition-colors ${
                              done ? 'bg-emerald-500' : 'bg-slate-200'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                  <span className="font-mono">#{order.order_id.slice(0, 8)}</span>
                  {canCancel && (
                    <button
                      onClick={() => handleCancel(order.order_id)}
                      disabled={cancellingId === order.order_id}
                      className="inline-flex items-center gap-1 text-red-500 hover:text-red-700 font-semibold disabled:opacity-40"
                    >
                      <XCircle className="w-3 h-3" />
                      {cancellingId === order.order_id ? 'Cancelling...' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
