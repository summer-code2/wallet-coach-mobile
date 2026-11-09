/*
 * Ported from the original web project (/root/wallet-coach/tests) to prove the mobile app
 * computes the same answers from the same files. Assertions are unchanged; only the import
 * paths and the browser `File` (now a plain { name, bytes } SourceFile) differ.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyMapping,
  detectMapping,
  mergeResults,
  parseTransactionFile,
  parseTransactionFiles,
  ParseError,
  readTable,
  type SourceFile,
} from '../src/domain/parse-file';
import { analyzeTransactions, normalizeDate, parseAmount } from '../src/domain/transactions';
import { isSpendingCategory } from '../src/domain/categorize';

/**
 * A fixture as the mobile parser takes it.
 *
 * The web build handed the parser a browser `File`; a phone has no such object, so the parser
 * now takes bytes plus a name. That is the only shape difference between the two code paths,
 * which is why every assertion below can stay exactly as it was.
 */
const fixture = (name: string, mimeType = 'text/csv'): SourceFile => ({
  name,
  bytes: new Uint8Array(readFileSync(resolve(import.meta.dirname, 'fixtures', name))),
  mimeType,
});

/** An arbitrary byte payload under a given filename, for the rejection cases. */
const raw = (name: string, body: string, mimeType: string): SourceFile => ({
  name,
  bytes: new Uint8Array(Buffer.from(body, 'utf8')),
  mimeType,
});

describe('normalizeDate', () => {
  it('accepts the spellings card exports use', () => {
    expect(normalizeDate('2026-10-05')).toBe('2026-10-05');
    expect(normalizeDate('2026.10.05')).toBe('2026-10-05');
    expect(normalizeDate('2026/10/5')).toBe('2026-10-05');
    expect(normalizeDate('20261005')).toBe('2026-10-05');
    expect(normalizeDate('2026-10-05 14:23:11')).toBe('2026-10-05');
    expect(normalizeDate('26.10.05')).toBe('2026-10-05');
    expect(normalizeDate('2026년 10월 5일')).toBe('2026-10-05');
  });

  it('rejects values that are not unambiguous dates', () => {
    expect(normalizeDate('10/05')).toBeNull();
    expect(normalizeDate('합계')).toBeNull();
    expect(normalizeDate('')).toBeNull();
    expect(normalizeDate('2026-02-30')).toBeNull();
    expect(normalizeDate('2026-13-01')).toBeNull();
  });
});

describe('parseAmount', () => {
  it('strips currency decoration and honours negatives', () => {
    expect(parseAmount('5,500')).toBe(5500);
    expect(parseAmount('₩12,000')).toBe(12000);
    expect(parseAmount('12000원')).toBe(12000);
    expect(parseAmount('-12,000')).toBe(-12000);
    expect(parseAmount('(12,000)')).toBe(-12000);
  });

  it('rejects non-numeric text', () => {
    expect(parseAmount('금액')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('12,0a0')).toBeNull();
  });
});

describe('canonical CSV', () => {
  it('parses every row and totals the spending', async () => {
    const { result } = await parseTransactionFile(fixture('simple.csv'));
    expect(result).not.toBeNull();
    expect(result!.transactions).toHaveLength(8);
    expect(result!.skipped).toHaveLength(0);

    const analysis = analyzeTransactions(result!.transactions);
    // 5500+4200+23000+5500+67400+18500+13500+6100
    expect(analysis.spendTotal).toBe(143700);
    expect(analysis.refundTotal).toBe(0);
    expect(analysis.netTotal).toBe(143700);
    expect(analysis.period).toEqual({ from: '2026-10-02', to: '2026-10-28' });
  });

  it('detects the repeated merchant and its total', async () => {
    const { result } = await parseTransactionFile(fixture('simple.csv'));
    const analysis = analyzeTransactions(result!.transactions);
    const starbucks = analysis.repeatedMerchants.find((item) => item.merchant === '스타벅스 강남점');
    expect(starbucks).toMatchObject({ count: 3, total: 17100 });
    expect(analysis.categories[0]).toMatchObject({ category: '장보기', total: 67400 });
  });
});

