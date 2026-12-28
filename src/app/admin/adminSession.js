import { onAuthStateChanged } from 'firebase/auth';
import { adminApi, getAdminAuth } from './api';

export function observeAdminSession(onChange) {
  let revision = 0;
  const unsubscribe = onAuthStateChanged(getAdminAuth(), user => {
    const current = ++revision;
    if (!user) {
      onChange({});
      return;
    }

    onChange({ loading: true });
    adminApi('session').then(actor => {
      if (current === revision) onChange({ actor });
    }).catch(error => {
      if (current === revision) onChange({ denied: error.message });
    });
  });

  return () => {
    revision++;
    unsubscribe();
  };
}
