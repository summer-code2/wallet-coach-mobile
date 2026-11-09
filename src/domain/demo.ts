import type { ParseResult, SourceFile } from './parse-file';
import { QUICKSTART_FILE_NAME } from './quickstart';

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
 * The numbers are built so the coaching has something true to say, and they are built at the
 * size a real month is. The first version of this fixture totalled 344,500원 — student pocket
 * money — and the best a four-role consultation could find in it was 7,367원 a month. The
 * machinery was fine; the material was too thin to say anything with, and the app read as
 * trivial because its own example made it look that way.
 *
 * So this is ~1.73M across what a 직장인 in Seoul actually puts on a card. 배달 is eighteen
 * orders and the largest thing anyone could reasonably change; 외식 is fourteen meals including
 * four nights out, which is large but socially hard to cut; 카페 is twenty-four small repeats;
 * and 교통 is a daily fixed cost that any decent advice has to leave alone. A proposal worth
 * reading exists in here, and so does the discipline not to propose the wrong one.
 */

/**
 * Named so it cannot be mistaken for the reader's own money wherever a file name is shown.
 *
 * Every screen that labels this as an example keys off this exact string, so the labelling
 * cannot drift away from the data it describes.
 */
export const DEMO_FILE_NAME = '예시 내역 (내 소비 아님).csv';

