import { createContext, useMemo, useState } from 'react';

export interface FoldState {
  readonly openId: string | null;
  readonly setOpenId: (id: string | null) => void;
}

export const FoldContext = createContext<FoldState | null>(null);

/** Which block of a left panel is open. One at a time, so a panel stays short. */
export function useFolds(initial: string | null): FoldState {
  const [openId, setOpenId] = useState(initial);
  return useMemo(() => ({ openId, setOpenId }), [openId]);
}
