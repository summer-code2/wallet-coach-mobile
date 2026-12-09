import { describe, expect, it } from 'vitest';
import type { PantryItem, ShoppingItem } from '../src/domain/pantry';
import {
  addDays,
  expiryDigest,
  lineToItem,
  planInput,
  sanitizePlan,
  sanitizeReceiptLines,
} from '../src/domain/pantry-ai';
import { sanitizePlanRequest, sanitizeReceiptRequest, PantryRequestError } from '../server/ai/pantry';

const TODAY = '2026-11-21';

const item = (name: string, expires: string | null, over: Partial<PantryItem> = {}): PantryItem => ({
  id: name,
  name,
  quantity: 1,
  unit: '개',
  place: 'fridge',
  category: 'etc',
  expires,
  addedAt: '2026-11-15',
  ...over,
});
const shop = (name: string, done = false): ShoppingItem => ({ id: name, name, done });

describe('addDays', () => {
  it('crosses month and year ends and leap days', () => {
    expect(addDays('2026-11-21', 7)).toBe('2026-11-28');
    expect(addDays('2026-11-28', 5)).toBe('2026-12-03');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
  it('refuses a malformed date instead of producing Invalid Date', () => {
    expect(() => addDays('2026-13-01', 1)).toThrow();
  });
});

describe('sanitizeReceiptLines', () => {
  it('drops nameless lines and non-objects, and repairs the rest', () => {
    const out = sanitizeReceiptLines([
      { name: '  우유 ', quantity: 2, unit: '팩', place: 'fridge', category: 'dairy', shelfDays: 7, confidence: 0.9 },
      { name: '', quantity: 1 },
      null,
      'x',
      { name: '두부', quantity: -3, unit: '', place: 'garage', category: 'mystery', shelfDays: 0, confidence: 5 },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ name: '우유', quantity: 2, unit: '팩', place: 'fridge', category: 'dairy', shelfDays: 7 });
    // Bad quantity → 1, unknown place/category → neutral, impossible shelf life → unknown, bad confidence → 0.5.
    expect(out[1]).toMatchObject({ name: '두부', quantity: 1, unit: '개', place: 'fridge', category: 'etc', shelfDays: null, confidence: 0.5 });
  });

  it('caps absurd shelf lives and list length', () => {
    expect(sanitizeReceiptLines([{ name: '꿀', shelfDays: 99999 }])[0].shelfDays).toBe(365);
    const many = Array.from({ length: 100 }, (_, i) => ({ name: `재료${i}` }));
    expect(sanitizeReceiptLines(many)).toHaveLength(40);
  });

  it('returns nothing for a non-array', () => {
    expect(sanitizeReceiptLines(undefined)).toEqual([]);
    expect(sanitizeReceiptLines({ items: [] })).toEqual([]);
  });
});

describe('lineToItem', () => {
  it('computes the expiry in code from shelf days', () => {
    const [line] = sanitizeReceiptLines([{ name: '우유', shelfDays: 7 }]);
    expect(lineToItem(line, TODAY).expires).toBe('2026-11-28');
  });
  it('leaves the date empty when the shelf life is unknown', () => {
    const [line] = sanitizeReceiptLines([{ name: '소금' }]);
    expect(lineToItem(line, TODAY).expires).toBeNull();
  });
});

describe('planInput', () => {
  it('states days left itself and puts the soonest first', () => {
    const text = planInput([item('요거트', '2026-11-30'), item('두부', '2026-11-22')], [shop('계란')], TODAY);
    expect(text.indexOf('두부')).toBeLessThan(text.indexOf('요거트'));
    expect(text).toContain('두부 1개 (냉장, 1일 남음)');
    expect(text).toContain('- 계란');
  });
  it('says so when the fridge is empty', () => {
    expect(planInput([], [], TODAY)).toContain('(비어 있음)');
  });
  it('sends no ids', () => {
    expect(planInput([item('두부', null, { id: 'secret-id' })], [], TODAY)).not.toContain('secret-id');
  });
});

describe('sanitizePlan', () => {
  const stock = [item('두부', '2026-11-22'), item('계란', '2026-12-10'), item('우유', '2026-11-20')];

  it('keeps only "먼저 먹을 것" that is actually in the fridge', () => {
    const plan = sanitizePlan(
      { summary: '요약', useSoon: [{ name: '두부', idea: '된장찌개' }, { name: '연어', idea: '구이' }], buy: [] },
      stock,
      [],
      TODAY,
    );
    expect(plan.useSoon.map((u) => u.name)).toEqual(['두부']);
  });

  it('does not recommend buying what is already in stock and fresh', () => {
    const plan = sanitizePlan(
      { useSoon: [], buy: [{ name: '계란', quantity: '10개', reason: 'x' }, { name: '대파', quantity: '1단', reason: 'y' }] },
      stock,
      [],
      TODAY,
    );
    expect(plan.buy.map((b) => b.name)).toEqual(['대파']);
  });

  it('still allows re-buying something that has expired or is about to', () => {
    const plan = sanitizePlan({ useSoon: [], buy: [{ name: '우유', quantity: '1L', reason: '기한 지남' }] }, stock, [], TODAY);
    expect(plan.buy.map((b) => b.name)).toEqual(['우유']);
  });

  it('skips what is already waiting on the shopping list, and duplicates', () => {
    const plan = sanitizePlan(
      { useSoon: [], buy: [{ name: '대파' }, { name: ' 대파 ' }, { name: '양파' }] },
      stock,
      [shop('양파')],
      TODAY,
    );
    expect(plan.buy.map((b) => b.name)).toEqual(['대파']);
  });

  it('survives garbage', () => {
    expect(sanitizePlan(null, stock, [], TODAY)).toEqual({ summary: '', useSoon: [], buy: [] });
    expect(sanitizePlan({ useSoon: 'x', buy: [1, null] }, stock, [], TODAY).buy).toEqual([]);
  });
});

describe('expiryDigest', () => {
  it('is null when nothing needs attention, so no empty ping is sent', () => {
    expect(expiryDigest([item('쌀', '2027-03-01'), item('소금', null)], TODAY)).toBeNull();
    expect(expiryDigest([], TODAY)).toBeNull();
  });

  it('words the same item differently as the days pass', () => {
    const stock = [item('두부', '2026-11-24')];
    expect(expiryDigest(stock, TODAY)?.title).toContain('3일 안에');
    expect(expiryDigest(stock, '2026-11-25')?.title).toContain('기한이 지난');
  });

  it('names at most three, soonest first, and counts the rest', () => {
    const stock = ['a', 'b', 'c', 'd', 'e'].map((n, i) => item(n, addDays(TODAY, i - 1)));
    const digest = expiryDigest(stock, TODAY)!;
    expect(digest.body.startsWith('a, b, c')).toBe(true);
    expect(digest.body).toContain('외 2개');
    expect(digest.expired).toBe(1);
  });
});

describe('server request validation', () => {
  it('accepts only base64 for the receipt image', () => {
    expect(sanitizeReceiptRequest({ base64: 'QUJD' })).toEqual({ base64: 'QUJD' });
    for (const bad of [null, [], {}, { base64: '' }, { base64: 'data:image/jpeg;base64,AAA' }, { base64: 5 }]) {
      expect(() => sanitizeReceiptRequest(bad)).toThrow(PantryRequestError);
    }
  });

  it('rejects a plan request without a real date or with too many items', () => {
    expect(() => sanitizePlanRequest({ today: 'tomorrow', items: [] })).toThrow(PantryRequestError);
    expect(() => sanitizePlanRequest({ today: TODAY, items: Array(121).fill({ name: 'x' }) })).toThrow(PantryRequestError);
  });

  it('keeps only the fields the planner reads', () => {
    const req = sanitizePlanRequest({
      today: TODAY,
      items: [{ id: 'a', name: ' 두부 ', quantity: 2, unit: '모', place: 'freezer', expires: 'nope', note: 'private' }],
      shopping: [{ id: 's', name: '계란', done: false, extra: 1 }],
    });
    expect(req.items[0]).toMatchObject({ name: '두부', quantity: 2, place: 'freezer', expires: null });
    expect(Object.keys(req.items[0])).not.toContain('note');
    expect(req.shopping).toHaveLength(1);
  });
});

describe('what a live run got wrong', () => {
  const tofu = { id: 't', name: '두부', quantity: 1, unit: '모', place: 'fridge', category: 'etc', expires: '2026-12-11', addedAt: '' } as const;

  it('matches a stocked item when the model copies its amount, and shows the stored name', () => {
    for (const name of ['두부 1모', '두부1모', '두부 (냉장, 2일 남음)']) {
      const plan = sanitizePlan({ useSoon: [{ name, idea: '두부구이' }], buy: [] }, [tofu], [], '2026-12-09');
      expect(plan.useSoon).toEqual([{ name: '두부', idea: '두부구이' }]);
    }
  });

  it('does not mistake a different food that starts with the same word', () => {
    const plan = sanitizePlan({ useSoon: [{ name: '두부 과자', idea: 'x' }], buy: [] }, [tofu], [], '2026-12-09');
    expect(plan.useSoon).toEqual([]);
  });

  it('keeps household goods out of the fridge', () => {
    const lines = sanitizeReceiptLines([{ name: '주방세제' }, { name: '종량제봉투' }, { name: '두부' }]);
    expect(lines.map((l) => l.name)).toEqual(['두부']);
  });
});
