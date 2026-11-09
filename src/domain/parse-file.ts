import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import * as cptable from 'codepage';
import { classifyMerchant, isSpendingCategory } from './categorize';
import {
  extractTime,
  isCancelText,
  isSummaryText,
  normalizeDate,
  parseAmount,
  type SkippedRow,
  type Transaction,
} from './transactions';

export type CanonicalColumn = 'date' | 'merchant' | 'category' | 'amount' | 'installment';

/** Header spellings observed across Korean card and bank exports. */
const HEADER_ALIASES: Record<CanonicalColumn, string[]> = {
  date: ['date', '날짜', '거래일자', '거래일시', '거래일', '이용일자', '이용일시', '이용일', '승인일자', '승인일시', '승인일', '결제일자', '결제일시', '사용일자', '사용일시', '매출일자', '거래날짜'],
  merchant: ['merchant', '사용처', '가맹점명', '가맹점정보', '가맹점', '상호명', '상호', '이용가맹점', '이용처', '거래처', '적요', '내용', '거래내용', '사용내역', '가맹점이름'],
  /*
    업종 columns only.

    이용구분 / 거래구분 / 사용구분 used to be in this list, and in a Korean card statement those
    three hold 일시불, 할부 3개월, 승인, 취소 — the payment method, not the kind of purchase. A
    statement with such a column therefore came out with 일시불 as its largest category, and the
    consultation opened by pointing at it. `isSpendingCategory` is the backstop for a genuine
    업종 column that happens to carry one of those values; this is the fix for the column being
    picked in the first place.
  */
  category: ['category', '카테고리', '분류', '업종', '업종명', '가맹점업종', '이용가맹점업종'],
  // 이용금액 is the purchase amount. 결제원금/청구금액 are this statement's instalment slice and
  // are deliberately NOT listed, so an instalment plan is never mistaken for the purchase price.
  amount: ['amount', '금액', '이용금액', '사용금액', '결제금액', '승인금액', '거래금액', '매입금액', '출금액', '출금금액', '이용금액원'],
  installment: ['할부', '회차', '할부회차', '할부개월', '할부기간', '할부구분', '결제방법', '할부개월수'],
};

export type ParseResult = {
  transactions: Transaction[];
  skipped: SkippedRow[];
  mapping: ColumnMapping;
  headers: string[];
  /** How the mapping was produced, so the UI can tell the user what happened. */
  source: 'auto' | 'manual';
  /** Names of the files merged into this result, in upload order. */
  files: string[];
};

export type ColumnMapping = {
  /** Zero-based index into table.rows of the row holding the column headings. */
  headerRow: number;
  date: number;
  merchant: number;
  amount: number;
  category: number | null;
  /** 할부/회차 column, used to drop instalments carried over from an earlier purchase. */
  installment?: number | null;
};

export type TransactionTable = { rows: string[][] };

export class ParseError extends Error {}

/**
 * Reads a 할부/회차 cell such as "6개월/3회차", "3/6", "할부 2회차".
 * Returns null for 일시불 or anything that is not an instalment.
 */
export function parseInstalment(value: string): { round: number; total: number | null } | null {
  const text = value.trim();
  if (!text || /일시불|없음/.test(text)) return null;

  const round = text.match(/(\d+)\s*회차/);
  const months = text.match(/(\d+)\s*개월/);
  if (round) {
    return { round: Number(round[1]), total: months ? Number(months[1]) : null };
  }

  // "3/6" style: round / total months.
  const pair = text.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (pair) return { round: Number(pair[1]), total: Number(pair[2]) };

  return null;
}

const normalizeHeader = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9가-힣]/g, '');
const aliasEntries = Object.entries(HEADER_ALIASES) as [CanonicalColumn, string[]][];

function headerScore(text: string): number {
  const normalized = normalizeHeader(text);
  return aliasEntries.flatMap(([, aliases]) => aliases).filter((alias) => normalized.includes(normalizeHeader(alias))).length;
}

/**
 * Decodes bytes with a named code page, carried in JS rather than asked of the platform.
 *
 * The web build used `new TextDecoder('euc-kr')`. Hermes ships no legacy-encoding decoder, so on
 * a phone that constructor throws and every Korean header silently becomes mojibake: the file
 * then appears to have no 날짜 column and the user is pushed into manual mapping for a statement
 * that was perfectly readable. 65001 is UTF-8 and 949 is the CP949 superset of EUC-KR.
 */
