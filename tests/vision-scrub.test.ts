import { describe, expect, it } from 'vitest';
import { __test } from '../server/ai/vision';

/**
 * The masking rule, pinned.
 *
 * This exists because of a bug that cost two live calls to find and looked, from the outside,
 * exactly like the model being unable to read dates: the card-number mask counted characters
 * rather than digits, so `2026-10-02` matched it, every date came back as `••••`, failed the
 * ISO check, and every transaction was silently dropped. The import reported "사진에서
 * 거래내역을 찾지 못했어요" while the model had read all fourteen rows perfectly.
 *
 * The lesson worth encoding is not "dates are special" — it is that a redaction pass over a
 * field that already has an exact format can only ever destroy data, so the two cases are
 * tested together.
 */
const { scrub } = __test;

describe('scrub', () => {
  it('masks something that is actually a card number', () => {
    expect(scrub('1234-5678-9012-3456')).toBe('••••');
    expect(scrub('1234 5678 9012 3456')).toBe('••••');
  });

  it('masks a long account number inside a merchant string', () => {
    expect(scrub('계좌 110-234-567890 이체')).toContain('••••');
  });

  it('leaves a date alone', () => {
    // The regression. Ten characters of digits and dashes, but only eight digits.
    expect(scrub('2026-10-02')).toBe('2026-10-02');
  });

  it('leaves ordinary merchant names alone', () => {
    expect(scrub('스타벅스 역삼점')).toBe('스타벅스 역삼점');
    expect(scrub('GS25 역삼점')).toBe('GS25 역삼점');
    expect(scrub('이마트24 1호점')).toBe('이마트24 1호점');
  });

  it('passes null through', () => {
    expect(scrub(null)).toBeNull();
  });

  it('caps runaway text', () => {
    expect(scrub('가'.repeat(300))?.length).toBe(80);
  });
});
