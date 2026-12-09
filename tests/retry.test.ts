import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The repair attempt and the path to the rule-based fallback.
 *
 * `callAgent` is mocked, so nothing here reaches the network and nothing costs money. What is
 * being tested is the decision: which failures are worth asking again about, what the model is
 * told on the second ask, and what the user is shown when both attempts fail.
 *
 * It mocks the agent rather than the raw completion because that is now the orchestrator's one
 * entry point — a turn is a tool loop, and whether it ran one lookup or three is the loop's
 * business, not this file's. The retry contract is unchanged by that and is what is pinned here.
 */

const callAgent = vi.fn();
const getAiStatus = vi.fn(() => ({ ready: true }));

class AiError extends Error {}
class AiShapeError extends AiError {}

vi.mock('../server/ai/provider', () => ({
  getAiStatus,
  AiError,
  AiShapeError,
  schemaInstruction: () => 'SCHEMA',
}));

vi.mock('../server/ai/agent', () => ({ callAgent }));
vi.mock('../server/ai/tools', () => ({ toolInstruction: () => 'TOOLS' }));

vi.mock('../server/ai/trace', () => ({ appendTrace: vi.fn() }));

const { runTurn } = await import('../server/agents/run');

const meta = { model: 'gpt-5.4-mini', inputTokens: 100, outputTokens: 50 };

const facts = {
  periodDays: 31,
  fileCount: 1,
  categories: [
    { category: '카페', total: 64_100, count: 16 },
    { category: '배달', total: 110_000, count: 7 },
  ],
  repeated: [{ category: '카페', count: 16, total: 64_100 }],
  patterns: [
    {
      category: '카페',
      count: 16,
      total: 64_100,
      activeDays: 14,
      repeatDays: 2,
      mostInOneDay: 2,
      weekdayCount: 12,
      weekendCount: 4,
      bands: null,
      peakBand: null,
    },
  ],
  keep: [],
  consent: true,
};

/** A well-formed analyst answer. 16 and 12 are both real figures for 카페 above. */
const goodAnalyst = {
  message: '카페를 16번 쓰셨어요.',
  finding: { category: '카페', observation: '카페를 16번 쓰셨고 그중 12번은 평일이에요.' },
  question: '카페를 자주 가시는 이유가 무엇인가요?',
  options: ['출근길에', '사람 만날 때'],
};

const systemPromptOf = (call: number) => callAgent.mock.calls[call][0].system as string;

beforeEach(() => {
  callAgent.mockReset();
  getAiStatus.mockReturnValue({ ready: true });
});

describe('a turn that validates first time', () => {
  it('makes exactly one call and carries no system note', async () => {
    callAgent.mockResolvedValueOnce({ lookups: [], data: goodAnalyst, meta });

    const result = await runTurn({ facts, entries: [] });

    expect(callAgent).toHaveBeenCalledTimes(1);
    expect(result.entry.speaker).toBe('분석가');
    expect(result.entry.note).toBeUndefined();
    expect(result.entry.fallbackReason).toBeUndefined();
    expect(result.entry.finding?.observation).toContain('16번');
  });
});

describe('the repair attempt', () => {
  it('asks again once when the answer fails validation, and says what was wrong', async () => {
    // A message is required; an empty one is a shape failure the model can fix.
    callAgent.mockResolvedValueOnce({ lookups: [], data: { ...goodAnalyst, message: '' }, meta });
    callAgent.mockResolvedValueOnce({ lookups: [], data: goodAnalyst, meta });

    const result = await runTurn({ facts, entries: [] });

    expect(callAgent).toHaveBeenCalledTimes(2);
    // The validator's own complaint is handed back verbatim, naming the field.
    expect(systemPromptOf(1)).toContain('분석가.message');
    expect(systemPromptOf(1)).toContain('직전 응답이 시스템 검증에서 거부되었습니다');
    expect(result.entry.fallbackReason).toBeUndefined();
  });

  it('tells the user the first answer was rejected', async () => {
    callAgent.mockResolvedValueOnce({ lookups: [], data: { ...goodAnalyst, message: '' }, meta });
    callAgent.mockResolvedValueOnce({ lookups: [], data: goodAnalyst, meta });

    const result = await runTurn({ facts, entries: [] });
    expect(result.entry.note).toContain('한 번 더 물어');
  });

  it('asks again when the analyst quotes a number that is not in the data', async () => {
    const invented = {
      ...goodAnalyst,
      finding: { category: '카페', observation: '카페를 29번 쓰셨어요.' },
    };
    callAgent.mockResolvedValueOnce({ lookups: [], data: invented, meta });
    callAgent.mockResolvedValueOnce({ lookups: [], data: goodAnalyst, meta });

    const result = await runTurn({ facts, entries: [] });

    expect(callAgent).toHaveBeenCalledTimes(2);
    expect(systemPromptOf(1)).toContain('29');
    expect(result.entry.finding?.observation).toContain('16번');
  });

  it('asks again when a plan exceeds what the data supports', async () => {
    const entries = [
      { speaker: '분석가', message: '카페를 16번 쓰셨어요.', question: { text: '왜요?' } },
      { speaker: 'user', message: '출근길에요' },
      { speaker: '분석가', message: '어떤 소비부터 줄여볼까요?', question: { text: '어떤 소비부터?' } },
      { speaker: 'user', message: '배달' },
    ];
    // 배달 happens 7 times in 31 days — about twice a week, so 주 6회 is impossible.
    const tooOften = {
      category: '배달',
      cadence: 'week',
      action: '주 6회 배달 줄이기',
      frequency: 6,
      unitAmount: 15_714,
      replacementCost: 5_000,
      message: '배달을 줄여보세요',
      needsUser: false,
    };
    const workable = { ...tooOften, cadence: 'month', action: '월 2회 배달 줄이기', frequency: 2 };

    callAgent.mockResolvedValueOnce({ lookups: [], data: tooOften, meta });
    callAgent.mockResolvedValueOnce({ lookups: [], data: workable, meta });

    const result = await runTurn({ facts, entries });

    expect(callAgent).toHaveBeenCalledTimes(2);
    expect(systemPromptOf(1)).toContain('직전 응답이 시스템 검증에서 거부되었습니다');
    expect(result.entry.plan?.frequency).toBe(2);
    expect(result.entry.fallbackReason).toBeUndefined();
  });

  it('asks again when the reply was cut off', async () => {
    callAgent.mockRejectedValueOnce(new AiShapeError('AI 응답이 중간에 잘렸습니다 (출력 1200 / 상한 1200).'));
    callAgent.mockResolvedValueOnce({ lookups: [], data: goodAnalyst, meta });

    const result = await runTurn({ facts, entries: [] });
    expect(callAgent).toHaveBeenCalledTimes(2);
    expect(result.entry.fallbackReason).toBeUndefined();
  });
});

