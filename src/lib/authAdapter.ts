import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { buildActionCodeSettings } from './emailActionHandler';

export type AuthProviderId = 'firebase' | 'supabase';

export interface AuthAdapterUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  provider: AuthProviderId;
}

export interface AuthAdapter {
  readonly provider: AuthProviderId;
  isConfigured(): boolean;
  register(email: string, password: string, displayName?: string): Promise<AuthAdapterUser>;
  login(email: string, password: string): Promise<AuthAdapterUser>;
  loginWithGoogle(): Promise<AuthAdapterUser>;
  sendVerification(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  logout(): Promise<void>;
  reauthenticate(password?: string): Promise<void>;
  deleteAccount(password?: string): Promise<void>;
  getIdToken(forceRefresh?: boolean): Promise<string | null>;
}

function mapFirebaseUser(u: User): AuthAdapterUser {
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    emailVerified: u.emailVerified,
    provider: 'firebase',
  };
}

/**
 * Primary active authentication adapter backed by Firebase Authentication.
 * Never silently switches providers or auto-merges accounts by email alone.
 */
export const firebaseAuthAdapter: AuthAdapter = {
  provider: 'firebase',
  isConfigured: () => Boolean(auth),
  async register(email, password, displayName) {
    if (!auth) throw new Error('Firebase Authentication is unavailable.');
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (displayName?.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 80) });
    }
    await sendEmailVerification(cred.user, buildActionCodeSettings('/login'));
    return mapFirebaseUser(cred.user);
  },
  async login(email, password) {
    if (!auth) throw new Error('Firebase Authentication is unavailable.');
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return mapFirebaseUser(cred.user);
  },
  async loginWithGoogle() {
    if (!auth) throw new Error('Firebase Authentication is unavailable.');
    const cred = await signInWithPopup(auth, googleProvider);
    return mapFirebaseUser(cred.user);
  },
  async sendVerification() {
    if (!auth?.currentUser) throw new Error('No active user session.');
    await sendEmailVerification(auth.currentUser, buildActionCodeSettings('/login'));
  },
  async sendPasswordReset(email) {
    if (!auth) throw new Error('Firebase Authentication is unavailable.');
    await sendPasswordResetEmail(auth, email.trim(), buildActionCodeSettings('/login'));
  },
  async logout() {
    if (auth) await signOut(auth);
  },
  async reauthenticate(password) {
    const user = auth?.currentUser;
    if (!user) throw new Error('No active user session.');
    const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
    if (hasPasswordProvider && user.email && password) {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
      return;
    }
    await reauthenticateWithPopup(user, googleProvider);
  },
  async deleteAccount(password) {
    const user = auth?.currentUser;
    if (!user) throw new Error('No active user session.');
    await this.reauthenticate(password);
    await deleteUser(user);
  },
  async getIdToken(forceRefresh = false) {
    const user = auth?.currentUser;
    if (!user) return null;
    try {
      return await user.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  },
};

/**
 * Controlled migration placeholder for Supabase Auth.
 * Remains strictly inactive until explicitly approved, provisioned, and migrated.
 */
export const supabaseAuthAdapter: AuthAdapter = {
  provider: 'supabase',
  isConfigured: () => false,
  async register() {
    throw new Error('Supabase Auth migration is not enabled. Firebase Authentication remains active.');
  },
  async login() {
    throw new Error('Supabase Auth migration is not enabled. Firebase Authentication remains active.');
  },
  async loginWithGoogle() {
    throw new Error('Supabase Auth migration is not enabled. Firebase Authentication remains active.');
  },
  async sendVerification() {
    throw new Error('Supabase Auth migration is not enabled.');
  },
  async sendPasswordReset() {
    throw new Error('Supabase Auth migration is not enabled.');
  },
  async logout() {
    // no-op
  },
  async reauthenticate() {
    throw new Error('Supabase Auth migration is not enabled.');
  },
  async deleteAccount() {
    throw new Error('Supabase Auth migration is not enabled.');
  },
  async getIdToken() {
    return null;
  },
};

export function getActiveAuthAdapter(): AuthAdapter {
  // Primary provider is strictly Firebase Auth; never auto-fallback to another provider on failure.
  return firebaseAuthAdapter;
}

export interface AuthProviderComparison {
  provider: string;
  mfaSupport: string;
  googleOAuth: string;
  databaseSecurityModel: string;
  selfHostedOption: string;
  migrationFit: string;
}

export const AUTH_PROVIDER_EVALUATION: AuthProviderComparison[] = [
  {
    provider: 'Firebase Auth (Active)',
    mfaSupport: 'SMS/TOTP (Identity Platform upgrade)',
    googleOAuth: 'Native (currently active)',
    databaseSecurityModel: 'Firestore & Storage Security Rules',
    selfHostedOption: 'Managed only',
    migrationFit: 'Primary — zero data migration needed; enable Email/Password in Console.',
  },
  {
    provider: 'Supabase Auth',
    mfaSupport: 'Built-in TOTP MFA',
    googleOAuth: 'Built-in OAuth/OIDC',
    databaseSecurityModel: 'PostgreSQL Row Level Security (RLS)',
    selfHostedOption: 'Yes (open source)',
    migrationFit: 'Best future relational migration target; map old Firebase UID via legacy_uid column.',
  },
  {
    provider: 'Auth0',
    mfaSupport: 'Full enterprise MFA/WebAuthn',
    googleOAuth: 'Native + Enterprise SAML/OIDC',
    databaseSecurityModel: 'JWT claims + backend RBAC',
    selfHostedOption: 'Managed only',
    migrationFit: 'Strong enterprise SSO option; higher ongoing cost at scale.',
  },
  {
    provider: 'Clerk',
    mfaSupport: 'Built-in TOTP/SMS/passkeys',
    googleOAuth: 'Native',
    databaseSecurityModel: 'JWT templates + backend RBAC',
    selfHostedOption: 'Managed only',
    migrationFit: 'Fast React DX; vendor lock-in for auth UI/sessions.',
  },
  {
    provider: 'Keycloak',
    mfaSupport: 'Built-in TOTP/WebAuthn',
    googleOAuth: 'Identity brokering (OIDC/SAML)',
    databaseSecurityModel: 'OIDC JWT claims + backend RBAC',
    selfHostedOption: 'Yes (Apache-2.0)',
    migrationFit: 'Ideal for strict institutional self-hosting; higher ops burden.',
  },
];
