export const demoProject = 'demo-travelmate';
export const demoPassword = 'TravelMate-Demo-Local-2026';
export const accounts = {
  admin: { uid: 'demo-admin', email: 'admin@travelmate.test', name: 'Minh An', role: 'systemAdmin' },
  support: { uid: 'demo-support', email: 'support@travelmate.test', name: 'Hỗ trợ QA', role: 'supportReadOnly' },
  traveler: { uid: 'demo-member', email: 'traveler@travelmate.test', name: 'Khách QA' },
  analyst: { uid: 'demo-analyst', email: 'analyst@travelmate.test', name: 'Phân tích QA', role: 'analyst' }
};
export function requireDemo() {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099' ||
      process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') throw new Error('Script chỉ chạy cùng Auth và Firestore Emulator cục bộ.');
}