const decodeWith = (codePage: number, bytes: Uint8Array): string =>
  cptable.utils.decode(codePage, bytes as unknown as number[]);

/** Card CSV exports are commonly EUC-KR; pick whichever decoding recognizes more known headers. */
function decodeCsv(bytes: Uint8Array): string {
  const utf8 = decodeWith(65001, bytes);
  try {
    const eucKr = decodeWith(949, bytes);
    return headerScore(eucKr) > headerScore(utf8) ? eucKr : utf8;
  } catch {
    return utf8;
  }
}

/**
 * The same table, handed to SheetJS.
 *
 * .xls files from Korean card sites store their strings in CP949 too, and SheetJS only decodes
 * them when a code-page table has been registered. Without this the merchant column of an older
 * .xls reads as mojibake even though the CSV path works.
 */
XLSX.set_cptable(cptable);

function resolveColumns(headers: string[]): Partial<Record<CanonicalColumn, number>> {
  const candidates = headers.map((header, index) => ({ index, normalized: normalizeHeader(header) })).filter(({ normalized }) => normalized);
  const used = new Set<number>();
  const resolved: Partial<Record<CanonicalColumn, number>> = {};
  // Exact matches first so a precise header wins over a loose substring hit on another column.
  for (const pass of ['exact', 'loose'] as const) {
    for (const [canonical, aliases] of aliasEntries) {
      if (resolved[canonical] !== undefined) continue;
      const normalizedAliases = aliases.map(normalizeHeader);
      const match = candidates.find(({ index, normalized }) =>
        !used.has(index) &&
        (pass === 'exact'
          ? normalizedAliases.includes(normalized)
          : normalizedAliases.some((alias) => normalized.includes(alias) || alias.includes(normalized))));
      if (match) {
        resolved[canonical] = match.index;
        used.add(match.index);
      }
    }
  }
  return resolved;
}

/** Scans the first rows for the real table header, which card exports bury under title/period banners. */
export function detectMapping(rows: string[][]): ColumnMapping | null {
  let bestMapping: ColumnMapping | null = null;
  let bestScore = 0;

  rows.slice(0, 30).forEach((row, index) => {
    const resolved = resolveColumns(row);
    if (resolved.date === undefined || resolved.merchant === undefined || resolved.amount === undefined) return;
    const score = 3 + (resolved.category === undefined ? 0 : 1);
    if (score > bestScore) {
      bestScore = score;
      bestMapping = {
        headerRow: index,
        date: resolved.date,
        merchant: resolved.merchant,
        amount: resolved.amount,
        category: resolved.category ?? null,
        installment: resolved.installment ?? null,
      };
    }
  });

  return bestMapping;
}

