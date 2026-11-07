/**
 * Minimal declarations for SheetJS's `codepage`.
 *
 * The package ships no types. Only the two entry points this project uses are declared, so a
 * typo in a third one is still a compile error rather than `any`.
 */
declare module 'codepage' {
  export const utils: {
    decode(codePage: number, data: number[] | string | Uint8Array): string;
    encode(codePage: number, data: string, options?: unknown): number[];
  };
  export const SetD: unknown;
}
