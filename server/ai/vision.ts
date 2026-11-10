import { actualUsd, jobConfig, specOf, worstCaseUsd } from './models';
import { AiError, AiShapeError, budget, getAiStatus } from './provider';
import { SCHEMAS } from './schemas';
import type { AiMeta } from '../../src/domain/agents/types';

/**
 * The per-image input-token ceiling this module reserves against.
 *
 * OpenAI prices an image by 32×32 patches, capped at 2,500 per image. The device never sends a
 * slice anywhere near that, but a reservation has to be an upper bound, so the cap is what is
 * reserved.
 *
 * Passed to `worstCaseUsd` as its byte count, which is correct rather than a unit mix-up: that
 * function bills its argument at one token per byte, because for text UTF-8 bytes are an upper
 * bound on tokens. Here the token count is known directly, so the number to hand it is the
 * token count itself.
 */
const IMAGE_TOKEN_CEILING = 2_500;

/**
 * Reading a slice of a card statement screenshot.
 *
 * This is the only place in the project that sends a picture of the user's own money anywhere,
 * so the constraints are worth stating rather than inferring from the code:
 *
 *  - **It runs only after the user has said yes, on this import.** The consent lives on the
 *    phone (see `app/import/consent.tsx`); this module is simply never called without it.
 *  - **Nothing is kept.** The bytes arrive in a request body, go into one HTTPS call, and are
 *    unreferenced when it returns. No temp file, no disk write, and the trace log — which does
 *    record that a vision call happened and what it cost — never receives the image or a single
 *    row read from it.
 *  - **The key never leaves this process.** Same reason the whole server exists.
 *  - **It is billed against the same $0.25 ledger as the consultation**, through the same
 *    reserve-then-settle guard. An import cannot quietly spend the coaching budget.
 *
 * What it is *not*: a judge of anything. It transcribes rows and labels each one as a purchase,
 * a category subtotal or a month total. Every figure the user eventually sees is computed in
 * code from rows they confirmed.
 */

/**
 * What the picture is of.
 *
 * Two quite different things can be photographed to the same end. A card company's 이용내역
 * screen is a table, and reading it is a transcription problem. A phone's message list is prose:
 * one approval per text, the merchant usually last, a running 누적 total that is not a purchase,
 * and — crucially — other people's messages in between. Telling the model which it is looking at
 * costs one word and saves it from guessing; the failure mode of a single merged prompt is that
 * it reads "누적 1,284,000원" as a transaction, which is wrong by a factor of a hundred.
 */
export type VisionSource = 'statement' | 'messages' | 'summary';

/** One prepared slice: already downscaled and cut on the device. */
export type VisionSlice = {
  /** Base64 JPEG, no data: prefix. */
  base64: string;
  /** Which picked image this came from, so a row can be traced back to it. */
  sourceImage: number;
  /** Defaults to the statement screen, which is what every caller sent before this existed. */
  source?: VisionSource;
};

export type VisionRow = {
  kind: 'transaction' | 'categoryTotal' | 'monthTotal';
  date: string | null;
  time: string | null;
  merchant: string | null;
  amount: number | null;
  issuerCategory: string | null;
  label: string | null;
  confidence: number;
};

/**
 * Reading a screenshot of the phone's own message list.
 *
 * This exists because the statement path asks too much. To use it someone has to open their card
 * company's app, sign in, find 이용내역, set a period and capture it — and almost nobody will do
 * that for an app they have not decided to trust yet. The approval texts are already on the
 * phone, for every card at once, behind no login: open 메시지, search 승인, screenshot.
 *
 * What makes it a different prompt rather than a longer one is the 누적 line. Korean approval
 * texts often carry a running monthly total, and a model reading them as a table will happily
 * file 누적 1,284,000원 as a purchase. The other two traps are cancellations, which must come
 * back negative, and the fact that a message list contains messages from everyone else too.
 */
