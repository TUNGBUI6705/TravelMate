import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';

const demo = import.meta.env.VITE_ADMIN_EMULATOR === 'true';
const env = import.meta.env;
let adminAuth;

export function getAdminAuth() {
  if (adminAuth) return adminAuth;

  const app = initializeApp(demo ? { apiKey: 'demo-key', projectId: 'demo-travelmate' } : {
    apiKey: env.VITE_FIREBASE_API_KEY, projectId: env.VITE_FIREBASE_PROJECT_ID, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN
  }, 'travelmate-admin');
  const auth = getAuth(app);
  if (demo) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  adminAuth = auth;
  return adminAuth;
}

export async function adminApi(path, { method = 'GET', data, signal } = {}) {
  const token = await getAdminAuth().currentUser?.getIdToken();
  if (!token) throw new Error('Bạn cần đăng nhập.');
  const response = await fetch('/api/' + path, {
    method, signal, headers: { Authorization: 'Bearer ' + token,
      ...(data ? { 'Content-Type': 'application/json' } : {}) },
    body: data ? JSON.stringify(data) : undefined
  });
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(value.message || 'Không kết nối được với máy chủ quản trị.');
  return value;
}
