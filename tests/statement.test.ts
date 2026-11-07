/*
 * Ported from the original web project (/root/wallet-coach/tests) to prove the mobile app
 * computes the same answers from the same files. Assertions are unchanged; only the import
 * paths and the browser `File` (now a plain { name, bytes } SourceFile) differ.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { classifyMerchant, unclassifiedMerchants } from '../src/domain/categorize';
import { parseTransactionFile } from '../src/domain/parse-file';
import { analyzeTransactions } from '../src/domain/transactions';

/**
 * A 현대카드 statement: extension .xls, bytes are an HTML table, and crucially there is
 * NO 업종/분류 column. Every transaction came out as 미분류 before merchant-based
 * classification existed.
 */
const statement = () => {
  const bytes = readFileSync(resolve(import.meta.dirname, 'fixtures', 'hyundai-statement.xls'));
  return {
    name: 'hyundai-statement.xls',
    bytes: new Uint8Array(bytes),
    mimeType: 'application/vnd.ms-excel',
  };
};

describe('현대카드 이용대금명세서 (.xls 확장자 + HTML 내용)', () => {
  it('HTML 테이블을 정상적으로 읽고 머리글 행을 찾는다', async () => {
    const { table, result } = await parseTransactionFile(statement());
    expect(result).not.toBeNull();
    // Two banner rows sit above the real header.
    expect(table.rows[result!.mapping.headerRow]).toContain('이용가맹점');
  });

  it('이용일·이용가맹점·이용금액을 각각 올바른 열에 매핑한다', async () => {
    const { table, result } = await parseTransactionFile(statement());
    const headers = table.rows[result!.mapping.headerRow];
    expect(headers[result!.mapping.date]).toBe('이용일');
    expect(headers[result!.mapping.merchant]).toBe('이용가맹점');
    expect(headers[result!.mapping.amount]).toBe('이용금액');
  });

  it('결제원금을 금액으로 잘못 쓰지 않는다', async () => {
    const { table, result } = await parseTransactionFile(statement());
    const headers = table.rows[result!.mapping.headerRow];
    expect(headers[result!.mapping.amount]).not.toBe('결제원금');
    // 하이마트 purchase: 이용금액 600,000 / 결제원금 100,000.
    const himart = result!.transactions.find((item) => item.merchant.includes('하이마트'));
    expect(himart?.amount).toBe(600000);
  });

  it('합계 행을 거래로 포함하지 않는다', async () => {
    const { result } = await parseTransactionFile(statement());
    expect(result!.transactions.some((item) => item.merchant === '합계')).toBe(false);
    expect(result!.skipped.some((item) => item.reason.includes('합계'))).toBe(true);
  });

  it('이전 달 할부 회차를 이번 달 지출로 중복 집계하지 않는다', async () => {
    const { result } = await parseTransactionFile(statement());
    // 삼성전자스토어 is 3회차 of a purchase made back in August.
    const carried = result!.transactions.find((item) => item.merchant.includes('삼성전자스토어'));
    expect(carried).toBeUndefined();
    expect(result!.skipped.some((item) => item.reason.includes('할부'))).toBe(true);

    // 하이마트 is 1회차, i.e. the purchase actually happened this period, so it counts once.
    expect(result!.transactions.filter((item) => item.merchant.includes('하이마트'))).toHaveLength(1);
  });

  it('명세서 청구월이 아니라 실제 이용일을 쓴다', async () => {
    const { result } = await parseTransactionFile(statement());
    const analysis = analyzeTransactions(result!.transactions);
    // The statement's 결제예정일 is 2026-11-15; no transaction may be dated from it.
    expect(analysis.period?.from.startsWith('2026-10')).toBe(true);
    expect(analysis.period?.to.startsWith('2026-10')).toBe(true);
  });

  it('거래 건수와 합계가 맞는다', async () => {
    const { result } = await parseTransactionFile(statement());
    // 14 data rows, minus the 3회차 carry-over = 13 transactions (합계 행은 별도로 제외).
    expect(result!.transactions).toHaveLength(13);
    const analysis = analyzeTransactions(result!.transactions);
    const expected =
      5500 + 4200 + 23000 + 5500 + 600000 + 9800 + 28700 + 13500 + 1550 + 67400 + 34900 + 18500 + 46000;
    expect(expected).toBe(858550);
    expect(analysis.spendTotal).toBe(858550);
  });
});