const SYSTEM_MESSAGES = [
  '당신은 한국 휴대폰 문자함 캡처에서 카드 승인 문자만 골라 표로 옮기는 도구입니다.',
  '카드 승인·취소 문자만 옮기세요. 광고, 인증번호, 택배, 은행 입출금 알림, 개인 대화는 전부 무시합니다.',
  '문자 하나가 결제 하나입니다. kind는 언제나 transaction으로 두세요.',
  '중요: "누적", "총", "잔액", "한도" 뒤에 오는 금액은 결제 금액이 아닙니다. 절대 amount에 넣지 마세요. 승인된 결제 금액만 씁니다.',
  '"취소", "승인취소", "환불" 문자는 amount를 음수로 적으세요.',
  '가맹점명은 보통 문자 끝에 옵니다. 카드사 이름(신한카드, 국민카드 등)은 가맹점이 아닙니다.',
  '날짜가 11/09처럼 연도 없이 나오면 0000-11-09로 적으세요. 시각이 있으면 HH:MM으로 넣고, 없으면 null로 둡니다.',
  '할부 개월수(일시불, 3개월 등)는 label에 넣고 금액에서는 빼지 마세요.',
  '카드번호·계좌번호·생년월일·이름은 어떤 필드에도 넣지 마세요. 홍*동 같은 마스킹된 이름도 넣지 않습니다.',
  '잘려서 금액이나 날짜가 반쯤 보이는 문자는 confidence를 0.4 아래로 두세요.',
].join('\n');

/**
 * Reading the card app's own front page.
 *
 * The cheapest real data in the app. Every Korean card app opens on 이번 달 사용금액 with a
 * category breakdown under it, so this costs one fingerprint and one screenshot — no menu, no
 * period picker, no download. What it gives up is per-purchase detail: the page has totals, not
 * transactions, and the month gets reconstructed from them on the device (see src/ocr/expand.ts)
 * and labelled as the estimate it is.
 *
 * The traps here are different again from a statement or a message list. A card app front page
 * is covered in large numbers that are not spending — 잔여한도, 결제예정금액, 포인트, 전월 — and
 * any of them read as this month's total would be wrong by an order of magnitude in a figure
 * every later screen is built on.
 */
const SYSTEM_SUMMARY = [
  '당신은 한국 카드사 앱 첫 화면(홈) 캡처에서 이번 달 사용 요약을 읽는 도구입니다.',
  '이번 달 총 사용금액은 kind를 monthTotal로, label에 "이번 달"을 넣으세요.',
  '카테고리별 금액은 kind를 categoryTotal로, label에 카테고리 이름(식비, 카페, 쇼핑 등)을 넣으세요.',
  '화면에 최근 이용내역 몇 건이 같이 보이면 그건 kind를 transaction으로 두고 날짜·가맹점·금액을 적으세요.',
  '중요: 결제예정금액, 잔여한도, 이용한도, 포인트, 적립금, 전월 사용금액, 연회비는 이번 달 사용금액이 아닙니다. 어떤 행에도 넣지 마세요.',
  '퍼센트(%)만 보이고 금액이 없는 카테고리는 amount를 null로 두고 confidence를 낮추세요. 비율로 금액을 역산하지 마세요.',
  '카드번호·계좌번호·이름은 어떤 필드에도 넣지 마세요.',
  '가려졌거나 잘린 숫자는 추측하지 말고 null로 두세요.',
].join('\n');

const SYSTEM_STATEMENT = [
  '당신은 한국 카드사 앱의 이용내역 화면 캡처를 읽어 표로 옮기는 도구입니다.',
  '보이는 것만 옮깁니다. 가려졌거나 잘린 값은 추측하지 말고 null로 두고 confidence를 낮추세요.',
  '개별 결제, 카테고리 합계, 월 합계는 생김새가 비슷합니다. kind로 반드시 구분하세요.',
  '카드번호·계좌번호·생년월일 같은 식별번호는 어떤 필드에도 넣지 마세요.',
  '금액은 숫자만 남깁니다. 취소·환불·입금 표시가 있으면 음수로 적으세요.',
  '날짜 줄에 연도가 없으면 화면 맨 위의 기간·월 표기에서 연도를 찾아 붙이세요. 어디에도 없으면 연도를 0000으로 두세요.',
  '이미지 위쪽과 아래쪽이 잘려 있을 수 있습니다. 반쯤 보이는 줄은 confidence를 0.4 아래로 두세요.',
].join('\n');

