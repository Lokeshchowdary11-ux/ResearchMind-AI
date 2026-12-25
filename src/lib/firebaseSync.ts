import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import type { User } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase';
import type {
  BackgroundThemeId,
  ResearchNote,
  ResearchProject,
  ResearchReport,
  SourceItem,
  ThemeMode,
  TopicMonitor,
} from '../types';

function safeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export const ALLOWED_THEME_MODES: ReadonlySet<ThemeMode> = new Set([
  'light',
  'dark',
  'system',
]);

export const ALLOWED_BACKGROUND_THEMES: ReadonlySet<BackgroundThemeId> = new Set([
  'neural',
  'scientific',
  'data',
  'knowledge',
  'cosmic',
  'minimal',
  'lab_ai',
  'lab_molecular',
  'lab_supercomputer',
  'lab_holographic',
  'lab_library',
  'lab_space',
]);

function sanitizeThemeMode(value?: ThemeMode): ThemeMode {
  return value && ALLOWED_THEME_MODES.has(value) ? value : 'system';
}

function sanitizeBackgroundTheme(value?: BackgroundThemeId): BackgroundThemeId {
  return value && ALLOWED_BACKGROUND_THEMES.has(value) ? value : 'lab_ai';
}

export async function ensureUserProfileInFirestore(
  user: User,
  prefs?: { themeMode?: ThemeMode; backgroundTheme?: BackgroundThemeId }
): Promise<void> {
  if (!user.emailVerified) return; // Enforce verified-email rule client-side too
  const profilePath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Researcher').slice(0, 80);
  const safeThemeMode = sanitizeThemeMode(prefs?.themeMode);
  const safeBgTheme = sanitizeBackgroundTheme(prefs?.backgroundTheme);

  try {
    const profileRef = doc(db, 'users', user.uid);
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      await setDoc(profileRef, {
        ownerId: user.uid,
        displayName,
        ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
        themeMode: safeThemeMode,
        backgroundTheme: safeBgTheme,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }

  const normalizedEmail = user.email?.trim().toLowerCase().slice(0, 160) || '';
  if (normalizedEmail.length < 3) return;

  try {
    const privateRef = doc(db, 'users', user.uid, 'private', 'info');
    const privSnap = await getDoc(privateRef);
    if (!privSnap.exists()) {
      await setDoc(privateRef, {
        ownerId: user.uid,
        email: normalizedEmail,
        emailVerified: Boolean(user.emailVerified),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = privSnap.data() as { email?: string; emailVerified?: boolean };
      if (existing.email !== normalizedEmail || Boolean(existing.emailVerified) !== Boolean(user.emailVerified)) {
        await updateDoc(privateRef, {
          email: normalizedEmail,
          emailVerified: Boolean(user.emailVerified),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function updateUserProfilePrefs(
  user: User,
  updates: {
    displayName?: string;
    bio?: string;
    photoURL?: string;
    themeMode?: ThemeMode;
    backgroundTheme?: BackgroundThemeId;
  }
): Promise<void> {
  if (!user.emailVerified) return;
  const path = `users/${user.uid}`;
  try {
    const profileRef = doc(db, 'users', user.uid);
    const snap = await getDoc(profileRef);
    const fields: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) fields.displayName = updates.displayName.trim().slice(0, 80) || 'Researcher';
    if (updates.bio !== undefined) fields.bio = updates.bio.trim().slice(0, 300);
    if (updates.photoURL !== undefined) fields.photoURL = updates.photoURL.slice(0, 500);
    if (updates.themeMode !== undefined) fields.themeMode = sanitizeThemeMode(updates.themeMode);
    if (updates.backgroundTheme !== undefined) fields.backgroundTheme = sanitizeBackgroundTheme(updates.backgroundTheme);

    if (!snap.exists()) {
      const fallbackName = (user.displayName || user.email?.split('@')[0] || 'Researcher').slice(0, 80);
      await setDoc(profileRef, {
        ownerId: user.uid,
        displayName: fallbackName,
        ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
        themeMode: 'system',
        backgroundTheme: 'lab_ai',
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, fields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncReportToFirestore(user: User, report: ResearchReport): Promise<void> {
  if (!user.emailVerified) return;
  const rid = safeId(report.id);
  const path = `users/${user.uid}/reports/${rid}`;
  try {
    const reportRef = doc(db, 'users', user.uid, 'reports', rid);
    const existing = await getDoc(reportRef);
    if (existing.exists()) {
      await updateDoc(reportRef, {
        title: report.title.slice(0, 240),
        executiveSummary: (report.executiveSummary || '').slice(0, 4000),
        markdown: report.markdown.slice(0, 180000),
        language: report.language.slice(0, 40),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(reportRef, {
        ownerId: user.uid,
        projectId: safeId(report.projectId || 'default'),
        title: report.title.slice(0, 240),
        query: report.query.slice(0, 2000),
        mode: report.mode.slice(0, 40),
        language: report.language.slice(0, 40),
        executiveSummary: (report.executiveSummary || '').slice(0, 4000),
        markdown: report.markdown.slice(0, 180000),
        sourceCount: report.sources.filter((s) => !s.isDuplicate).length,
        totalElapsedMs: Math.max(0, report.totalElapsedMs || 0),
        totalTokens: Math.max(0, report.totalTokens || 0),
        modelUsed: (report.modelUsed || '').slice(0, 80),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteReportFromFirestore(user: User, reportId: string): Promise<void> {
  if (!user.emailVerified) return;
  const rid = safeId(reportId);
  const path = `users/${user.uid}/reports/${rid}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'reports', rid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncNoteToFirestore(user: User, note: ResearchNote): Promise<void> {
  if (!user.emailVerified) return;
  const nid = safeId(note.id);
  const path = `users/${user.uid}/notes/${nid}`;
  try {
    const refDoc = doc(db, 'users', user.uid, 'notes', nid);
    const snap = await getDoc(refDoc);
    const cleanTags = (note.tags || []).slice(0, 10).map((t) => String(t).slice(0, 32));
    if (snap.exists()) {
      await updateDoc(refDoc, {
        title: note.title.slice(0, 160),
        content: note.content.slice(0, 20000),
        tags: cleanTags,
        ...(note.projectId ? { projectId: safeId(note.projectId) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        ownerId: user.uid,
        ...(note.projectId ? { projectId: safeId(note.projectId) } : {}),
        title: note.title.slice(0, 160),
        content: note.content.slice(0, 20000),
        tags: cleanTags,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncProjectToFirestore(user: User, project: ResearchProject): Promise<void> {
  if (!user.emailVerified) return;
  const pid = safeId(project.id);
  const path = `users/${user.uid}/projects/${pid}`;
  try {
    const refDoc = doc(db, 'users', user.uid, 'projects', pid);
    const snap = await getDoc(refDoc);
    if (snap.exists()) {
      await updateDoc(refDoc, {
        name: project.name.slice(0, 120),
        description: (project.description || '').slice(0, 600),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        ownerId: user.uid,
        name: project.name.slice(0, 120),
        description: (project.description || '').slice(0, 600),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncBookmarkToFirestore(user: User, src: SourceItem): Promise<void> {
  if (!user.emailVerified) return;
  const bid = safeId(src.id);
  const path = `users/${user.uid}/bookmarks/${bid}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'bookmarks', bid), {
      ownerId: user.uid,
      title: src.title.slice(0, 300),
      ...(src.url ? { url: src.url.slice(0, 1000) } : {}),
      ...(src.doi ? { doi: src.doi.slice(0, 160) } : {}),
      origin: src.origin.slice(0, 40),
      ...(typeof src.year === 'number' && src.year >= 0 ? { year: src.year } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncMonitorToFirestore(user: User, monitor: TopicMonitor): Promise<void> {
  if (!user.emailVerified) return;
  const mid = safeId(monitor.id);
  const path = `users/${user.uid}/monitors/${mid}`;
  try {
    const refDoc = doc(db, 'users', user.uid, 'monitors', mid);
    const snap = await getDoc(refDoc);
    const providers = (monitor.providers || []).slice(0, 5);
    if (snap.exists()) {
      await updateDoc(refDoc, {
        topic: monitor.topic.slice(0, 200),
        providers,
        enabled: Boolean(monitor.enabled),
        ...(monitor.lastCheckedAt ? { lastCheckedAt: monitor.lastCheckedAt.slice(0, 60) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(refDoc, {
        ownerId: user.uid,
        topic: monitor.topic.slice(0, 200),
        providers,
        enabled: Boolean(monitor.enabled),
        ...(monitor.lastCheckedAt ? { lastCheckedAt: monitor.lastCheckedAt.slice(0, 60) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listUserCloudMonitors(user: User): Promise<Array<{ id: string; topic: string; enabled: boolean; providers: string[]; lastCheckedAt?: string }>> {
  const path = `users/${user.uid}/monitors`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', user.uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        topic: String(data.topic || ''),
        enabled: Boolean(data.enabled),
        providers: Array.isArray(data.providers) ? data.providers.map(String) : ['arxiv', 'openalex'],
        lastCheckedAt: data.lastCheckedAt ? String(data.lastCheckedAt) : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchCloudReportCount(user: User): Promise<number> {
  const path = `users/${user.uid}/reports`;
  try {
    const q = query(collection(db, path), where('ownerId', '==', user.uid), limit(100));
    const snap = await getDocs(q);
    return snap.size;
  } catch {
    return 0;
  }
}

export async function uploadUserAvatar(user: User, file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Only PNG, JPEG, or WebP images are permitted for profile pictures.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Profile image must be 5 MB or smaller.');
  }
  const safeName = `avatar_${Date.now()}.${file.type.split('/')[1] === 'jpeg' ? 'jpg' : file.type.split('/')[1]}`;
  const storageRef = ref(storage, `users/${user.uid}/media/${safeName}`);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return getDownloadURL(storageRef);
}

export async function deleteUserAvatar(avatarUrl: string): Promise<void> {
  try {
    const storageRef = ref(storage, avatarUrl);
    await deleteObject(storageRef);
  } catch {
    // ignore missing or external Google URLs
  }
}

export async function deleteAllUserCloudData(user: User): Promise<void> {
  const subcollections = ['projects', 'reports', 'notes', 'bookmarks', 'collections', 'monitors'];
  for (const sub of subcollections) {
    const path = `users/${user.uid}/${sub}`;
    try {
      const q = query(collection(db, path), where('ownerId', '==', user.uid), limit(100));
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'private', 'info'));
    await deleteDoc(doc(db, 'users', user.uid));
  } catch {
    // doc may not exist
  }
}
