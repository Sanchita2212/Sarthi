import { useCallback, useState } from 'react';

export function useApiRequest(client) {
  const [state, setState] = useState({ data: null, error: null, loading: false });

  const run = useCallback(async (path, options) => {
    setState({ data: null, error: null, loading: true });
    try {
      const data = await client.request(path, options);
      setState({ data, error: null, loading: false });
      return data;
    } catch (error) {
      setState({ data: null, error, loading: false });
      throw error;
    }
  }, [client]);

  return { ...state, run };
}
