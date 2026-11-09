/**
 * Classifies a transaction by merchant name.
 *
 * Many Korean card statements — 현대카드's 이용대금명세서 among them — carry no 업종/분류
 * column at all, so without this every transaction lands in 미분류 and the coaching has
 * nothing to work with.
 *
 * Deliberately conservative: an unrecognised merchant stays 미분류 so the app can ask the
 * user instead of guessing. Matching happens on the merchant string only; nothing here is
 * logged or sent anywhere.
 */

export const CATEGORIES = [
  '카페',
  '배달',
  '외식',
  '편의점',
  '장보기',
  '교통',
  '주유',
  '구독',
  '쇼핑',
  '의료',
  '통신',
  '문화',
] as const;

export type Category = (typeof CATEGORIES)[number];

/** Keyword lists, matched against the normalized merchant name. Order matters: first hit wins. */
const KEYWORDS: [Category, string[]][] = [
  // 배달 and 구독 come first: 쿠팡이츠 must not be caught by 쿠팡, 쿠팡플레이 likewise.
  ['배달', ['배달의민족', '배민', '요기요', '쿠팡이츠', '땡겨요', '배달']],
  [
    '구독',
    [
      '넷플릭스', 'netflix', '유튜브', 'youtube', '멜론', 'melon', '스포티파이', 'spotify',
      '왓챠', '웨이브', 'wavve', '티빙', 'tving', '디즈니', 'disney', '쿠팡플레이',
      'icloud', 'apple.com', '구글', 'google', 'openai', 'chatgpt', '어도비', 'adobe',
      '밀리의서재', '리디', '지니뮤직', '정기구독', '구독료',
    ],
  ],
  [
    '카페',
    [
      '스타벅스', 'starbucks', '투썸', '이디야', '메가커피', '메가엠지씨', '빽다방', '컴포즈',
      '할리스', '파스쿠찌', '폴바셋', '블루보틀', '탐앤탐스', '공차', '커피', 'coffee', '카페',
    ],
  ],
  [
    '편의점',
    [
      'gs25', '지에스25', 'cu편의점', '씨유', '세븐일레븐', '세븐', '7eleven', '이마트24', '미니스톱',
      'ministop', '스토리웨이', '편의점',
      /* Bare "CU" needs its own rule rather than a keyword: as a substring it would also match
         픽CU, CUBE and any romanised name containing those two letters. `cuWord` below matches
         it only as a standalone token. */
    ],
  ],
  [
    '장보기',
    [
      '이마트', '홈플러스', '롯데마트', '코스트코', 'costco', '하나로마트', '농협하나로',
      '마켓컬리', '컬리', '오아시스마켓', '트레이더스', '슈퍼마켓', '청과', '정육',
    ],
  ],
  [
    '교통',
    [
      '카카오t', '카카오택시', '택시', '지하철', '메트로', '도시철도', '코레일', 'korail',
      '버스', '티머니', 'tmoney', '캐시비', '하이패스', '주차', '철도', '공항철도', '따릉이',
    ],
  ],
  ['주유', ['주유소', '셀프주유', 'sk에너지', 'gs칼텍스', 's-oil', '에스오일', '오일뱅크', '주유']],
  [
    '통신',
    ['skt', 'sk텔레콤', 'kt', 'lg유플러스', 'lgu+', '유플러스', '알뜰폰', '통신요금', '휴대폰요금'],
  ],
  [
    '의료',
    ['약국', '의원', '병원', '한의원', '치과', '피부과', '정형외과', '내과', '이비인후과', '안과'],
  ],
  [
    '문화',
    ['cgv', '메가박스', '롯데시네마', '영화', '서점', '교보문고', '알라딘', '예스24', '공연', '전시', '헬스', '피트니스'],
  ],
  [
    '외식',
    [
      '맥도날드', '버거킹', '롯데리아', '맘스터치', '써브웨이', 'subway', 'kfc', '피자', '치킨',
      '곱창', '삼겹', '고깃집', '국밥', '칼국수', '김밥', '분식', '떡볶이', '초밥', '횟집',
      '식당', '음식점', 'restaurant', '푸드', '다이닝', '한식당', '중식당', '일식당',
    ],
  ],
  [
    '쇼핑',
    [
      '쿠팡', '11번가', '지마켓', 'gmarket', '옥션', '위메프', '티몬', '네이버페이', '무신사',
      '올리브영', '다이소', '아울렛', '백화점', '신세계', '롯데쇼핑', '현대백화점', '유니클로',
      '자라', 'zara', 'h&m', '애플스토어', '하이마트', '전자랜드', '삼성전자', 'lg전자',
    ],
  ],
];

