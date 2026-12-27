import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Sparkles, LogOut, UserCog, ShieldCheck, MapPin } from 'lucide-react';
import {
  api,
  CITIES,
  COMMON_ALLERGENS,
  type CartState,
  type DietType,
  type TrackedOrder,
  type UserProfile,
} from './lib/api';
import { GenieChat } from './components/GenieChat';
import { CartPanel } from './components/CartPanel';
import { OrderTracker } from './components/OrderTracker';
import { ProfileModal } from './components/ProfileModal';

const TOKEN_KEY = 'twiggy_genie_token';

function AuthScreen({
  onAuth,
}: {
  onAuth: (token: string, user: UserProfile) => void;
}) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState<DietType>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [defaultBudget, setDefaultBudget] = useState(500);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.signup({
              name,
              email,
              password,
              city,
              diet,
              allergens,
              defaultBudget: Number(defaultBudget) || 500,
            });
      onAuth(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-amber-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-8 pt-8 pb-5 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-md mb-3">
            <Sparkles className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Twiggy Genie
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Remote MCP food delivery agent with code-level safety guardrails
          </p>

          <div className="mt-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Create Account
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="px-8 pb-8 space-y-3.5">
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Full Name
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="Priya Sharma"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="you@example.com"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={mode === 'signup' ? 6 : 1}
              placeholder="••••••••"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
            />
          </div>

          {mode === 'signup' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-orange-500 focus:outline-none"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Budget (₹)
                  </label>
                  <input
                    type="number"
                    min={100}
                    value={defaultBudget}
                    onChange={(e) => setDefaultBudget(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Diet
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['veg', 'jain', 'eggetarian', 'nonveg'] as DietType[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDiet(d)}
                      className={`rounded-lg py-1.5 text-[11px] font-semibold capitalize border transition ${
                        diet === d
                          ? 'bg-orange-500 text-white border-orange-500'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Allergens
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] border transition ${
                          active
                            ? 'bg-red-50 text-red-700 border-red-300 font-semibold'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 rounded-xl bg-orange-500 py-2.5 text-sm font-bold text-white hover:bg-orange-600 disabled:opacity-50 transition shadow-sm"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In to Genie'
              : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function App() {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_KEY)
  );
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bootstrapping, setBootstrapping] = useState(Boolean(token));
  const [cart, setCart] = useState<CartState | null>(null);
  const [orders, setOrders] = useState<TrackedOrder[]>([]);
  const [showProfile, setShowProfile] = useState(false);

  const refreshCart = useCallback(async () => {
    if (!token) return;
    const c = await api.getCart(token);
    setCart(c);
  }, [token]);

  const refreshOrders = useCallback(async () => {
    if (!token) return;
    const res = await api.getOrders(token);
    setOrders(res.orders);
  }, [token]);

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshCart(), refreshOrders()]);
  }, [refreshCart, refreshOrders]);

  useEffect(() => {
    if (!token) {
      setBootstrapping(false);
      return;
    }
    let active = true;
    (async () => {
      try {
        const res = await api.getProfile(token);
        if (!active) return;
        setUser(res.user);
        await Promise.all([refreshCart(), refreshOrders()]);
      } catch {
        if (!active) return;
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
        setUser(null);
      } finally {
        if (active) setBootstrapping(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token, refreshCart, refreshOrders]);

  // Poll live order statuses every 5 seconds (G3)
  useEffect(() => {
    if (!token || !user) return;
    const interval = setInterval(() => {
      refreshOrders().catch(() => {});
    }, 5000);
    return () => clearInterval(interval);
  }, [token, user, refreshOrders]);

  const handleAuth = (newToken: string, newUser: UserProfile) => {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
  };

  if (bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!token || !user) {
    return <AuthScreen onAuth={handleAuth} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200 px-4 lg:px-8 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-xs">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 leading-none">
                Twiggy Genie
              </h1>
              <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                <MapPin className="w-3 h-3 text-orange-500" />
                {user.city}
                <span className="text-slate-300">·</span>
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                <span className="capitalize">{user.diet}</span>
                {user.allergens.length > 0 && (
                  <span className="text-red-500 font-medium">
                    (no {user.allergens.join(', ')})
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowProfile(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition"
            >
              <UserCog className="w-3.5 h-3.5 text-orange-500" />
              Profile
            </button>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-600 px-3 py-1.5 text-xs font-semibold text-slate-600 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Main 2-Column Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-8 h-[calc(100vh-110px)] min-h-[540px]">
          <GenieChat token={token} user={user} onTurnComplete={refreshAll} />
        </section>

        <aside className="lg:col-span-4 space-y-5">
          <CartPanel
            token={token}
            cart={cart}
            onRefresh={refreshCart}
            onOrderPlaced={refreshAll}
          />
          <OrderTracker token={token} orders={orders} onRefresh={refreshOrders} />
        </aside>
      </main>

      {showProfile && (
        <ProfileModal
          token={token}
          user={user}
          onClose={() => setShowProfile(false)}
          onUpdated={(updated) => setUser(updated)}
        />
      )}
    </div>
  );
}

export default App;
