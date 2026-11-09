import type { ParseResult, SourceFile } from './parse-file';

/**
 * A statement to look around with, for someone who has not brought their own.
 *
 * The app's first screen used to ask for a card statement before it would show anything, which
 * is the right order for someone who already wants the app and the wrong one for someone who was
 * handed a link and is deciding whether to care. Going to your card company's app, finding the
 * 이용내역 screen and capturing it is a lot to ask of a stranger's curiosity — most people close
 * the tab instead, having seen a camera icon and nothing else.
 *
 * So this exists: one tap, a month of plausible spending, and the whole thing — analysis,
 * patterns, the four coaches, the report — runs on it exactly as it would on a real statement.
 *
 * It is a **CSV**, deliberately, rather than a ready-made list of transactions. The demo then
 * enters through `session.ingest` like any other file and takes the same path the real one does:
 * the same parser, the same column detection, the same classifier, the same analysis. A demo
 * that bypassed all that would be a demo of code nobody runs, and it would drift the first time
 * the parser changed.
 *
 * The numbers are built so the coaching has something true to say: 카페 is twelve small visits
 * that add up, 배달 is four large ones, and 교통 is a fixed cost that no advice should touch.
 */

/**
 * Named so it cannot be mistaken for the reader's own money wherever a file name is shown.
 *
 * Every screen that labels this as an example keys off this exact string, so the labelling
 * cannot drift away from the data it describes.
 */
export const DEMO_FILE_NAME = '예시 내역 (내 소비 아님).csv';

const DEMO_CSV = `거래일자,가맹점명,업종,이용금액
2026-11-03,스타벅스 강남점,카페,5500
2026-11-05,메가커피 역삼점,카페,2500
2026-11-07,메가커피 역삼점,카페,2500
2026-11-10,스타벅스 강남점,카페,5500
2026-11-12,메가커피 역삼점,카페,2500
2026-11-14,메가커피 역삼점,카페,2500
2026-11-17,스타벅스 강남점,카페,5500
2026-11-19,메가커피 역삼점,카페,2500
2026-11-21,메가커피 역삼점,카페,2500
2026-11-24,스타벅스 강남점,카페,5500
2026-11-26,메가커피 역삼점,카페,2500
2026-11-28,메가커피 역삼점,카페,2500
2026-11-06,배달의민족,배달,24000
2026-11-13,요기요,배달,19500
2026-11-20,배달의민족,배달,24000
2026-11-27,요기요,배달,19500
2026-11-02,GS25 역삼점,편의점,3200
2026-11-08,CU 선릉점,편의점,3500
2026-11-15,GS25 역삼점,편의점,3800
2026-11-22,CU 선릉점,편의점,4100
2026-11-29,GS25 역삼점,편의점,4400
2026-11-01,티머니 교통카드,교통,2900
2026-11-02,티머니 교통카드,교통,2900
2026-11-03,티머니 교통카드,교통,2900
2026-11-04,티머니 교통카드,교통,2900
2026-11-05,티머니 교통카드,교통,2900
2026-11-08,티머니 교통카드,교통,2900
2026-11-09,티머니 교통카드,교통,2900
2026-11-10,티머니 교통카드,교통,2900
2026-11-11,티머니 교통카드,교통,2900
2026-11-12,티머니 교통카드,교통,2900
2026-11-15,티머니 교통카드,교통,2900
2026-11-16,티머니 교통카드,교통,2900
2026-11-17,티머니 교통카드,교통,2900
2026-11-18,티머니 교통카드,교통,2900
2026-11-19,티머니 교통카드,교통,2900
2026-11-22,티머니 교통카드,교통,2900
2026-11-23,티머니 교통카드,교통,2900
2026-11-24,티머니 교통카드,교통,2900
2026-11-25,티머니 교통카드,교통,2900
2026-11-26,티머니 교통카드,교통,2900
2026-11-29,티머니 교통카드,교통,2900
2026-11-30,티머니 교통카드,교통,2900
2026-11-05,넷플릭스,구독,13500
2026-11-11,이마트 성수점,장보기,61200
2026-11-18,쿠팡,쇼핑,58000
`;

/** The demo statement as a file, ready for `session.ingest`. */
export function demoStatementFile(): SourceFile {
  return {
    name: DEMO_FILE_NAME,
    bytes: new TextEncoder().encode(DEMO_CSV),
    mimeType: 'text/csv',
  };
}

/**
 * Whether what is currently loaded is the example rather than somebody's own statement.
 *
 * Read from the parse result rather than from a flag someone has to remember to set, so a
 * screen cannot be showing the demo while claiming otherwise — and so a real import clears the
 * label by the only means that matters: the data changing.
 */
export const isDemoData = (parsed: ParseResult | null): boolean =>
  Boolean(parsed?.files.includes(DEMO_FILE_NAME));
