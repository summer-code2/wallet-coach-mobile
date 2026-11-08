/**
 * Where to find your spending in each card company's app, and how sure we are of it.
 *
 * The `verified` flag is the point of this file. The paths below came from two different places:
 * 현대카드's was given to us directly by someone who followed it, and the rest are carried over
 * from an older version of this project with no record of anyone checking them. Presenting both
 * the same way would be telling the user something we do not know.
 *
 * So an unverified path is still shown — a wrong-but-close menu name is more useful than nothing
 * when you are standing in an unfamiliar app — but it is labelled as unconfirmed and the screen
 * leads with the screenshot route, which works regardless of what the menu is called.
 *
 * **No deep links.** Only the companies' own public web addresses, opened in the system browser.
 * A `shinhancard://` scheme invented from a guess either does nothing or opens the wrong screen,
 * and the user is about to log in to their card company — that belongs somewhere they can see
 * the address bar.
 */

export type ImportRoute = {
  /** The menu path, as the user would read it in the app. */
  path: string;
  /** Whether anyone has actually walked this path and confirmed it. */
  verified: boolean;
};

export type Issuer = {
  id: string;
  name: string;
  /** Brand tint, used only for the small initial chip in the picker. */
  tint: string;
  /** Official public site. Opened in the system browser; never a deep link. */
  url: string;
  /** How to get an image out of the app, when the app offers one. */
  image?: ImportRoute;
  /** How to get a spreadsheet out, for the file route. */
  file?: ImportRoute;
};

export const ISSUERS: Issuer[] = [
  {
    id: 'hyundai',
    name: '현대카드',
    tint: '#1A1A1A',
    url: 'https://www.hyundaicard.com',
    // Confirmed by the user, 2026-11. Stated as the short form they actually use.
    image: { path: '이용내역 → 다운로드', verified: true },
    file: { path: '이용내역 → 다운로드', verified: true },
  },
  {
    id: 'shinhan',
    name: '신한카드',
    tint: '#0046FF',
    url: 'https://www.shinhancard.com',
    file: { path: '마이신한 → 이용내역', verified: false },
  },
  {
    id: 'kb',
    name: 'KB국민카드',
    tint: '#60584C',
    url: 'https://card.kbcard.com',
    file: { path: '마이카드 → 이용내역조회', verified: false },
  },
  {
    id: 'samsung',
    name: '삼성카드',
    tint: '#0C4DA2',
    url: 'https://www.samsungcard.com',
    file: { path: '마이home → 이용내역조회', verified: false },
  },
  {
    id: 'lotte',
    name: '롯데카드',
    tint: '#DA291C',
    url: 'https://www.lottecard.co.kr',
    file: { path: '마이롯데 → 이용내역', verified: false },
  },
  {
    id: 'nh',
    name: 'NH농협카드',
    tint: '#0B8C3A',
    url: 'https://card.nonghyup.com',
    file: { path: '마이카드 → 이용내역조회', verified: false },
  },
  {
    id: 'woori',
    name: '우리카드',
    tint: '#0067AC',
    url: 'https://pc.wooricard.com',
    file: { path: '마이페이지 → 이용내역조회', verified: false },
  },
  {
    id: 'hana',
    name: '하나카드',
    tint: '#00857F',
    url: 'https://www.hanacard.co.kr',
    file: { path: '마이페이지 → 이용내역', verified: false },
  },
  {
    id: 'other',
    name: '다른 카드사',
    tint: '#6B655B',
    url: '',
  },
];

export const findIssuer = (id: string | undefined) => ISSUERS.find((issuer) => issuer.id === id);

/**
 * The instruction that always works.
 *
 * Every card app can be screenshotted, whatever its menus are called and whether or not it has a
 * download button. This is the fallback the guide screen leads with for an unverified issuer and
 * offers alongside the menu path for a verified one.
 */
export const SCREENSHOT_STEPS = [
  '카드사 앱에서 이번 달 이용내역을 엽니다',
  '날짜·가맹점·금액이 같이 보이는 화면까지 들어갑니다',
  '화면을 캡처합니다 — 내역이 길면 스크롤하며 여러 장 찍어도 됩니다',
  '이 앱으로 돌아와 캡처한 사진을 고릅니다',
];