export function applyMapping(
  table: TransactionTable,
  mapping: ColumnMapping,
  source: 'auto' | 'manual',
  fileName = '',
): ParseResult {
  const headers = table.rows[mapping.headerRow];
  if (!headers) throw new ParseError('표 머리글 행을 찾지 못했습니다. 머리글이 있는 행을 직접 선택해 주세요.');

  const picked = [mapping.date, mapping.merchant, mapping.amount, ...(mapping.category === null ? [] : [mapping.category])];
  if (picked.some((index) => !Number.isInteger(index) || index < 0) || new Set(picked).size !== picked.length) {
    throw new ParseError('날짜·사용처·금액에는 서로 다른 열을 선택해 주세요.');
  }

  const transactions: Transaction[] = [];
  const skipped: SkippedRow[] = [];

  table.rows.slice(mapping.headerRow + 1).forEach((row, offset) => {
    const sourceRow = mapping.headerRow + offset + 2; // 1-based, and the header row itself occupies one line.
    const cell = (index: number | null) => (index === null ? '' : (row[index] ?? '').trim());

    if (!row.some((value) => value.trim())) return; // Blank spacer rows are not worth reporting.

    const rowText = row.join(' ');
    if (isSummaryText(rowText) && !normalizeDate(cell(mapping.date))) {
      skipped.push({ sourceRow, reason: '합계·요약 행으로 보여 제외했습니다.' });
      return;
    }

    const date = normalizeDate(cell(mapping.date));
    const merchant = cell(mapping.merchant);
    const rawAmount = cell(mapping.amount);
    const amount = parseAmount(rawAmount);

    if (!date) {
      skipped.push({ sourceRow, reason: `날짜를 읽을 수 없습니다${cell(mapping.date) ? ` (값: ${cell(mapping.date)})` : ''}.` });
      return;
    }
    if (!merchant) {
      skipped.push({ sourceRow, reason: '사용처가 비어 있습니다.' });
      return;
    }
    if (amount === null) {
      skipped.push({ sourceRow, reason: `금액을 숫자로 읽을 수 없습니다${rawAmount ? ` (값: ${rawAmount})` : ''}.` });
      return;
    }
    if (amount === 0) {
      skipped.push({ sourceRow, reason: '금액이 0원입니다.' });
      return;
    }

    // An instalment beyond the first is a slice of a purchase already counted in an earlier
    // statement. Including it would double-count that purchase across months.
    const instalment = parseInstalment(cell(mapping.installment ?? null));
    if (instalment && instalment.round > 1) {
      skipped.push({
        sourceRow,
        reason: `이전에 구매한 할부 ${instalment.round}회차라 이번 지출로 세지 않았습니다.`,
      });
      return;
    }

    // A cancellation is signalled either by a negative amount or by a 취소/환불 marker anywhere in the row.
    const cancelled = amount < 0 || isCancelText(rowText);

    /* Statements from several issuers carry no 업종 column; fall back to the merchant name.
       A column that does exist can still hold 일시불 or 할부 3개월 rather than a 업종 — that is
       a payment method, and letting it through made it the month's largest category. */
    const stated = cell(mapping.category);
    const category = (isSpendingCategory(stated) ? stated : '') || classifyMerchant(merchant) || '미분류';

    // 이용일시 columns carry a clock time; 이용일 columns do not. Kept when present.
    const time = extractTime(cell(mapping.date));

    transactions.push({
      date,
      ...(time ? { time } : {}),
      merchant,
      category,
      amount: cancelled ? -Math.abs(amount) : amount,
      sourceRow,
      sourceFile: fileName,
      kind: cancelled ? 'refund' : 'spend',
    });
  });

  if (transactions.length === 0) {
    throw new ParseError(
      skipped.length
        ? `읽을 수 있는 거래가 없습니다. ${skipped.length}개 행을 건너뛰었습니다. 머리글 행과 열 선택을 확인해 주세요.`
        : '파일에 거래내역이 없습니다. 이용내역이 포함된 파일인지 확인해 주세요.',
    );
  }

  return { transactions, skipped, mapping, headers, source, files: fileName ? [fileName] : [] };
}

function parseCsvMatrix(text: string): string[][] {
  if (!text.trim()) throw new ParseError('파일이 비어 있습니다. 이용내역이 포함된 파일을 선택해 주세요.');
  const parsed = Papa.parse<string[]>(text, { header: false, skipEmptyLines: true, delimitersToGuess: [',', '\t', ';', '|'] });
  // Papa reports per-row recoverable issues; only fail when nothing usable came back.
  if (!parsed.data.length) throw new ParseError('CSV 형식을 읽지 못했습니다. 파일을 다시 내려받아 주세요.');
  return parsed.data.map((row) => (Array.isArray(row) ? row.map((value) => String(value ?? '')) : []));
}

const excelCell = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    // SheetJS builds these at local midnight, so read local components. Using the UTC ones
    // shifted every date back a day in timezones ahead of UTC (KST): 10-02 became 10-01.
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  return String(value);
};

/**
 * One file to read, as bytes.
 *
 * The browser handed this layer a `File`; a phone has no such object. `mimeType` is carried
 * because the document picker reports it and some Android providers hand back a name with no
 * extension at all, which is the only case where the type is what tells us this is a CSV.
 */
export type SourceFile = { name: string; bytes: Uint8Array; mimeType?: string };

