import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { extractCloud, type CloudProgress } from '@/ocr/cloud';
import type { VisionSource } from '@/api/client';
import { extractMock } from '@/ocr/mock';
import { reconcile } from '@/ocr/reconcile';
import type { Extraction, ExtractedRow, Reconciled } from '@/ocr/types';
import type { PickedImage } from '@/native/images';

/**
 * The import flow's own state, separate from the session.
 *
 * It exists only between "the user picked some images" and "the user confirmed the rows", and
 * nothing outside that window should be able to see a half-reviewed statement. Keeping it apart
 * from `SessionProvider` also means an abandoned import leaves no trace in the analysis — the
 * user backs out of the modal and the whole thing is gone.
 */

export type ImportState = {
  images: PickedImage[];
  issuerName: string;
  /** Whether these are statement screens or the phone's message list. */
  source: VisionSource;
  extraction: Extraction | null;
  /** The reconciler's view of the rows, recomputed whenever the user edits one. */
  result: Reconciled | null;
  busy: boolean;
  error: string;
  /** Where the device is up to, so the reading screen can count rather than animate. */
  progress: CloudProgress | null;
};

type ImportApi = ImportState & {
  beginImages: (images: PickedImage[], issuerName: string, source?: VisionSource) => void;
  /**
   * Runs the extractor over the picked images. Safe to call once per entry into `reading`.
   *
   * `send` is the user's decision, taken on the consent screen and passed in rather than read
   * from storage here. It is the difference between opening the pictures and not: `true` sends
   * them to the model, `false` runs the demo stub. There is deliberately no default — a caller
   * that forgets to decide should not silently transmit somebody's statement.
   */
  run: (send: boolean) => Promise<void>;
  editRow: (id: string, patch: Partial<ExtractedRow>) => void;
  removeRow: (id: string) => void;
  reset: () => void;
};

const empty: ImportState = {
  images: [],
  issuerName: '',
  source: 'statement',
  extraction: null,
  result: null,
  busy: false,
  error: '',
  progress: null,
};

const Ctx = createContext<ImportApi | null>(null);

export function ImportProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ImportState>(empty);

  const beginImages = useCallback(
    (images: PickedImage[], issuerName: string, source: VisionSource = 'statement') => {
      setState({ ...empty, images, issuerName, source });
    },
    [],
  );

  /**
   * Extraction.
   *
   * Two extractors, and which one runs is the user's call, not a config flag: `extractCloud`
   * opens the pictures and sends them to the model, `extractMock` opens nothing and returns a
   * fixture. `extraction.source` travels with the rows either way, so every screen below can
   * tell the user which it was without this module remembering to pass a flag — and the demo
   * banner on the review screen keys off that field rather than off a boolean somebody could
   * forget to thread through.
   */
  const run = useCallback(
    async (send: boolean) => {
      setState((current) => ({ ...current, busy: true, error: '', progress: null }));
      try {
        const extraction = send
          ? await extractCloud(
              state.images,
              (progress) => setState((current) => ({ ...current, progress })),
              state.source,
            )
          : await extractMock(state.images.map((image) => ({ name: image.name })));
        setState((current) => ({
          ...current,
          busy: false,
          progress: null,
          extraction,
          result: reconcile(extraction.rows),
        }));
      } catch (cause) {
        setState((current) => ({
          ...current,
          busy: false,
          progress: null,
          error: cause instanceof Error ? cause.message : '이미지를 읽지 못했어요.',
        }));
      }
    },
    [state.images],
  );

  /**
   * A correction.
   *
   * The whole set is reconciled again rather than the one row patched in place: changing an
   * amount changes the sum, which changes whether this looks like a whole month, and editing a
   * date can turn a row into a duplicate of another. Re-running is cheap and cannot get out of
   * step with itself.
   */
  const editRow = useCallback((id: string, patch: Partial<ExtractedRow>) => {
    setState((current) => {
      if (!current.extraction) return current;
      const rows = current.extraction.rows.map((row) =>
        // A row the user has touched is no longer uncertain; they are the authority on it.
        row.id === id ? { ...row, ...patch, confidence: 1 } : row,
      );
      const extraction = { ...current.extraction, rows };
      return { ...current, extraction, result: reconcile(rows) };
    });
  }, []);

  const removeRow = useCallback((id: string) => {
    setState((current) => {
      if (!current.extraction) return current;
      const rows = current.extraction.rows.filter((row) => row.id !== id);
      const extraction = { ...current.extraction, rows };
      return { ...current, extraction, result: reconcile(rows) };
    });
  }, []);

  const reset = useCallback(() => setState(empty), []);

  const value = useMemo<ImportApi>(
    () => ({ ...state, beginImages, run, editRow, removeRow, reset }),
    [state, beginImages, run, editRow, removeRow, reset],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useImport(): ImportApi {
  const value = useContext(Ctx);
  if (!value) throw new Error('useImport must be used inside ImportProvider');
  return value;
}