describe('Korean card CSV with banner rows', () => {
  it('finds the header row under the title banner and nets the refund', async () => {
    const { result } = await parseTransactionFile(fixture('shinhan-utf8.csv'));
    expect(result!.mapping.headerRow).toBe(3);
    expect(result!.source).toBe('auto');

    const analysis = analyzeTransactions(result!.transactions);
    // 5500+34900+5500+28700+21000 spend, 12000 refunded
    expect(analysis.spendTotal).toBe(95600);
    expect(analysis.refundTotal).toBe(12000);
    expect(analysis.netTotal).toBe(83600);
    expect(analysis.refundCount).toBe(1);
  });

  it('skips the 합계 summary row instead of failing the whole file', async () => {
    const { result } = await parseTransactionFile(fixture('shinhan-utf8.csv'));
    expect(result!.skipped).toHaveLength(1);
    expect(result!.skipped[0].reason).toContain('합계');
  });

  it('reads the same file when it is encoded in EUC-KR', async () => {
    const utf8 = await parseTransactionFile(fixture('shinhan-utf8.csv'));
    const eucKr = await parseTransactionFile(fixture('shinhan-euckr.csv'));
    // Only sourceFile differs, since the two fixtures are separate files on disk.
    const withoutFile = (result: typeof utf8) =>
      result.result!.transactions.map((item) => ({ ...item, sourceFile: '' }));
    expect(withoutFile(eucKr)).toEqual(withoutFile(utf8));
    expect(analyzeTransactions(eucKr.result!.transactions).netTotal).toBe(83600);
  });
});

describe('binary XLSX from a card export', () => {
  it('reads Korean headers, fills merged date cells and separates the cancellation', async () => {
    const { result } = await parseTransactionFile(
      fixture('hyundai.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    );
    expect(result!.mapping.headerRow).toBe(1);
    // Seven data rows; the 총 합계 summary row is skipped.
    expect(result!.transactions).toHaveLength(7);
    expect(result!.skipped.map((item) => item.reason)).toEqual([expect.stringContaining('합계')]);

    // The merged cell on the second 투썸플레이스 row must inherit the date above it.
    const twosome = result!.transactions.filter((item) => item.merchant === '투썸플레이스 삼성점');
    expect(twosome).toHaveLength(2);
    expect(twosome.every((item) => item.date === '2026-10-03')).toBe(true);

    const analysis = analyzeTransactions(result!.transactions);
    // 6800+6800+19500+3300+3300+2900 spend, 19500 cancelled
    expect(analysis.spendTotal).toBe(42600);
    expect(analysis.refundTotal).toBe(19500);
    expect(analysis.netTotal).toBe(23100);
  });

  it('reports the genuine duplicate charge without silently dropping it', async () => {
    const { result } = await parseTransactionFile(
      fixture('hyundai.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    );
    const analysis = analyzeTransactions(result!.transactions);
    // Two pairs: the CU double charge, and the 투썸 rows whose date came from the merged cell.
    expect(analysis.duplicateGroups).toHaveLength(2);
    expect(analysis.duplicateGroups).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ merchant: 'CU 선릉점', amount: 3300, count: 2 }),
        expect.objectContaining({ merchant: '투썸플레이스 삼성점', amount: 6800, count: 2 }),
      ]),
    );
    // Both rows stay in the totals: 3300 x 2 is still counted.
    expect(analysis.categories.find((item) => item.category === '편의점')?.total).toBe(6600);
  });
});

describe('여러 파일 합치기', () => {
  it('두 달 파일을 하나의 분석으로 합친다', async () => {
    const outcomes = await parseTransactionFiles([fixture('simple.csv'), fixture('next-month.csv')]);
    expect(outcomes.every((item) => item.status === 'ok')).toBe(true);

    const merged = mergeResults(outcomes.flatMap((item) => (item.status === 'ok' ? [item.result] : [])));
    expect(merged.files).toEqual(['simple.csv', 'next-month.csv']);
    expect(merged.transactions).toHaveLength(12); // 8 + 4

    const analysis = analyzeTransactions(merged.transactions);
    expect(analysis.spendTotal).toBe(143700 + 96700);
    // The merged period must span both files so weekly rates are computed over the real range.
    expect(analysis.period).toEqual({ from: '2026-10-02', to: '2026-11-21' });
  });

  it('합친 거래에 어느 파일에서 왔는지 표시한다', async () => {
    const outcomes = await parseTransactionFiles([fixture('simple.csv'), fixture('next-month.csv')]);
    const merged = mergeResults(outcomes.flatMap((item) => (item.status === 'ok' ? [item.result] : [])));
    expect(new Set(merged.transactions.map((item) => item.sourceFile))).toEqual(
      new Set(['simple.csv', 'next-month.csv']),
    );
  });

  it('읽을 수 있는 파일만 합치고 나머지는 사유와 함께 남긴다', async () => {
    const outcomes = await parseTransactionFiles([
      fixture('simple.csv'),
      raw('notes.pdf', '%PDF-1.4', 'application/pdf'),
      fixture('unknown-headers.csv'),
    ]);

    expect(outcomes[0].status).toBe('ok');
    expect(outcomes[1].status).toBe('error');
    expect(outcomes[2].status).toBe('needs-mapping');
    if (outcomes[1].status === 'error') expect(outcomes[1].message).toContain('지원하지 않는 파일 형식');
  });

  it('한 파일만 올리면 그대로 둔다', async () => {
    const outcomes = await parseTransactionFiles([fixture('simple.csv')]);
    const merged = mergeResults(outcomes.flatMap((item) => (item.status === 'ok' ? [item.result] : [])));
    expect(merged.files).toEqual(['simple.csv']);
    expect(merged.transactions).toHaveLength(8);
  });
});