const SYSTEM: Record<VisionSource, string> = {
  statement: SYSTEM_STATEMENT,
  messages: SYSTEM_MESSAGES,
  summary: SYSTEM_SUMMARY,
};

/** What to tell the model to do with the picture, which differs with what the picture is. */
const INSTRUCTION: Record<VisionSource, string> = {
  statement: '이 캡처에 보이는 줄을 위에서 아래 순서로 옮겨 적으세요.',
  messages: '이 문자함 캡처에서 카드 승인·취소 문자만 골라, 위에서 아래 순서로 옮겨 적으세요.',
  summary: '이 카드앱 홈 화면에서 이번 달 총 사용금액과 카테고리별 금액을 읽어 적으세요.',
};

/**
 * Digits that look like an identifier rather than money.
 *
 * Belt and braces over the prompt: the model is told not to return card numbers, and anything
 * that still looks like one is masked here before it can reach a log, a screen or the device.
 *
 * Applied only to free text — merchant, label, issuer category. The first version ran over
 * every string field and ate the dates: `2026-10-02` is ten characters of digits and dashes,
 * which is exactly what a masked card number looks like to a pattern that only counts
 * characters. Every transaction then failed the ISO-date check and was dropped, and the import
 * came back with zero rows while the model had in fact read all of them correctly.
 *
 * Hence both halves of the fix: `date` and `time` are not scrubbed at all — they are already
 * constrained to an exact format, which is a stronger guarantee than masking — and the pattern
 * now counts *digits* (nine or more, the shortest thing worth hiding) rather than the
 * punctuation between them.
 */
const scrub = (value: string | null): string | null => {
  if (value === null) return null;
  return value
    .replace(/\d[\d\s-]{7,}\d/g, (match) => (match.replace(/\D/g, '').length >= 9 ? '••••' : match))
    .slice(0, 80);
};

const asRow = (raw: Record<string, unknown>): VisionRow | null => {
  const kind = raw.kind;
  if (kind !== 'transaction' && kind !== 'categoryTotal' && kind !== 'monthTotal') return null;

  /** Free text, masked. */
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? scrub(value.trim()) : null);
  /** A format-checked field. Not masked — see `scrub`. */
  const exact = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

  const amount = typeof raw.amount === 'number' && Number.isFinite(raw.amount) ? Math.round(raw.amount) : null;
  const confidence = typeof raw.confidence === 'number' && raw.confidence >= 0 && raw.confidence <= 1 ? raw.confidence : 0;

  const date = exact(raw.date);
  return {
    kind,
    /* Anything not shaped like an ISO date is dropped rather than guessed at — with one
       exception. `0000-MM-DD` is the model's way of saying "the day is certain, the year was not on
       screen". It is kept rather than dropped: a statement is one month, so the year is almost
       always recoverable from a sibling row, and `resolveYears` on the device does that. */
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    time: ((value) => (value && /^\d{2}:\d{2}$/.test(value) ? value : null))(exact(raw.time)),
    merchant: text(raw.merchant),
    amount,
    issuerCategory: text(raw.issuerCategory),
    label: text(raw.label),
    confidence,
  };
};

/**
 * The masking rule, exposed for tests.
 *
 * Named `__test` for the same reason the provider's ledger primitives are: so it is obvious at
 * the call site that this is not part of the module's real surface. It is tested because a
 * redaction pass that is slightly too eager destroys data silently — see `scrub`.
 */
export const __test = { scrub };