describe('what is never retried', () => {
  it('does not retry a connection failure', async () => {
    callAgent.mockRejectedValueOnce(new AiError('AI 서버에 연결하지 못했습니다.'));

    const result = await runTurn({ facts, entries: [] });

    expect(callAgent).toHaveBeenCalledTimes(1);
    expect(result.entry.fallbackReason).toContain('AI 호출이 실패해');
    expect(result.waitingFor).toBe('done');
  });

  it('does not call the model at all without consent', async () => {
    const result = await runTurn({ facts: { ...facts, consent: false }, entries: [] });
    expect(callAgent).not.toHaveBeenCalled();
    expect(result.entry.fallbackReason).toContain('동의하지 않아');
  });

  it('does not call the model when the budget is spent', async () => {
    getAiStatus.mockReturnValue({ ready: false });
    const result = await runTurn({ facts, entries: [] });
    expect(callAgent).not.toHaveBeenCalled();
    expect(result.entry.fallbackReason).toContain('예산');
  });
});

describe('when both attempts fail', () => {
  it('falls back and says the retry was tried', async () => {
    callAgent.mockResolvedValueOnce({ lookups: [], data: { ...goodAnalyst, message: '' }, meta });
    callAgent.mockResolvedValueOnce({ lookups: [], data: { ...goodAnalyst, message: '' }, meta });

    const result = await runTurn({ facts, entries: [] });

    expect(callAgent).toHaveBeenCalledTimes(2);
    expect(result.entry.fallbackReason).toContain('한 번 더 물어봤지만');
    // The fallback is never dressed up as an agent discussion.
    expect(result.entry.speaker).toBe('코치');
    expect(result.waitingFor).toBe('done');
    expect(result.report).toBeDefined();
  });

  it('still produces a usable plan from the rules alone', async () => {
    callAgent.mockRejectedValue(new AiError('nope'));
    const result = await runTurn({ facts, entries: [] });
    expect(result.entry.plan?.category).toBeDefined();
    // Money on the fallback path is computed the same way as everywhere else.
    expect(result.entry.plan?.savings.annual).toBeGreaterThanOrEqual(0);
  });
});

describe('the model each role is asked', () => {
  it('routes the turn to the job matching the speaking role', async () => {
    callAgent.mockResolvedValueOnce({ lookups: [], data: goodAnalyst, meta });
    await runTurn({ facts, entries: [] });
    expect(callAgent.mock.calls[0][0].job).toBe('분석가');
  });
});

describe('a quote the user never said', () => {
  const entries = [
    { speaker: '분석가', message: '카페를 16번 쓰셨어요.', question: { text: '왜요?' } },
    { speaker: 'user', message: '출근길에' },
    { speaker: '분석가', message: '그렇군요.', question: { text: '어떤 소비부터?' } },
    { speaker: 'user', message: '배달' },
  ];
  const plan = { category: '배달', cadence: 'month', frequency: 1, unitAmount: 15_700, replacementCost: 6_000, action: '월 1회는 집밥으로 바꾸기', needsUser: false };
  const honest = { ...plan, message: '배달을 7번 쓰셨으니 한 번만 바꿔보죠.' };
  const invented = { ...plan, message: '카페는 그대로 두고 싶다고 하셨으니 배달만 볼게요. 배달 7번 중 한 번이에요.' };

  it('is sent back once with the reason', async () => {
    callAgent.mockResolvedValueOnce({ lookups: [], data: invented, meta });
    callAgent.mockResolvedValueOnce({ lookups: [], data: honest, meta });
    const result = await runTurn({ facts, entries });
    expect(systemPromptOf(1)).toContain('카페를 지키겠다고 말한 적이 없습니다');
    expect(result.entry.message).toContain('한 번만 바꿔보죠');
  });

  it('loses the sentence, and says so, when it comes back twice', async () => {
    callAgent.mockResolvedValue({ lookups: [], data: invented, meta });
    const result = await runTurn({ facts, entries });
    expect(result.entry.fallbackReason).toBeUndefined();
    expect(result.entry.message).not.toContain('하셨으니');
    expect(result.entry.message).toContain('7번 중 한 번');
    expect(result.entry.note).toContain('하지 않은 말');
  });

  it('is left alone when the user did say it', async () => {
    callAgent.mockResolvedValueOnce({ lookups: [], data: invented, meta });
    const said = entries.map((entry, i) => (i === 1 ? { ...entry, message: '카페는 포기 못 해요' } : entry));
    const result = await runTurn({ facts, entries: said });
    expect(callAgent).toHaveBeenCalledTimes(1);
    expect(result.entry.message).toContain('그대로 두고 싶다고 하셨으니');
  });
});
