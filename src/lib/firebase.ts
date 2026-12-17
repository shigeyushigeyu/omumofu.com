// src/lib/firebase.ts
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import { app, auth, googleProvider } from './firebaseAuth';

export { app, auth, googleProvider };

// QUIC (UDP) プロトコルのブロック・タイムアウトエラー回避のためLong Pollingを強制
let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(app, {
    experimentalForceLongPolling: true,
  });
} catch {
  firestoreInstance = getFirestore(app);
}

export const db = firestoreInstance;
