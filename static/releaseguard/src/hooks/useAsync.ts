import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../services/api';

/** The four states any asynchronous load can be in. */
export type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: ApiError };

function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError('INTERNAL_ERROR', 'Something went wrong. Please try again.');
}

/**
 * Runs `load` whenever `key` changes (or `run()` is called) and tracks its
 * state. Results from an outdated request (e.g. the user switched release
 * while it was loading) are discarded, so the UI never shows mismatched data.
 *
 * Pass `key = null` to stay idle.
 */
export function useAsync<T>(key: string | null, load: () => Promise<T>): AsyncState<T> & { reload: () => void } {
  const [state, setState] = useState<AsyncState<T>>({ status: 'idle' });
  const requestId = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  const run = useCallback(() => {
    if (key === null) {
      setState({ status: 'idle' });
      return;
    }
    const id = ++requestId.current;
    setState({ status: 'loading' });
    loadRef
      .current()
      .then((data) => {
        if (id === requestId.current) setState({ status: 'success', data });
      })
      .catch((error: unknown) => {
        if (id === requestId.current) setState({ status: 'error', error: toApiError(error) });
      });
  }, [key]);

  useEffect(() => {
    run();
  }, [run]);

  return { ...state, reload: run };
}

/**
 * Like useAsync, but only runs when `execute()` is called (for actions such
 * as "Analyze release"). `reset()` returns to idle.
 */
export function useAction<A extends unknown[], T>(action: (...args: A) => Promise<T>) {
  const [state, setState] = useState<AsyncState<T>>({ status: 'idle' });
  const requestId = useRef(0);
  const actionRef = useRef(action);
  actionRef.current = action;

  const execute = useCallback(async (...args: A): Promise<T | undefined> => {
    const id = ++requestId.current;
    setState({ status: 'loading' });
    try {
      const data = await actionRef.current(...args);
      if (id === requestId.current) setState({ status: 'success', data });
      return data;
    } catch (error) {
      if (id === requestId.current) setState({ status: 'error', error: toApiError(error) });
      return undefined;
    }
  }, []);

  const reset = useCallback(() => {
    requestId.current += 1;
    setState({ status: 'idle' });
  }, []);

  return { state, execute, reset };
}