const DEMO_CSV = `거래일자,가맹점명,업종,이용금액
2026-11-01,배달의민족,배달,24000
2026-11-01,GS25 역삼점,편의점,3200
2026-11-02,티머니 교통카드,교통,2900
2026-11-02,스타벅스 강남점,카페,4900
2026-11-02,이마트 성수점,장보기,61200
2026-11-03,티머니 교통카드,교통,2900
2026-11-03,쿠팡이츠,배달,27500
2026-11-03,메가커피 역삼점,카페,2500
2026-11-03,CU 선릉점,편의점,3800
2026-11-04,티머니 교통카드,교통,2900
2026-11-04,스타벅스 강남점,카페,4900
2026-11-04,김밥천국 역삼점,외식,9000
2026-11-05,티머니 교통카드,교통,2900
2026-11-05,요기요,배달,19500
2026-11-05,메가커피 역삼점,카페,2500
2026-11-05,GS25 역삼점,편의점,4400
2026-11-05,넷플릭스,구독,13500
2026-11-06,티머니 교통카드,교통,2900
2026-11-06,배달의민족,배달,24000
2026-11-06,스타벅스 강남점,카페,4900
2026-11-06,포차천국,외식,45000
2026-11-07,쿠팡이츠,배달,27500
2026-11-07,투썸플레이스 선릉점,카페,5500
2026-11-07,명동칼국수,외식,15000
2026-11-08,배달의민족,배달,24000
2026-11-08,삼겹살명가,외식,48000
2026-11-08,CU 선릉점,편의점,5000
2026-11-09,티머니 교통카드,교통,2900
2026-11-09,메가커피 역삼점,카페,2500
2026-11-09,홈플러스 영등포,장보기,48900
2026-11-10,티머니 교통카드,교통,2900
2026-11-10,스타벅스 강남점,카페,4900
2026-11-10,김밥천국 역삼점,외식,9000
2026-11-10,GS25 역삼점,편의점,3200
2026-11-11,티머니 교통카드,교통,2900
2026-11-11,쿠팡이츠,배달,27500
2026-11-11,투썸플레이스 선릉점,카페,5500
2026-11-11,무신사,쇼핑,89000
2026-11-12,티머니 교통카드,교통,2900
2026-11-12,요기요,배달,19500
2026-11-12,메가커피 역삼점,카페,2500
2026-11-12,CU 선릉점,편의점,3800
2026-11-13,티머니 교통카드,교통,2900
2026-11-13,배달의민족,배달,24000
2026-11-13,스타벅스 강남점,카페,4900
2026-11-13,이자카야 하루,외식,62000
2026-11-14,투썸플레이스 선릉점,카페,5500
2026-11-14,본죽 선릉점,외식,15000
2026-11-14,올리브영 강남,쇼핑,43500
2026-11-15,배달의민족,배달,24000
2026-11-15,GS25 역삼점,편의점,4400
2026-11-15,유튜브 프리미엄,구독,14900
2026-11-16,티머니 교통카드,교통,2900
2026-11-16,메가커피 역삼점,카페,2500
2026-11-16,파스타공방,외식,32000
2026-11-16,쿠팡 로켓프레시,장보기,37400
2026-11-17,티머니 교통카드,교통,2900
2026-11-17,쿠팡이츠,배달,27500
2026-11-17,스타벅스 강남점,카페,4900
2026-11-17,CU 선릉점,편의점,5000
2026-11-18,티머니 교통카드,교통,2900
2026-11-18,투썸플레이스 선릉점,카페,5500
2026-11-18,김밥천국 역삼점,외식,9000
2026-11-18,쿠팡 와우멤버십,구독,7890
2026-11-19,티머니 교통카드,교통,2900
2026-11-19,요기요,배달,19500
2026-11-19,메가커피 역삼점,카페,2500
2026-11-19,GS25 역삼점,편의점,3200
2026-11-20,티머니 교통카드,교통,2900
2026-11-20,스타벅스 강남점,카페,4900
2026-11-20,포차천국,외식,45000
2026-11-21,배달의민족,배달,24000
2026-11-21,투썸플레이스 선릉점,카페,5500
2026-11-21,쿠팡,쇼핑,58000
2026-11-22,쿠팡이츠,배달,27500
2026-11-22,화로구이 강남,외식,48000
2026-11-22,CU 선릉점,편의점,3800
2026-11-23,티머니 교통카드,교통,2900
2026-11-23,메가커피 역삼점,카페,2500
2026-11-23,한솥도시락,외식,15000
2026-11-23,마켓컬리,장보기,52800
2026-11-24,티머니 교통카드,교통,2900
2026-11-24,요기요,배달,19500
2026-11-24,스타벅스 강남점,카페,4900
2026-11-24,GS25 역삼점,편의점,4400
2026-11-25,티머니 교통카드,교통,2900
2026-11-25,투썸플레이스 선릉점,카페,5500
2026-11-25,다이소 역삼점,쇼핑,12000
2026-11-25,멜론,구독,10900
2026-11-26,티머니 교통카드,교통,2900
2026-11-26,요기요,배달,19500
2026-11-26,스타벅스 강남점,카페,4900
2026-11-26,CU 선릉점,편의점,5000
2026-11-26,SK텔레콤,통신,76000
2026-11-27,티머니 교통카드,교통,2900
2026-11-27,메가커피 역삼점,카페,2500
2026-11-27,호프광장,외식,38000
2026-11-28,배달의민족,배달,24000
2026-11-28,GS25 역삼점,편의점,3200
2026-11-28,나이키 강남,쇼핑,129000
2026-11-29,쿠팡이츠,배달,27500
2026-11-29,이탈리안키친,외식,32000
2026-11-30,티머니 교통카드,교통,2900
2026-11-30,스타벅스 강남점,카페,4900
2026-11-30,CU 선릉점,편의점,3800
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

/**
 * Whether the figures on screen are anybody's actual spending.
 *
 * Two things are not: the example statement, and a month estimated from three answers. They are
 * different in origin and identical in what they oblige the interface to do — every screen that
 * says 이 기간에 쓴 돈 has to be prevented from saying it about numbers nobody paid. Asking the
 * loaded data rather than tracking a flag is what keeps that true through an import that
 * replaces one with the other.
 */
export const isEstimatedData = (parsed: ParseResult | null): boolean =>
  isDemoData(parsed) || Boolean(parsed?.files.includes(QUICKSTART_FILE_NAME));
