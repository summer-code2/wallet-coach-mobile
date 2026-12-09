import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  addToShopping,
  consumeOne,
  EMPTY_PANTRY,
  MAX_COOK_LOG,
  todayISO,
  type PantryItem,
  type PantryState,
  type ShoppingSource,
} from '@/domain/pantry';
import { itemFromName, type NewItem } from '@/domain/foods';
import { loadPantry, savePantry } from '@/native/pantry';
import { remindersAllowed, syncReminders } from '@/native/reminders';

/**
 * One copy of the inventory and the shopping list, above every reader.
 *
 * `ready` is false until storage has answered, and nothing is written before then: saving the
 * empty initial state would erase the inventory a slow read was about to return.
 *
 * Every action that removes something returns nothing to confirm — the screen shows an undo
 * toast instead, holding the `snapshot()` it took before acting. Asking "정말 삭제할까요?" before
 * every tap is the old pattern; letting the tap happen and offering 되돌리기 is the current one.
 */
export type { NewItem };

export type Pantry = {
  ready: boolean;
  items: PantryItem[];
  shopping: PantryState['shopping'];
  cooked: PantryState['cooked'];
  add: (item: NewItem) => void;
  addMany: (items: NewItem[]) => void;
  update: (id: string, patch: Partial<Omit<PantryItem, 'id'>>) => void;
  remove: (id: string) => void;
  /** 하나 먹음: down by one; when it runs out it goes on the shopping list. */
  consume: (id: string) => void;
  /** 다 먹음: leaves the fridge and goes on the shopping list. */
  finish: (id: string) => void;
  /** A recipe was cooked: one of each used item is consumed. */
  cook: (ids: string[], name: string) => void;
  addShopping: (name: string, source?: ShoppingSource, note?: string) => void;
  toggleShopping: (id: string) => void;
  removeShopping: (id: string) => void;
  clearDoneShopping: () => void;
  /** Moves every ticked shopping item into the fridge with its usual place and shelf life. */
  stockBought: () => number;
  snapshot: () => PantryState;
  restore: (state: PantryState) => void;
};

const PantryContext = createContext<Pantry | null>(null);

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter += 1).toString(36)}`;

export function PantryProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PantryState>(EMPTY_PANTRY);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    let live = true;
    void loadPantry().then((value) => {
      if (!live) return;
      loaded.current = true;
      setState(value);
      setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (loaded.current) void savePantry(state);
  }, [state]);

  /* Keep the morning reminders in step with the inventory. Only when notifications were already
     allowed — asking is the screen's job, after a tap, never a side effect of an edit. */
  useEffect(() => {
    if (!loaded.current) return;
    void remindersAllowed().then((on) => {
      if (on) void syncReminders(state.items);
    });
  }, [state.items]);

  const stamp = (item: NewItem): PantryItem => ({ ...item, id: newId(), addedAt: todayISO() });

  const add = useCallback((item: NewItem) => setState((s) => ({ ...s, items: [...s.items, stamp(item)] })), []);
  const addMany = useCallback(
    (items: NewItem[]) => setState((s) => ({ ...s, items: [...s.items, ...items.map(stamp)] })),
    [],
  );
  const update = useCallback<Pantry['update']>((id, patch) => {
    setState((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  }, []);
  const remove = useCallback((id: string) => {
    setState((s) => ({ ...s, items: s.items.filter((i) => i.id !== id) }));
  }, []);
  const consume = useCallback((id: string) => {
    setState((s) => {
      const { items, ranOut } = consumeOne(s.items, id);
      return { ...s, items, shopping: ranOut ? addToShopping(s.shopping, ranOut.name, newId(), 'finished') : s.shopping };
    });
  }, []);
  const finish = useCallback((id: string) => {
    setState((s) => {
      const item = s.items.find((i) => i.id === id);
      if (!item) return s;
      return {
        ...s,
        items: s.items.filter((i) => i.id !== id),
        shopping: addToShopping(s.shopping, item.name, newId(), 'finished'),
      };
    });
  }, []);
  const cook = useCallback((ids: string[], name: string) => {
    setState((s) => {
      let items = s.items;
      let shopping = s.shopping;
      for (const id of ids) {
        const next = consumeOne(items, id);
        items = next.items;
        if (next.ranOut) shopping = addToShopping(shopping, next.ranOut.name, newId(), 'finished');
      }
      return { items, shopping, cooked: [...s.cooked, { date: todayISO(), name }].slice(-MAX_COOK_LOG) };
    });
  }, []);
  const addShopping = useCallback((name: string, source: ShoppingSource = 'manual', note?: string) => {
    setState((s) => ({ ...s, shopping: addToShopping(s.shopping, name, newId(), source, note) }));
  }, []);
  const toggleShopping = useCallback((id: string) => {
    setState((s) => ({ ...s, shopping: s.shopping.map((i) => (i.id === id ? { ...i, done: !i.done } : i)) }));
  }, []);
  const removeShopping = useCallback((id: string) => {
    setState((s) => ({ ...s, shopping: s.shopping.filter((i) => i.id !== id) }));
  }, []);
  const clearDoneShopping = useCallback(() => {
    setState((s) => ({ ...s, shopping: s.shopping.filter((i) => !i.done) }));
  }, []);
  const stockBought = useCallback(() => {
    const bought = latest.current.shopping.filter((i) => i.done);
    if (!bought.length) return 0;
    const today = todayISO();
    setState((s) => ({
      ...s,
      items: [...s.items, ...s.shopping.filter((i) => i.done).map((i) => stamp(itemFromName(i.name, today)))],
      shopping: s.shopping.filter((i) => !i.done),
    }));
    return bought.length;
  }, []);
  const snapshot = useCallback(() => latest.current, []);
  const restore = useCallback((next: PantryState) => setState(next), []);

  const value = useMemo<Pantry>(
    () => ({
      ready,
      items: state.items,
      shopping: state.shopping,
      cooked: state.cooked,
      add,
      addMany,
      update,
      remove,
      consume,
      finish,
      cook,
      addShopping,
      toggleShopping,
      removeShopping,
      clearDoneShopping,
      stockBought,
      snapshot,
      restore,
    }),
    [ready, state, add, addMany, update, remove, consume, finish, cook, addShopping, toggleShopping, removeShopping, clearDoneShopping, stockBought, snapshot, restore],
  );
  return <PantryContext.Provider value={value}>{children}</PantryContext.Provider>;
}

export function usePantry(): Pantry {
  const value = useContext(PantryContext);
  if (!value) throw new Error('usePantry must be used inside PantryProvider');
  return value;
}
