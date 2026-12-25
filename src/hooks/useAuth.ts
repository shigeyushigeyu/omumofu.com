import { useState, useEffect } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebaseAuth';

export function useAuth() {
  const [currentUser, setCurrentUser] = useState<User | null>(() => auth.currentUser);
  const [loading, setLoading] = useState<boolean>(() => auth.currentUser === null);

  useEffect(() => {
    let settled = false;
    const fallbackTimer = window.setTimeout(() => {
      if (!settled) {
        setCurrentUser(auth.currentUser);
        setLoading(false);
      }
    }, 2000);

    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        settled = true;
        window.clearTimeout(fallbackTimer);
        setCurrentUser(user);
        setLoading(false);
      },
      () => {
        settled = true;
        window.clearTimeout(fallbackTimer);
        setLoading(false);
      }
    );

    return () => {
      window.clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, []);

  return { currentUser, loading };
}