/** Lowercase and strip punctuation/spacing so "GS25 역삼점" and "지에스25" both match. */
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9가-힣]/g, '');

/**
 * Is this label a payment method rather than a kind of spending?
 *
 * Korean card statements put 일시불 / 할부 3개월 / 체크 / 승인 in a column called 이용구분 or
 * 거래구분, and the card apps print the same word under each transaction in the list a user
 * screenshots. Both import routes were taking whatever the statement offered as the category,
 * so "일시불" became the thing the user spent the most on — and the analyst duly opened the
 * consultation by pointing at it. It is not a category; it is how the card was charged, and it
 * is true of almost every row.
 *
 * Deliberately a small, closed list of words that are unambiguously about the transaction
 * rather than about the purchase. A real 업종 — 음식점, 편의점, 생활 — must pass through
 * untouched, so nothing here matches on a substring that could appear inside one.
 */
const PAYMENT_METHOD =
  /^(일시불|할부|무이자할부|무이자|부분무이자|신용|체크|신용카드|체크카드|승인|매입|정상|취소|국내|해외|국내일시불|해외일시불|즉시출금|현금서비스|\d+개월|\d+회차)$/;

/**
 * Whether a statement's own label can be trusted as a category.
 *
 * Used by both import routes before they fall back to the keyword classifier. A rejected label
 * is not recorded as `issuerCategory` either: the field means "what the card company called
 * this purchase", and 일시불 is not an answer to that question.
 */
export function isSpendingCategory(label: string | undefined): boolean {
  const value = label?.trim();
  if (!value) return false;
  if (PAYMENT_METHOD.test(value)) return false;
  // "할부 3개월", "일시불(국내)" and friends — the method with something stuck to it.
  return !/^(일시불|할부|무이자|신용|체크)[\s(（].*$/.test(value);
}

/**
 * Brands whose name is too short to match as a substring.
 *
 * "CU 선릉점" is the case that forced this. As a keyword, `cu` would also fire on CUBE, 픽CU and
 * any romanisation containing those two letters; left out, every CU in a statement fell to
 * 미분류 and was put in front of the user to label by hand, which is what prompted
 * "이건 그냥 자동으로 편의점으로 분류해". Matched against the *unnormalised* name so the word
 * boundary still exists — normalising strips the spaces that make it a word.
 */
const SHORT_BRANDS: [Category, RegExp][] = [['편의점', /(^|[^a-z0-9가-힣])cu([^a-z0-9가-힣]|$)/i]];

/**
 * Returns a category, or null when the merchant is not recognised. Callers should keep
 * null as 미분류 and offer the user a way to label it rather than guessing.
 */
export function classifyMerchant(merchant: string): Category | null {
  const name = normalize(merchant);
  if (!name) return null;

  for (const [category, pattern] of SHORT_BRANDS) {
    if (pattern.test(merchant)) return category;
  }

  for (const [category, keywords] of KEYWORDS) {
    for (const keyword of keywords) {
      const needle = normalize(keyword);
      // A keyword that normalizes to nothing would match every merchant; skip it.
      if (needle && name.includes(needle)) return category;
    }
  }
  return null;
}

/** Merchants left unclassified, biggest spend first, for asking the user about. */
export function unclassifiedMerchants(
  transactions: { merchant: string; category: string; amount: number }[],
): { merchant: string; total: number; count: number }[] {
  const map = new Map<string, { merchant: string; total: number; count: number }>();
  for (const item of transactions) {
    if (item.category !== '미분류') continue;
    const row = map.get(item.merchant) ?? { merchant: item.merchant, total: 0, count: 0 };
    row.total += Math.abs(item.amount);
    row.count += 1;
    map.set(item.merchant, row);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}
