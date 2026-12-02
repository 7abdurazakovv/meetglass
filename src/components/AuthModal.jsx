import React, { useState, useEffect } from 'react';
import { X, Mail, Phone, Chrome, ShieldCheck } from 'lucide-react';
import {
  getFirebaseServices,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  updateProfile
} from '../firebase.js';

export default function AuthModal({ onClose, onAuthSuccess }) {
  const [tab, setTab] = useState('google');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [phone, setPhone] = useState('+998');
  const [otp, setOtp] = useState('');
  const [confirmationResult, setConfirmationResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { auth, isConfigured } = getFirebaseServices();

  useEffect(() => {
    return () => {
      if (window.recaptchaVerifier) {
        try {
          window.recaptchaVerifier.clear();
        } catch {}
        window.recaptchaVerifier = null;
      }
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setError('');
    if (!isConfigured || !auth) {
      setError('Avval Firebase sozlamalarini kiriting yoki mehmon sifatida davom eting.');
      return;
    }
    try {
      setLoading(true);
      const provider = new GoogleAuthProvider();
      const res = await signInWithPopup(auth, provider);
      onAuthSuccess({
        uid: res.user.uid,
        name: res.user.displayName || res.user.email,
        email: res.user.email,
        photoURL: res.user.photoURL,
        provider: 'google'
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!isConfigured || !auth) {
      setError('Firebase ulanmagan. Yuqoridagi Firebase tugmasi orqali config kiriting.');
      return;
    }
    try {
      setLoading(true);
      let res;
      if (isSignUp) {
        res = await createUserWithEmailAndPassword(auth, email, password);
        if (name.trim()) {
          await updateProfile(res.user, { displayName: name.trim() });
        }
      } else {
        res = await signInWithEmailAndPassword(auth, email, password);
      }
      onAuthSuccess({
        uid: res.user.uid,
        name: res.user.displayName || name || email.split('@')[0],
        email: res.user.email,
        provider: 'email'
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    if (!isConfigured || !auth) {
      setError('Firebase ulanmagan. Avval Firebase config kiriting.');
      return;
    }
    try {
      setLoading(true);
      if (!window.recaptchaVerifier) {
        window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible'
        });
      }
      const confirmation = await signInWithPhoneNumber(auth, phone, window.recaptchaVerifier);
      setConfirmationResult(confirmation);
    } catch (err) {
      if (window.recaptchaVerifier) {
        try {
          window.recaptchaVerifier.clear();
        } catch {}
        window.recaptchaVerifier = null;
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!confirmationResult) return;
    setError('');
    try {
      setLoading(true);
      const res = await confirmationResult.confirm(otp);
      onAuthSuccess({
        uid: res.user.uid,
        name: res.user.phoneNumber || phone,
        phone: res.user.phoneNumber,
        provider: 'phone'
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md p-4">
      <div className="ios26-glass w-full max-w-md rounded-3xl p-6 text-slate-900 dark:text-white">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-sky-500" />
            <h2 className="text-lg font-bold">Akkauntga kirish</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Method Tabs */}
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-black/5 dark:bg-white/10 p-1 mb-5 text-xs font-medium">
          <button
            onClick={() => setTab('google')}
            className={`py-2 rounded-xl flex items-center justify-center gap-1.5 transition ${
              tab === 'google' ? 'bg-white dark:bg-slate-800 shadow' : ''
            }`}
          >
            <Chrome className="w-3.5 h-3.5" /> Google
          </button>
          <button
            onClick={() => setTab('phone')}
            className={`py-2 rounded-xl flex items-center justify-center gap-1.5 transition ${
              tab === 'phone' ? 'bg-white dark:bg-slate-800 shadow' : ''
            }`}
          >
            <Phone className="w-3.5 h-3.5" /> Telefon
          </button>
          <button
            onClick={() => setTab('email')}
            className={`py-2 rounded-xl flex items-center justify-center gap-1.5 transition ${
              tab === 'email' ? 'bg-white dark:bg-slate-800 shadow' : ''
            }`}
          >
            <Mail className="w-3.5 h-3.5" /> Email
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-600 dark:text-rose-300">
            {error}
          </div>
        )}

        {tab === 'google' && (
          <div className="space-y-3">
            <button
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full py-3 rounded-2xl bg-sky-500 hover:bg-sky-600 text-white font-semibold flex items-center justify-center gap-2 transition"
            >
              <Chrome className="w-5 h-5" />
              {loading ? 'Kutilmoqda...' : 'Google akkaunt bilan kirish'}
            </button>
          </div>
        )}

        {tab === 'phone' && (
          <div className="space-y-3">
            {!confirmationResult ? (
              <form onSubmit={handleSendOtp} className="space-y-3">
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+998 90 123 45 67"
                  className="w-full rounded-2xl px-4 py-3 bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 outline-none text-sm"
                  required
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-2xl bg-sky-500 hover:bg-sky-600 text-white font-semibold text-sm"
                >
                  {loading ? 'SMS yuborilmoqda...' : 'SMS kod yuborish'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-3">
                <input
                  type="text"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="6 xonali SMS kod"
                  className="w-full rounded-2xl px-4 py-3 bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 outline-none text-sm"
                  required
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-semibold text-sm"
                >
                  Tasdiqlash
                </button>
              </form>
            )}
            <div id="recaptcha-container" />
          </div>
        )}

        {tab === 'email' && (
          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {isSignUp && (
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ismingiz"
                className="w-full rounded-2xl px-4 py-2.5 bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 outline-none text-sm"
              />
            )}
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email manzil"
              className="w-full rounded-2xl px-4 py-2.5 bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 outline-none text-sm"
              required
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Parol (kamida 6 ta belgi)"
              className="w-full rounded-2xl px-4 py-2.5 bg-white/70 dark:bg-white/10 border border-black/10 dark:border-white/15 outline-none text-sm"
              required
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-2xl bg-sky-500 hover:bg-sky-600 text-white font-semibold text-sm"
            >
              {isSignUp ? "Ro'yxatdan o'tish" : 'Kirish'}
            </button>
            <button
              type="button"
              onClick={() => setIsSignUp((v) => !v)}
              className="w-full text-xs text-sky-500 hover:underline"
            >
              {isSignUp ? 'Akkauntingiz bormi? Kirish' : "Yangi akkaunt yaratish"}
            </button>
          </form>
        )}

        {/* Quick Guest Login */}
        <div className="mt-5 pt-4 border-t border-black/10 dark:border-white/10">
          <button
            onClick={() => {
              const guestName = name.trim() || `Foydalanuvchi ${Math.floor(100 + Math.random() * 899)}`;
              onAuthSuccess({
                uid: `guest-${Date.now()}`,
                name: guestName,
                provider: 'guest'
              });
              onClose();
            }}
            className="w-full py-2.5 rounded-2xl bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15 text-xs font-medium transition"
          >
            Tezkor mehmon sifatida davom etish
          </button>
        </div>
      </div>
    </div>
  );
}