describe('가맹점명 기반 카테고리 자동 분류', () => {
  it('분류 열이 없어도 전부 미분류가 되지 않는다', async () => {
    const { result } = await parseTransactionFile(statement());
    const categories = new Set(result!.transactions.map((item) => item.category));
    expect(categories.size).toBeGreaterThan(1);
    const unclassified = result!.transactions.filter((item) => item.category === '미분류');
    expect(unclassified.length).toBeLessThan(result!.transactions.length / 2);
  });

  it('대표적인 가맹점을 올바른 카테고리로 분류한다', async () => {
    const { result } = await parseTransactionFile(statement());
    const find = (name: string) => result!.transactions.find((item) => item.merchant.includes(name))?.category;

    expect(find('스타벅스')).toBe('카페');
    expect(find('배달의민족')).toBe('배달');
    expect(find('지에스25')).toBe('편의점');
    expect(find('카카오T')).toBe('교통');
    expect(find('서울시메트로')).toBe('교통');
    expect(find('넷플릭스')).toBe('구독');
    expect(find('이마트')).toBe('장보기');
    expect(find('올리브영')).toBe('쇼핑');
    expect(find('쿠팡')).toBe('쇼핑');
  });

  it('알 수 없는 가맹점은 미분류로 남겨 사용자에게 물을 수 있게 한다', async () => {
    const { result } = await parseTransactionFile(statement());
    // A corporate entity name cannot be resolved by keywords; guessing would be worse than asking.
    expect(result!.transactions.find((item) => item.merchant.includes('제이엠컴퍼니'))?.category).toBe('미분류');
  });

  it('사용자에게 물어볼 미분류 가맹점을 금액순으로 알려준다', async () => {
    const { result } = await parseTransactionFile(statement());
    const pending = unclassifiedMerchants(result!.transactions);
    expect(pending.map((item) => item.merchant)).toContain('(주)제이엠컴퍼니');
    expect(pending[0].total).toBeGreaterThanOrEqual(pending[pending.length - 1].total);
  });

  // A stray non-Korean character in a keyword list normalized to an empty string, which
  // matched every merchant and labelled the whole file 외식.
  it('빈 문자열로 정규화되는 키워드가 모든 가맹점을 매칭하지 않는다', () => {
    expect(classifyMerchant('(주)제이엠컴퍼니')).toBeNull();
    expect(classifyMerchant('알수없는상호12345')).toBeNull();
    expect(classifyMerchant('')).toBeNull();
    expect(classifyMerchant('   ')).toBeNull();
  });

  it('분류가 특정 카테고리로 쏠리지 않는다', async () => {
    const { result } = await parseTransactionFile(statement());
    const counts = new Map<string, number>();
    for (const item of result!.transactions) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    // No single category may swallow the whole statement.
    for (const [, count] of counts) {
      expect(count).toBeLessThan(result!.transactions.length);
    }
    expect(counts.size).toBeGreaterThanOrEqual(5);
  });

  it('파일에 분류 열이 있으면 그 값을 우선한다', async () => {
    // simple.csv carries its own category column; merchant guessing must not override it.
    const bytes = readFileSync(resolve(import.meta.dirname, 'fixtures', 'simple.csv'));
    const { result } = await parseTransactionFile({
      name: 'simple.csv',
      bytes: new Uint8Array(bytes),
      mimeType: 'text/csv',
    });
    expect(result!.transactions.find((item) => item.merchant.includes('GS25'))?.category).toBe('편의점');
    expect(result!.transactions.find((item) => item.merchant.includes('넷플릭스'))?.category).toBe('구독');
  });
});
