import React, { useState } from 'react';
import { Download, Eye, EyeOff, Lock, ShieldCheck, Store } from 'lucide-react';
import { api, setAuthToken } from '../api';
import { LanguageToggle, useLang } from '../i18n/LanguageContext';
import { translateErrorMessage } from '../utils/friendlyError';

export default function OwnerAuthScreen({ authStatus, onAuthenticated }) {
  const { lang, t } = useLang();
  const isGu = lang === 'gu';
  const isSetup = authStatus && !authStatus.configured;
  const [username, setUsername] = useState(authStatus?.username || 'admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const themeColor = authStatus?.bill_theme_color || '#1E3940';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (isSetup) {
      const cleanPass = password.trim();
      const isDigits = /^\d+$/.test(cleanPass);
      if ((isDigits && cleanPass.length < 6) || (!isDigits && cleanPass.length < 8)) {
        setError(
          isGu
            ? 'ઓછામાં ઓછા 6 અંકનો PIN અથવા 8+ અક્ષરનો મજબૂત પાસવર્ડ રાખો.'
            : 'Use at least a 6-digit PIN or an 8+ character mixed password.'
        );
        return;
      }
      if (!setupToken.trim()) {
        setError(
          isGu
            ? 'નવું સેટઅપ કરવા માટે સર્વરનો Setup Token દાખલ કરો.'
            : 'Server Setup Token is required to initialize owner access.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setError(
          isGu
            ? 'બંને પાસવર્ડ એકસરખા નથી. ફરીથી લખો.'
            : 'Password and Confirm Password do not match.'
        );
        return;
      }
    }

    setBusy(true);
    try {
      const res = isSetup
        ? await api.setupAuth({
            username: username.trim() || 'admin',
            password,
            setup_token: setupToken.trim(),
          })
        : await api.loginAuth({ username: username.trim() || 'admin', password });
      setAuthToken(res.token);
      onAuthenticated?.(res.username);
    } catch (err) {
      setError(translateErrorMessage(err?.message, err?.status, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex flex-col items-center justify-center p-4">
      <div className="mb-3">
        <LanguageToggle variant="light" />
      </div>
      <div className="w-full max-w-sm surface-card overflow-hidden shadow-lg">
        {/* Clean Shop-Branded Header */}
        <div className="px-6 py-6 text-white text-center space-y-2.5" style={{ backgroundColor: themeColor }}>
          <div className="w-14 h-14 mx-auto rounded-2xl bg-white flex items-center justify-center overflow-hidden shadow-md">
            {authStatus?.logo_url ? (
              <img src={authStatus.logo_url} alt="Shop Logo" className="w-full h-full object-contain p-1" />
            ) : (
              <span className="text-2xl font-extrabold" style={{ color: themeColor }}>
                {(authStatus?.shop_name_en || 'D').slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight leading-tight">
              {authStatus?.shop_name_gu || 'DukaanOS'}
            </h1>
            <p className="text-xs text-white/75 mt-0.5">
              {isSetup ? t('authSetupTitle') : t('authLoginTitle')}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {isSetup && (
            <div className="p-3 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E40AF] text-[11px] leading-relaxed flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {t('authSetupInfo')}
              </span>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="font-semibold text-[#5B6B73]">{t('username')}</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              className="mt-1 w-full rounded-lg border border-[#E4E8EC] bg-[#F4F6F8] px-3 py-2.5 text-sm font-medium text-[#0F1F24] focus:bg-white focus:border-[#315762] focus:outline-none"
            />
          </div>

          <div>
            <label className="font-semibold text-[#5B6B73]">
              {isSetup ? t('createPasswordPin') : t('passwordPin')}
            </label>
            <div className="relative mt-1">
              <input
                type={showPass ? 'text' : 'password'}
                required
                autoFocus={!isSetup}
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password or PIN"
                className="w-full rounded-lg border border-[#E4E8EC] bg-[#F4F6F8] px-3 py-2.5 pr-10 text-sm font-medium text-[#0F1F24] focus:bg-white focus:border-[#315762] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5B6B73] hover:text-[#0F1F24] p-1"
                tabIndex={-1}
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isSetup && (
            <>
              <div>
                <label className="font-semibold text-[#5B6B73]">
                  {isGu ? 'Setup Token (Render Server Env) *' : 'Setup Token *'}
                </label>
                <input
                  type="password"
                  required
                  value={setupToken}
                  onChange={(e) => setSetupToken(e.target.value)}
                  placeholder="Enter server SETUP_TOKEN"
                  className="mt-1 w-full rounded-lg border border-[#E4E8EC] bg-[#F4F6F8] px-3 py-2.5 text-sm font-medium text-[#0F1F24] focus:bg-white focus:border-[#315762] focus:outline-none"
                />
              </div>
              <div>
                <label className="font-semibold text-[#5B6B73]">{t('confirmPasswordPin')}</label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password or PIN"
                  className="mt-1 w-full rounded-lg border border-[#E4E8EC] bg-[#F4F6F8] px-3 py-2.5 text-sm font-medium text-[#0F1F24] focus:bg-white focus:border-[#315762] focus:outline-none"
                />
                <p className="mt-1.5 text-[10px] text-[#5B6B73]">
                  {isGu
                    ? 'નિયમ: 6+ અંકનો PIN અથવા 8+ અક્ષરનો પાસવર્ડ રાખો (123456 / 000000 જેવા સહેલા PIN બ્લોક રહેશે).'
                    : 'Required: 6+ digit PIN or 8+ character password (sequences like 123456 or repeats are blocked).'}
                </p>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-lg bg-[#E9631A] hover:bg-[#D35412] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
          >
            <Lock className="w-4 h-4" />
            <span>
              {busy
                ? isSetup
                  ? 'Saving...'
                  : 'Signing in...'
                : isSetup
                ? t('lockEnterBtn')
                : t('signInBtn')}
            </span>
          </button>

          <div className="pt-3 border-t border-[#EDF0F2] flex items-center justify-between text-[11px] text-[#5B6B73]">
            <a href="/shop" className="inline-flex items-center gap-1 hover:text-[#0F1F24] font-medium">
              <Store className="w-3.5 h-3.5" /> {t('customerStore')}
            </a>
            <a href="/DukaanOS.apk" download className="inline-flex items-center gap-1 hover:text-[#0F1F24] font-medium">
              <Download className="w-3.5 h-3.5" /> {t('downloadApk')}
            </a>
          </div>
        </form>
      </div>
    </div>
  );
}
