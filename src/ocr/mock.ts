import type { Extraction, ExtractedRow } from './types';

/**
 * ⚠️ A STUB. This reads nothing.
 *
 * It returns a fixed, plausible statement so that the whole path after extraction — reconciling,
 * de-duplicating, comparing totals, the review screen, the analysis, the coaching — can be built
 * and exercised before any image is actually read. The images the user picks are used only for
 * their count and names; **their pixels are never examined and never leave the device.**
 *
 * Every surface that shows these rows must say they are a demo. `Extraction.source` is `'mock'`
 * and the review screen keys its banner off that field, so the labelling cannot drift from the
 * data: if a real extractor is wired in, the banner disappears on its own.
 *
 * The fixture is built to exercise the parts of `reconcile` that are easy to get wrong:
 *
 *  - a category subtotal and a month total sitting alongside the purchases (double-counting)
 *  - two purchases repeated in a second image (scroll-capture overlap)
 *  - three low-confidence reads, including one with a plausible but wrong amount
 *  - a month total larger than the purchases add up to (a partial capture)
 */

let counter = 0;
const id = () => `mock-${(counter += 1)}`;

type Seed = [date: string, time: string, merchant: string, amount: number, category: string, confidence?: number];

/** 현대카드 "소비분류 · 상세내역 포함" 화면을 모사한 10월 내역. */
const PAGE_ONE: Seed[] = [
  ['2026-10-02', '08:12', '스타벅스 역삼점', 5500, '카페'],
  ['2026-10-02', '12:40', '한솥도시락 역삼점', 7000, '외식'],
  ['2026-10-02', '19:05', '배달의민족', 23400, '배달'],
  ['2026-10-04', '08:20', '스타벅스 역삼점', 5500, '카페'],
  ['2026-10-04', '15:10', '통계청구내매점', 2500, '', 0.62],
  ['2026-10-05', '11:02', 'GS25 역삼점', 4300, '편의점'],
  ['2026-10-05', '20:30', '배달의민족', 18900, '배달'],
  ['2026-10-07', '09:15', '스타벅스 선릉점', 6100, '카페'],
  ['2026-10-07', '13:45', '이마트 역삼점', 67400, '장보기'],
  ['2026-10-09', '08:05', '메가커피 강남점', 2000, '카페'],
  ['2026-10-09', '18:22', 'GS25 선릉점', 3100, '편의점'],
  ['2026-10-11', '08:11', '스타벅스 역삼점', 5500, '카페'],
];

const PAGE_TWO: Seed[] = [
  // The last two rows of page one appear again — this is what a scroll capture looks like.
  ['2026-10-09', '18:22', 'GS25 선릉점', 3100, '편의점'],
  ['2026-10-11', '08:11', '스타벅스 역삼점', 5500, '카페'],
  ['2026-10-12', '21:40', '쿠팡', 38900, '쇼핑'],
  ['2026-10-14', '08:30', '메가커피 강남점', 2000, '카페'],
  ['2026-10-14', '19:50', '배달의민족', 21000, '배달'],
  ['2026-10-16', '12:10', '한솥도시락 역삼점', 7000, '외식'],
  ['2026-10-17', '10:20', 'CGV 강남', 14000, '문화'],
  ['2026-10-18', '08:14', '스타벅스 역삼점', 5500, '카페'],
  ['2026-10-19', '14:02', '씨에스타', 13500, '', 0.58],
  ['2026-10-21', '07:58', '메가커피 강남점', 2000, '카페'],
  ['2026-10-22', '18:40', 'GS25 역삼점', 5200, '편의점'],
  ['2026-10-24', '19:20', '삼겹살집', 42000, '외식'],
];

const PAGE_THREE: Seed[] = [
  ['2026-10-25', '08:18', '메가커피 강남점', 2000, '카페'],
  ['2026-10-26', '11:11', '올리브영 강남', 23400, '쇼핑'],
  ['2026-10-27', '08:25', '스타벅스 역삼점', 5500, '카페'],
  ['2026-10-28', '12:05', '한솥도시락 역삼점', 7000, '외식'],
  // A read the model is unsure of: the amount is plausible but could be 24,500 or 2,450.
  ['2026-10-29', '20:45', '배달의민족', 24500, '배달', 0.71],
  ['2026-10-30', '09:30', '약국', 8600, '의료'],
  ['2026-10-31', '08:13', '스타벅스 역삼점', 5500, '카페'],
  ['2026-10-31', '19:30', '삼겹살집', 38000, '외식'],
];

const PAGES = [PAGE_ONE, PAGE_TWO, PAGE_THREE];

const toRow = (seed: Seed, image: number): ExtractedRow => {
  const [date, time, merchant, amount, category, confidence] = seed;
  return {
    id: id(),
    kind: 'transaction',
    confidence: confidence ?? 0.93 + ((amount % 7) / 100),
    sourceImage: image,
    date,
    time,
    merchant,
    amount,
    ...(category ? { issuerCategory: category } : {}),
  };
};

/**
 * The card app's own summary rows, which sit on the same screen as the purchases.
 *
 * The month total is deliberately larger than the purchases add up to: the fixture represents
 * someone who captured most of a month but not all of it, which is the normal case and the one
 * the review screen has to handle well.
 */
const SUMMARY_ROWS = (image: number): ExtractedRow[] => [
  { id: id(), kind: 'categoryTotal', confidence: 0.96, sourceImage: image, label: '카페', amount: 50_600 },
  { id: id(), kind: 'categoryTotal', confidence: 0.96, sourceImage: image, label: '배달', amount: 87_800 },
  { id: id(), kind: 'categoryTotal', confidence: 0.95, sourceImage: image, label: '외식', amount: 94_000 },
  { id: id(), kind: 'monthTotal', confidence: 0.97, sourceImage: image, label: '10월 이용금액', amount: 452_000 },
];

export type MockImage = { name: string };

/**
 * Produces the fixture for however many images were picked.
 *
 * One image gives the first page plus the summary rows; more images add pages. Picking more than
 * three repeats the last page, which is also realistic — people capture the same screen twice.
 */
export async function extractMock(images: MockImage[]): Promise<Extraction> {
  counter = 0;

  const rows: ExtractedRow[] = [];
  images.forEach((_, index) => {
    const page = PAGES[Math.min(index, PAGES.length - 1)];
    rows.push(...page.map((seed) => toRow(seed, index)));
    if (index === 0) rows.push(...SUMMARY_ROWS(0));
  });

  // A visible pause: reading images is not instant, and a screen that finishes before it has
  // drawn its first frame reads as "nothing happened".
  await new Promise((resolve) => setTimeout(resolve, 900));

  return { rows, source: 'mock', images: images.map((image) => image.name) };
}
