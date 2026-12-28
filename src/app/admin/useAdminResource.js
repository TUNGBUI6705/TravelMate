import { useEffect, useState } from 'react';
import { adminApi } from './api';

export function useResource(path, revision = 0) {
  const [state,setState] = useState({ path:'',revision:-1,loading:true });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    adminApi(path,{ signal:controller.signal }).then(value => {
      if (!controller.signal.aborted) setState({ path,revision,value,loading:false });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ path,revision,error:error.message,loading:false });
    });
    return () => controller.abort();
  },[path,revision]);
  return state.path === path && state.revision === revision ? state : { loading:!!path };
}
