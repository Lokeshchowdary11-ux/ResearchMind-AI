import React, { useState } from 'react';
import {
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  signOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import {
  CheckCircle2,
  Download,
  LogOut,
  ShieldAlert,
  Trash2,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import { auth, formatFirebaseAuthError, googleProvider } from '../lib/firebase';
import { sendVerificationEmailViaServer } from '../lib/emailClient';
import {
  deleteAllUserCloudData,
  updateUserProfilePrefs,
  uploadUserAvatar,
} from '../lib/firebaseSync';
import type { AppRoute } from '../types';

interface AccountSettingsProps {
  user: User | null;
  onExportWorkspaceJson: () => void;
  onOpenAuth: (mode: 'login' | 'register' | 'verify') => void;
  onNavigate: (route: AppRoute) => void;
  onSignOut?: () => void;
}

export const AccountSettings: React.FC<AccountSettingsProps> = ({
  user,
  onExportWorkspaceJson,
  onOpenAuth,
  onNavigate,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [bio, setBio] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!user) {
    return (
      <div className="fluid-stage">
        <section className="glass-card rounded-2xl p-6 sm:p-8 text-center space-y-4 max-w-xl mx-auto">
          <UserIcon className="w-10 h-10 mx-auto text-cyan-600 dark:text-cyan-400" />
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Authentication Required</h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            Sign in with Google or a verified email account to access your ResearchMind AI workspace, Firestore cloud sync, Storage uploads, and profile settings.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button type="button" onClick={() => onOpenAuth('login')} className="btn-aurora px-5 py-2.5 rounded-xl text-sm font-medium">
              Sign In
            </button>
            <button type="button" onClick={() => onOpenAuth('register')} className="px-5 py-2.5 rounded-xl border border-slate-300/80 dark:border-slate-700 glass-subtle text-sm font-medium">
              Create Account
            </button>
          </div>
        </section>
      </div>
    );
  }

  const isPasswordUser = user.providerData.some((p) => p.providerId === 'password');
  const isGoogleUser = user.providerData.some((p) => p.providerId === 'google.com');

  const reauthenticate = async () => {
    if (isPasswordUser && currentPassword) {
      const cred = EmailAuthProvider.credential(user.email || '', currentPassword);
      await reauthenticateWithCredential(user, cred);
    } else if (isGoogleUser) {
      await reauthenticateWithPopup(user, googleProvider);
    } else {
      throw new Error('Enter your current password to verify your identity first.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      await updateProfile(user, { displayName: displayName.trim().slice(0, 80) });
      await updateUserProfilePrefs(user, { displayName, bio });
      setMessage('Profile updated and synced to Firestore.');
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const url = await uploadUserAvatar(user, file);
      await updateProfile(user, { photoURL: url });
      await updateUserProfilePrefs(user, { photoURL: url });
      setMessage('Profile picture uploaded to Firebase Storage.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Avatar upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      await reauthenticate();
      await updatePassword(user, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Password updated successfully.');
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      await reauthenticate();
      await verifyBeforeUpdateEmail(user, newEmail.trim());
      setNewEmail('');
      setMessage('Verification link sent to the new email address. Confirm it to finish updating.');
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      await reauthenticate();
      await deleteAllUserCloudData(user);
      await deleteUser(user);
      setConfirmDelete(false);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {user.photoURL ? (
            <img src={user.photoURL} alt={user.displayName || 'User'} className="w-14 h-14 rounded-2xl object-cover border border-cyan-400/40 shrink-0" />
          ) : (
            <div className="w-14 h-14 rounded-2xl btn-aurora flex items-center justify-center text-lg font-bold shrink-0">
              {(user.displayName || user.email || 'R').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
              {user.displayName || 'ResearchMind User'}
            </h1>
            <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
              {user.email} · {user.emailVerified ? 'Email verified' : 'Verification pending'}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
              Providers: {user.providerData.map((p) => p.providerId).join(', ')}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!user.emailVerified && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await sendVerificationEmailViaServer(user, 'verification_resend');
                  if (res.ok) setMessage('Verification email sent.');
                  else setError(res.error || 'Unable to send verification email.');
                } catch (err) {
                  setError(formatFirebaseAuthError(err));
                }
              }}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-amber-400/70 text-amber-800 dark:text-amber-300"
            >
              Send Verification Email
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle"
          >
            MFA &amp; Security Center
          </button>
          <button
            type="button"
            onClick={onExportWorkspaceJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle"
          >
            <Download className="w-3.5 h-3.5" /> Export Data
          </button>
          <button
            type="button"
            onClick={() => (onSignOut ? onSignOut() : void signOut(auth))}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-300/80 dark:border-rose-800 text-rose-700 dark:text-rose-400"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </section>

      {error && (
        <div className="glass-card rounded-xl border border-rose-400/50 p-3.5 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}
      {message && (
        <div className="glass-card rounded-xl border border-emerald-400/50 p-3.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {message}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-5">
        <form onSubmit={handleSaveProfile} className="glass-card rounded-2xl p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Profile &amp; Avatar</h2>
          <div className="space-y-1">
            <label className="font-medium text-slate-700 dark:text-slate-300">Display Name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
            />
          </div>
          <div className="space-y-1">
            <label className="font-medium text-slate-700 dark:text-slate-300">Research Bio (max 300 chars)</label>
            <textarea
              rows={2}
              maxLength={300}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="NLP & multi-agent systems researcher..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={busy} className="btn-aurora px-4 py-2 rounded-lg font-medium">
              Save Profile
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle cursor-pointer font-medium">
              <Upload className="w-3.5 h-3.5" /> Upload Avatar (PNG/JPG/WebP)
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
              />
            </label>
          </div>
        </form>

        <div className="glass-card rounded-2xl p-5 space-y-4 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Sensitive Account Changes (Reauthentication Required)</h2>
          {isPasswordUser && (
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password (required for changes below)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
            />
          )}
          <form onSubmit={handleChangePassword} className="flex flex-wrap gap-2">
            <input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="flex-1 min-w-[160px] px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
            />
            <button type="submit" disabled={busy || !newPassword} className="px-3.5 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle font-medium">
              Update Password
            </button>
          </form>
          <form onSubmit={handleChangeEmail} className="flex flex-wrap gap-2">
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="New email address"
              className="flex-1 min-w-[160px] px-3 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60"
            />
            <button type="submit" disabled={busy || !newEmail} className="px-3.5 py-2 rounded-lg border border-slate-300/80 dark:border-slate-700 glass-subtle font-medium">
              Change Email
            </button>
          </form>
          <div className="pt-3 border-t border-slate-200/50 dark:border-slate-800/60 space-y-2">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-medium hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" /> Permanently Delete Account &amp; Cloud Data
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-rose-700 dark:text-rose-300 font-medium">Confirm permanent deletion?</span>
                <button type="button" onClick={handleDeleteAccount} disabled={busy} className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-medium">
                  Yes, Delete Forever
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