describe('manual mapping path', () => {
  it('reports that automatic detection failed rather than guessing', async () => {
    const { table, result } = await parseTransactionFile(fixture('unknown-headers.csv'));
    expect(result).toBeNull();
    expect(detectMapping(table.rows)).toBeNull();
  });

  it('parses the file once the user points at the columns', async () => {
    const { table } = await parseTransactionFile(fixture('unknown-headers.csv'));
    const parsed = applyMapping(table, { headerRow: 0, date: 0, merchant: 1, amount: 3, category: 2 }, 'manual');
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.source).toBe('manual');
    expect(analyzeTransactions(parsed.transactions).spendTotal).toBe(20000);
  });

  it('refuses a mapping that points two fields at the same column', async () => {
    const { table } = await parseTransactionFile(fixture('unknown-headers.csv'));
    expect(() => applyMapping(table, { headerRow: 0, date: 0, merchant: 0, amount: 3, category: null }, 'manual')).toThrow(
      ParseError,
    );
  });
});

describe('error handling', () => {
  it('rejects an unsupported file type with a readable message', async () => {
    await expect(parseTransactionFile(raw('notes.pdf', 'hello', 'application/pdf'))).rejects.toThrow(
      /지원하지 않는 파일 형식/,
    );
  });

  it('rejects an empty file', async () => {
    await expect(readTable(raw('empty.csv', '', 'text/csv'))).rejects.toThrow(/비어 있습니다/);
  });

  it('reports when a mapped column holds no usable rows', async () => {
    const table = { rows: [['날짜', '사용처', '금액'], ['없음', '없음', '없음']] };
    expect(() => applyMapping(table, { headerRow: 0, date: 0, merchant: 1, amount: 2, category: null }, 'manual')).toThrow(
      /읽을 수 있는 거래가 없습니다/,
    );
  });
});

describe('a payment method is not a spending category', () => {
  /*
    What the user saw: the consultation opened with the analyst pointing at 일시불 as the thing
    they spent most on. 일시불 is how the card was charged — it is true of nearly every row — so
    it outweighed every real category and pushed 카페·편의점·쇼핑 out of the opening.

    Two separate routes fed it. A statement's 이용구분 column was being read as the 업종 column,
    and the screenshot reader picks the same word off the card app's own list view.
  */
  it('rejects the 일시불/할부 family and keeps real 업종 labels', () => {
    for (const method of ['일시불', '할부', '무이자할부', '신용', '체크', '승인', '취소', '3개월', '2회차']) {
      expect(isSpendingCategory(method)).toBe(false);
    }
    for (const method of ['할부 3개월', '일시불(국내)']) {
      expect(isSpendingCategory(method)).toBe(false);
    }
    for (const real of ['카페', '편의점', '쇼핑', '음식점', '생활', '온라인쇼핑']) {
      expect(isSpendingCategory(real)).toBe(true);
    }
    expect(isSpendingCategory(undefined)).toBe(false);
    expect(isSpendingCategory('  ')).toBe(false);
  });

  it('does not treat 이용구분 as the category column', () => {
    const rows = [
      ['이용일자', '가맹점명', '이용구분', '이용금액'],
      ['2026-10-02', '스타벅스 역삼점', '일시불', '5500'],
      ['2026-10-03', 'GS25 선릉점', '일시불', '3200'],
    ];
    const mapping = detectMapping(rows);
    expect(mapping?.category).toBeNull();

    // With no category column the merchant classifier runs, which is the right answer here.
    const parsed = applyMapping({ rows }, mapping!, 'auto', 'card.csv');
    expect(parsed.transactions.map((row) => row.category)).toEqual(['카페', '편의점']);
  });

  it('falls back to the merchant when a real 업종 column holds 일시불 anyway', () => {
    const rows = [
      ['이용일자', '가맹점명', '업종', '이용금액'],
      ['2026-10-02', '스타벅스 역삼점', '일시불', '5500'],
      ['2026-10-03', '알 수 없는 가게', '일시불', '9000'],
    ];
    const mapping = detectMapping(rows);
    expect(mapping?.category).toBe(2);

    const parsed = applyMapping({ rows }, mapping!, 'auto', 'card.csv');
    expect(parsed.transactions.map((row) => row.category)).toEqual(['카페', '미분류']);
  });
});