/** Reads one slice. Throws `AiError` on anything that leaves nothing usable. */
export async function readSlice(slice: VisionSlice): Promise<{ rows: VisionRow[]; meta: AiMeta }> {
  if (!(await getAiStatus()).ready) throw new AiError('AI를 사용할 수 없습니다. 서버 설정과 예산을 확인해 주세요.');

  const config = jobConfig('vision');
  const spec = specOf(config.model);
  if (!spec.supportsImageInput) throw new AiError('이 모델은 이미지를 읽지 못합니다.');

  const request: Record<string, unknown> = {
    model: spec.id,
    messages: [
      { role: 'system', content: SYSTEM[slice.source ?? 'statement'] },
      {
        role: 'user',
        content: [
          { type: 'text', text: INSTRUCTION[slice.source ?? 'statement'] },
          {
            type: 'image_url',
            /* `detail: 'high'` is the whole point: on `low` the image is reduced to a single
               low-resolution tile and statement text becomes unreadable. The device has already
               cut the picture down to a size this can afford. */
            image_url: { url: `data:image/jpeg;base64,${slice.base64}`, detail: 'high' },
          },
        ],
      },
    ],
    [spec.tokenLimitParam]: config.maxOutputTokens,
    response_format: {
      type: 'json_schema',
      json_schema: { name: SCHEMAS.vision.name, strict: true, schema: SCHEMAS.vision.schema },
    },
  };
  if (spec.supportsTemperature) request.temperature = config.temperature;
  if (spec.supportsReasoningEffort) request.reasoning_effort = config.reasoningEffort;

  const body = JSON.stringify(request);

  /* Reserved against the image's token ceiling, not the request's byte count. The body is a
     base64 JPEG — hundreds of kilobytes — but an image is billed by area, not by the size of
     its encoding. Reserving on bytes would hold back dollars for a call that costs a cent and
     the cap would refuse the third slice of a long capture. */
  const reserved = await budget.reserve(worstCaseUsd(config.model, IMAGE_TOKEN_CEILING, config.maxOutputTokens));
  let spent = 0;

  try {
    let response: Response;
    try {
      response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body,
        signal: AbortSignal.timeout(spec.timeoutMs),
        /* 'manual', not 'error'. The intent is the same — never follow a redirect away from
           the host we meant to call — but Cloudflare Workers does not implement the 'error'
           mode and throws a TypeError while the Request is still being constructed, before
           anything is sent. That is what made every model call on the deployed server fail in
           a tenth of a second and fall back to the rule-based turn, while the same code worked
           locally on Node. With 'manual' a redirect comes back as a 3xx the caller rejects. */
        redirect: 'manual',
      });
    } catch {
      throw new AiError('AI 서버에 연결하지 못했습니다.');
    }

    const raw = await response.text();
    if (!response.ok) {
      /* Status and the API's own complaint only — never the body we sent, which is a picture of
         somebody's statement. */
      console.error(`[vision] ${spec.id} HTTP ${response.status}`, raw.slice(0, 300));
      throw new AiError(`이미지 인식에 실패했습니다 (HTTP ${response.status}).`);
    }

    let payload: {
      choices?: { finish_reason?: string; message?: { content?: string } }[];
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        prompt_tokens_details?: { cached_tokens?: number };
      };
    };
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new AiShapeError('이미지 인식 응답을 해석하지 못했습니다.');
    }

    const count = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0);
    const usage = {
      inputTokens: count(payload.usage?.prompt_tokens),
      outputTokens: count(payload.usage?.completion_tokens),
      cachedInputTokens: count(payload.usage?.prompt_tokens_details?.cached_tokens),
    };
    spent = actualUsd(config.model, usage);

    if (payload.choices?.[0]?.finish_reason === 'length') {
      throw new AiShapeError('캡처에 줄이 너무 많습니다. 더 짧게 잘라 다시 시도해 주세요.');
    }

    let data: unknown;
    try {
      data = JSON.parse(payload.choices?.[0]?.message?.content ?? '');
    } catch {
      throw new AiShapeError('이미지 인식 결과가 올바른 형식이 아닙니다.');
    }

    const list = (data as { rows?: unknown })?.rows;
    if (!Array.isArray(list)) throw new AiShapeError('이미지 인식 결과에 줄 목록이 없습니다.');

    const rows = list
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map(asRow)
      .filter((row): row is VisionRow => row !== null);

    return {
      rows,
      meta: { model: spec.id, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
    };
  } finally {
    await budget.settle(reserved, spent);
  }
}

/** What one slice costs at most, for showing the user a figure before they agree to spend it. */
export const sliceCostUsd = () => {
  const config = jobConfig('vision');
  return worstCaseUsd(config.model, IMAGE_TOKEN_CEILING, config.maxOutputTokens);
};