export async function readTable(file: SourceFile): Promise<TransactionTable> {
  const extension = file.name.toLowerCase().split('.').pop() ?? '';
  const buffer = file.bytes;

  if (buffer.byteLength === 0) throw new ParseError('파일이 비어 있습니다.');
  if (buffer.byteLength > 15 * 1024 * 1024) throw new ParseError('파일이 너무 큽니다. 15MB 이하 파일을 올려 주세요.');

  if (extension === 'csv' || extension === 'txt' || file.mimeType === 'text/csv') {
    return { rows: parseCsvMatrix(decodeCsv(buffer)) };
  }

  if (extension !== 'xlsx' && extension !== 'xls') {
    throw new ParseError('지원하지 않는 파일 형식입니다. CSV, XLSX, XLS 파일을 올려 주세요.');
  }

  let workbook: XLSX.WorkBook;
  try {
    // Some card sites serve an HTML table named .xls. Their malformed "</td   >" tags would otherwise
    // merge a cell into the next column, so normalize the stray whitespace before parsing.
    const asText = decodeWith(65001, buffer);
    if (/^\s*(<!doctype html|<html|<table)/i.test(asText.trimStart())) {
      workbook = XLSX.read(asText.replace(/<\/(td|tr|table)\s+>/gi, '</$1>'), { type: 'string', cellDates: true });
    } else {
      workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    }
  } catch {
    throw new ParseError('엑셀 파일을 읽지 못했습니다. 파일이 손상되었거나 암호로 보호되어 있는지 확인해 주세요.');
  }

  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new ParseError('엑셀 파일에 시트가 없습니다.');

  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: true }).map((row) => row.map(excelCell));

  // sheet_to_json fills only the anchor cell of a merged range; card exports often merge a date or
  // merchant down a column, so copy the anchor value across the range.
  for (const merge of sheet['!merges'] ?? []) {
    const anchor = rows[merge.s.r]?.[merge.s.c] ?? '';
    for (let r = merge.s.r; r <= merge.e.r; r += 1) {
      const row = rows[r];
      if (!row) continue;
      for (let c = merge.s.c; c <= merge.e.c; c += 1) {
        if (r === merge.s.r && c === merge.s.c) continue;
        while (row.length <= c) row.push('');
        row[c] = anchor;
      }
    }
  }

  if (!rows.length) throw new ParseError('엑셀 파일에 내용이 없습니다.');
  return { rows };
}

/** Full automatic path: read the file and map its columns, or report that manual mapping is needed. */
export async function parseTransactionFile(file: SourceFile): Promise<{ table: TransactionTable; result: ParseResult | null }> {
  const table = await readTable(file);
  const mapping = detectMapping(table.rows);
  if (!mapping) return { table, result: null };
  return { table, result: applyMapping(table, mapping, 'auto', file.name) };
}

/** One file's outcome inside a multi-file upload. */
export type FileOutcome =
  | { fileName: string; status: 'ok'; result: ParseResult }
  | { fileName: string; status: 'needs-mapping'; table: TransactionTable }
  | { fileName: string; status: 'error'; message: string };

/**
 * Merges several uploaded files into a single analysis. Card sites cap each export at one
 * statement period, so covering a few months means uploading a few files.
 */
export function mergeResults(results: ParseResult[]): ParseResult {
  if (results.length === 0) throw new ParseError('읽을 수 있는 파일이 없습니다.');
  if (results.length === 1) return results[0];

  const transactions = results.flatMap((item) => item.transactions).sort((a, b) => a.date.localeCompare(b.date));
  return {
    transactions,
    skipped: results.flatMap((item) => item.skipped),
    // The mapping and headers describe the first file; later files may differ, which is why
    // each transaction also carries its own sourceFile.
    mapping: results[0].mapping,
    headers: results[0].headers,
    source: results.some((item) => item.source === 'manual') ? 'manual' : 'auto',
    files: results.flatMap((item) => item.files),
  };
}

/** Reports genuine progress: called once per file as it finishes, never on a timer. */
export type FileProgress = (done: number, total: number, fileName: string) => void;

export async function parseTransactionFiles(files: SourceFile[], onProgress?: FileProgress): Promise<FileOutcome[]> {
  const outcomes: FileOutcome[] = [];
  for (const [index, file] of files.entries()) {
    try {
      const { table, result } = await parseTransactionFile(file);
      outcomes.push(result ? { fileName: file.name, status: 'ok', result } : { fileName: file.name, status: 'needs-mapping', table });
    } catch (cause) {
      outcomes.push({
        fileName: file.name,
        status: 'error',
        message: cause instanceof ParseError ? cause.message : '파일을 읽지 못했습니다.',
      });
    }
    onProgress?.(index + 1, files.length, file.name);
    // Yield to the browser so the progress actually paints between files.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return outcomes;
}
