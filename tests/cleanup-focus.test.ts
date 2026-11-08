import { describe, expect, it } from 'vitest';
import { classifyMerchant } from '../src/domain/categorize';
import { focusGroups, groupMerchants } from '../src/domain/cleanup';
import type { Transaction } from '../src/domain/transactions';

/**
 * What 정리하기 asks about, and what it should already know.
 *
 * Both of these come from one complaint — "gs25 씨유 세븐일레븐 이런게 뜨는데 이건 그냥
 * 자동으로 편의점으로 분류해" — and they turned out to be two separate faults with the same
 * symptom: one brand the classifier genuinely could not see, and a screen that asked about
 * brands it had already placed.
 */

const tx = (merchant: string, amount: number, category?: string): Transaction => ({
  date: '2026-10-02',
  merchant,
  amount,
  category: category ?? classifyMerchant(merchant) ?? '미분류',
  sourceRow: 0,
  sourceFile: 'statement.xlsx',
  kind: 'spend',
});

describe('convenience stores are recognised', () => {
  it.each([
    ['GS25 역삼점', '편의점'],
    ['세븐일레븐 선릉점', '편의점'],
    ['이마트24 강남', '편의점'],
    ['미니스톱 논현', '편의점'],
  ])('%s → %s', (merchant, expected) => {
    expect(classifyMerchant(merchant)).toBe(expected);
  });

  it('recognises a bare CU, which a substring keyword could not', () => {
    expect(classifyMerchant('CU 선릉점')).toBe('편의점');
    expect(classifyMerchant('씨유 역삼')).toBe('편의점');
  });

  it('does not fire on words that merely contain those letters', () => {
    // The reason `cu` cannot simply be added to the keyword list.
    expect(classifyMerchant('CUBE ENTERTAINMENT')).not.toBe('편의점');
    expect(classifyMerchant('큐캡슐커피')).not.toBe('편의점');
  });
});

describe('focusGroups', () => {
  it('asks about what it does not know, not about the biggest spender', () => {
    const groups = groupMerchants([
      // The month's largest line, and already classified.
      tx('이마트 역삼점', 240_000),
      tx('GS25 역삼점', 4_300),
      // Small, unrecognised, and the only thing the analysis is actually blocked on.
      tx('(주)제이에스테크', 9_900),
    ]);

    const { focus, rest } = focusGroups(groups);
    expect(focus.map((group) => group.label)).toEqual(['(주)제이에스테크']);
    expect(rest.map((group) => group.label)).toContain('이마트 역삼점');
    // Nothing is lost — everything is still reachable behind 더 보기.
    expect(focus.length + rest.length).toBe(groups.length);
  });

  it('falls back to spend order when everything is already classified', () => {
    const groups = groupMerchants([tx('이마트 역삼점', 240_000), tx('GS25 역삼점', 4_300)]);
    const { focus } = focusGroups(groups);
    expect(focus[0].label).toBe('이마트 역삼점');
  });
});
