import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { groupMerchants, type MerchantGroup } from '@/domain/cleanup';
import { demoStatementFile, isDemoData } from '@/domain/demo';
import { loadExampleFlag, saveExampleFlag } from '@/native/example-flag';
import { QUICKSTART_FILE_NAME } from '@/domain/quickstart';
import { dailyTotals, type DayTotal } from '@/domain/daily';
import { monthlyTotals, unitSpread, weekdayDistribution } from '@/domain/distribution';
import {
  applyMapping,
  mergeResults,
  ParseError,
  parseTransactionFiles,
  type ColumnMapping,
  type FileOutcome,
  type ParseResult,
  type SourceFile,
  type TransactionTable,
} from '@/domain/parse-file';
import { categoryPatterns, type CategoryPattern } from '@/domain/patterns';
import { splitByPeriod, thinMonths, type PeriodSplit } from '@/domain/period';
import {
  applyProfile,
  describeRule,
  emptyProfile,
  EXCLUSION_LABEL,
  type Profile,
  type ProfileResult,
} from '@/domain/profile';
import { buildSummary, UNCLASSIFIED, type Summary } from '@/domain/summary';
import { analyzeTransactions, type Analysis, type Transaction } from '@/domain/transactions';
import type { Facts } from '@/domain/agents/types';
import { loadDictionary } from '@/native/dictionary';
import { loadHousehold, saveHousehold } from '@/native/household';
import { loadIncome, saveIncome } from '@/native/income';
import { PickError, pickStatements } from '@/native/files';
import { loadMemory, toHistory, type CoachMemory } from '@/native/coach-memory';
import { fetchAiStatus, type AiStatus } from '@/api/client';
import { useConsult, type ConsultController } from '@/state/useConsult';

/**
 * One analysis session, held in memory for as long as the app is open.
 *
 * Nothing in here is written to disk. The parsed rows, the amounts, the merchant names and the
 * consultation transcript live in this object and nowhere else, which is the mobile form of the
 * promise the web version made: the statement does not leave the device. The cost is that
 * force-quitting the app loses the analysis, and the privacy screen says so plainly rather than
 * leaving the user to find out.
 *
 * The web build kept this in `page.tsx` because it had exactly one page. Here the same state is
 * read by six routes, so it is a provider — but the derivation chain below is deliberately
 * identical, in the same order, so that both apps compute the same numbers from the same file:
 *
 *   parsed -> labelled -> cleanupRows                                 (what 정리하기 asks about)
 *   parsed -> adjusted -> split -> inPeriod -> analysis -> summary -> facts
 */

/** What reading a batch of files ended up needing from the user. */
export type Settled =
  | { kind: 'ready' }
  | { kind: 'mapping' }
  | { kind: 'error'; message: string }
  | { kind: 'cancelled' };

export type ReadingStep = { fileName: string; state: 'waiting' | 'reading' | 'ok' };

/** The one file whose columns could not be recognised, plus whatever is queued behind it. */
export type MappingTask = {
  fileName: string;
  table: TransactionTable;
  message: string;
  pending: FileOutcome[];
  done: ParseResult[];
};

type Session = {
  /* ---- raw ---- */
  parsed: ParseResult | null;
  problems: FileOutcome[];
  profile: Profile;
  consent: boolean;
  includeOutliers: boolean;
  error: string;
  reading: ReadingStep[] | null;
  mapping: MappingTask | null;
  ai: AiStatus | null;
  aiError: string;
  /** What earlier consultations settled. Null until the first read finishes. */
  memory: CoachMemory | null;
  /** Whether that history is allowed to reach the coaches this session. Defaults to off. */
  shareHistory: boolean;

  /* ---- derived, all computed in code ---- */
  cleanupRows: Transaction[];
  groups: MerchantGroup[];
  adjusted: ProfileResult | null;
  split: PeriodSplit | null;
  inPeriod: Transaction[];
  analysis: Analysis | null;
  patterns: CategoryPattern[];
  summary: Summary | null;
  facts: Facts;
  days: DayTotal[];

  /* ---- the consultation ---- */
  consult: ConsultController;

  /* ---- actions ---- */
  openFiles: () => Promise<Settled>;
  /** Reads files already in hand. `openFiles` is this plus the system picker in front of it. */
  ingest: (files: SourceFile[]) => Promise<Settled>;
  /**
   * Takes transactions the user has already confirmed — the image route's end.
   *
   * Everything downstream is the file route's code, unchanged: the same `applyProfile →
   * splitByPeriod → analyzeTransactions → buildSummary → facts` chain, the same agents, the same
   * report. Only the way the rows were obtained differs.
   */
  ingestTransactions: (transactions: Transaction[], source: { files: string[]; caveats?: string[] }) => void;
  /**
   * The *next* period, held beside the current one rather than replacing it.
   *
   * 다음 달에 정말 줄었는지 확인 needs two analyses at once, and until now the second one lived in
   * the panel's own `useState` — which works only because the file route never leaves the screen.
   * The photo route does leave it: picking images opens the import modal, and local state does
   * not survive the trip. So the comparison lives here, where both routes can reach it and a
   * returning user still sees the result they just produced.
   */
  comparison: { analysis: Analysis; files: string[] } | null;
  setComparison: (next: { analysis: Analysis; files: string[] } | null) => void;
  /** Capture-specific warnings that belong in the analysis — see `captureCaveats`. */
  importCaveats: string[];
  chooseMapping: (mapping: ColumnMapping) => Settled;
  skipMapping: () => Settled;
  setProfile: (next: Profile) => void;
  setConsent: (next: boolean) => void;
  setIncludeOutliers: (next: boolean) => void;
  setShareHistory: (next: boolean) => void;
  /** Re-reads the stored history, after the privacy screen deletes it or a plan is recorded. */
  reloadMemory: () => void;
  refreshAi: () => void;
  restart: () => void;
};

/** A placeholder shape for the consultation hook before any file is read; no request uses it. */
const NO_FACTS: Facts = {
  periodDays: 30,
  fileCount: 1,
  categories: [],
  repeated: [],
  patterns: [],
  keep: [],
  consent: false,
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  /** The next period, for 다음 달에 정말 줄었는지 확인. Never persisted, like the analysis itself. */
  const [comparison, setComparison] = useState<{ analysis: Analysis; files: string[] } | null>(null);
  const [problems, setProblems] = useState<FileOutcome[]>([]);
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [consent, setConsent] = useState(false);

  /**
   * Take-home pay, read once at launch and written back whenever it changes.
   *
   * The ref is what keeps the first render from erasing a stored figure: the profile starts
   * empty, so a naive save-on-change would write null over the salary before the read that was
   * about to supply it had landed.
   */
  const incomeLoaded = useRef(false);
  useEffect(() => {
    let live = true;
    void loadIncome().then((value) => {
      if (!live) return;
      if (value) setProfile((current) => ({ ...current, monthlyIncome: value }));
      incomeLoaded.current = true;
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (incomeLoaded.current) void saveIncome(profile.monthlyIncome);
  }, [profile.monthlyIncome]);

  /* Household size, under the same rule: no write until the read has answered. */
  const householdLoaded = useRef(false);
  useEffect(() => {
    let live = true;
    void loadHousehold().then((value) => {
      if (!live) return;
      if (value) setProfile((current) => ({ ...current, household: value }));
      householdLoaded.current = true;
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (householdLoaded.current) void saveHousehold(profile.household ?? null);
  }, [profile.household]);

  const [includeOutliers, setIncludeOutliers] = useState(false);
  const [error, setError] = useState('');
  const [reading, setReading] = useState<ReadingStep[] | null>(null);
  const [mapping, setMapping] = useState<MappingTask | null>(null);
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [aiError, setAiError] = useState('');
  const [aiNonce, setAiNonce] = useState(0);

  /**
   * What earlier consultations settled, and whether the user wants it used this time.
   *
   * Two separate things on purpose. The memory is loaded whatever happens — the privacy screen
   * has to be able to report and delete it — but it only reaches `facts` while `shareHistory` is
   * on, and that switch defaults to off and is asked for separately from the AI consent.
   */
  const [memory, setMemory] = useState<CoachMemory | null>(null);
  const [shareHistory, setShareHistory] = useState(false);
  /** Warnings about how this month was captured, carried into the coaching as caveats. */
  const [importCaveats, setImportCaveats] = useState<string[]>([]);

  const reloadMemory = useCallback(() => {
    void loadMemory().then(setMemory);
  }, []);
  useEffect(reloadMemory, [reloadMemory]);

  /* ---------------- availability of the paid path ---------------- */

  /**
   * Asks the server whether the paid path is actually usable.
   *
   * The consent switch has to tell the truth: offering "AI 코치와 상담" and then silently falling
   * back to the rule-based path is the thing this check exists to prevent. A failure here is kept
   * as its own message because "서버에 연결하지 못했다" and "예산을 다 썼다" need different
   * answers from the user.
   */
  useEffect(() => {
    let live = true;
    setAiError('');
    fetchAiStatus()
      .then((value) => {
        if (live) setAi(value);
      })
      .catch((cause: unknown) => {
        if (!live) return;
        setAi(null);
        setAiError(cause instanceof Error ? cause.message : '코칭 서버 상태를 확인하지 못했어요.');
      });
    return () => {
      live = false;
    };
  }, [aiNonce]);

  /* ---------------- derived ---------------- */

  /** Every parsed row with the user's own category labels applied — what 정리하기 works from. */
  const labelled = useMemo(
    () =>
      parsed
        ? parsed.transactions.map((item) =>
            profile.labels[item.merchant] ? { ...item, category: profile.labels[item.merchant] } : item,
          )
        : [],
    [parsed, profile.labels],
  );

  /**
   * 정리하기 only ever asks about rows that are actually in the statement period.
   *
   * Without this it leads with an instalment's original purchase from months earlier — a row the
   * analysis has already set aside — which both dominates the list and asks the user to classify
   * something that does not count. Exclusions are deliberately *not* applied first, so a merchant
   * stays visible (and un-tickable) after it has been ticked.
   */
  const cleanupRows = useMemo(() => splitByPeriod(labelled).kept, [labelled]);
  const groups = useMemo(() => groupMerchants(cleanupRows), [cleanupRows]);

  const adjusted = useMemo(() => (parsed ? applyProfile(parsed.transactions, profile) : null), [parsed, profile]);

  /**
   * Instalments still being paid off are listed under their *original* purchase date, which can
   * be months before the statement. Left in, they stretch the period and wreck every per-month
   * figure — see domain/period.ts. They are set aside by default and can be put back.
   */
  const split = useMemo(() => (adjusted ? splitByPeriod(adjusted.kept) : null), [adjusted]);
  const inPeriod = useMemo(
    /* Everything uploaded. The period is no longer narrowed behind the user's back — see
       domain/period.ts for why that protection became a caveat instead. */
    () => split?.kept ?? [],
    [split],
  );

  const analysis = useMemo(() => (split ? analyzeTransactions(inPeriod) : null), [split, inPeriod]);
  // Shared by the agents (through `facts`) and by the report, so both describe the same habit.
  const patterns = useMemo(() => categoryPatterns(inPeriod), [inPeriod]);
  const days = useMemo(() => dailyTotals(inPeriod, analysis?.period ?? null), [inPeriod, analysis]);

  const summary = useMemo(
    () =>
      analysis && parsed && adjusted && split
        ? buildSummary(analysis, profile, {
            fileCount: Math.max(1, parsed.files.length),
            skippedRows: parsed.skipped.length,
            excludedTotal: adjusted.excludedTotal,
            thin: thinMonths(split),
          })
        : null,
    [analysis, parsed, adjusted, split, profile],
  );

  /* The shape of the month, beyond its totals. All counted from the same rows. */
  const monthly = useMemo(() => monthlyTotals(inPeriod), [inPeriod]);
  const weekdays = useMemo(() => weekdayDistribution(inPeriod), [inPeriod]);
  const spread = useMemo(() => unitSpread(inPeriod), [inPeriod]);

  /**
   * The exclusions already in force, as conditions rather than as the user's own sentences.
   *
   * Sending `rule.text` would send whatever they typed; sending the structured effect says the
   * same thing to an agent without putting free text on the wire.
   */
  const appliedRules = useMemo<Facts['appliedRules']>(
    () =>
      profile.rules.map((rule) => ({
        action: EXCLUSION_LABEL[rule.action] as '업무·출장비' | '정산받음',
        condition: describeRule(rule.when),
      })),
    [profile.rules],
  );

  const facts = useMemo<Facts>(
    () =>
      summary
        ? {
            periodDays: summary.periodDays,
            fileCount: summary.fileCount,
            /*
              Only the category rollups ever leave the device — never a merchant name or a row.

              미분류 is dropped before they go. It is not a category, it is the absence of one,
              and handing it over put the coaches in the position of discussing it: "미분류가
              23%로 가장 큽니다" is a sentence about the app's own classifier, not about the
              user's spending, and it is useless advice however well phrased. The user's note
              on this was blunt — "뭐 미분류 어쩌고 이런거말고, 카페를 많이 이용하시네요
              편의점결제량이 많네요 이런식으로".

              Nothing is hidden by this: how much is unclassified already reaches them as a
              caveat below, which is the honest form — a limit on the data rather than a thing
              to have an opinion about. Filtering it out of `categories` also keeps it out of
              `targetableFigures`, so no plan can be written against it.
            */
            categories: summary.categories
              .filter((item) => item.category !== UNCLASSIFIED)
              .map((item) => ({
                category: item.category,
                total: item.total,
                count: item.count,
              })),
            repeated: summary.repeated.filter((item) => item.category !== UNCLASSIFIED),
            patterns: patterns.filter((item) => item.category !== UNCLASSIFIED),
            ...(monthly.length > 1 ? { monthly } : {}),
            weekdays,
            unitSpread: spread.filter((item) => item.category !== UNCLASSIFIED),
            // Labels only; the detail sentences stay on the phone. Capture warnings go first —
            // "half the month is missing" changes how everything below it should be read.
            caveats: [...importCaveats, ...summary.caveats.map((caveat) => caveat.label)],
            ...(appliedRules?.length ? { appliedRules } : {}),
            keep: [],
            // Carried over only when the user ticked the second switch — see `shareHistory`.
            ...(shareHistory && memory ? { history: toHistory(memory) } : {}),
            ...(profile.monthlyIncome ? { monthlyIncome: profile.monthlyIncome } : {}),
            ...(profile.household ? { householdSize: profile.household } : {}),
            consent,
          }
        : NO_FACTS,
    [summary, patterns, monthly, weekdays, spread, appliedRules, shareHistory, memory, profile.monthlyIncome, profile.household, consent],
  );

  const consult = useConsult(facts);

  /* ---------------- reading files ---------------- */

  /**
   * Turns a batch of per-file outcomes into either an analysis or a question for the user.
   *
   * Same shape and same order of checks as the web build: a file that needs manual mapping blocks
   * on the user, unreadable files are reported together, and a single readable file is enough to
   * go on with.
   */
  const settle = useCallback(async (outcomes: FileOutcome[], done: ParseResult[]): Promise<Settled> => {
    const ok = [...done, ...outcomes.flatMap((item) => (item.status === 'ok' ? [item.result] : []))];
    const needsMapping = outcomes.filter((item) => item.status === 'needs-mapping');
    const failed = outcomes.filter((item) => item.status === 'error');

    if (needsMapping.length > 0) {
      const [first, ...rest] = needsMapping;
      if (first.status !== 'needs-mapping') return { kind: 'error', message: '파일을 읽지 못했습니다.' };
      setProblems(failed);
      setMapping({
        fileName: first.fileName,
        table: first.table,
        message: '머리글 행과 열을 직접 골라 주세요.',
        pending: rest,
        done: ok,
      });
      return { kind: 'mapping' };
    }

    if (ok.length === 0) {
      const first = failed.find((item) => item.status === 'error');
      const message =
        first && first.status === 'error'
          ? first.fileName + ': ' + first.message
          : '읽을 수 있는 파일이 없습니다. 카드사에서 받은 이용내역 파일인지 확인해 주세요.';
      setError(message);
      setMapping(null);
      return { kind: 'error', message };
    }

    const merged = mergeResults(ok);

    /**
     * Anything this phone was taught before is applied the moment the file is read, so a merchant
     * the user has already explained is never asked about twice — including next month, with a
     * fresh statement carrying the same merchant. Done here rather than in an effect: it is part
     * of reading the file, not a reaction to it.
     */
    const dictionary = await loadDictionary();
    if (Object.keys(dictionary).length) {
      setProfile((current) => {
        const labels = { ...current.labels };
        let learned = 0;
        for (const item of merged.transactions) {
          // A label set in this session always wins over the stored one.
          if (dictionary[item.merchant] && !labels[item.merchant]) {
            labels[item.merchant] = dictionary[item.merchant];
            learned += 1;
          }
        }
        return learned ? { ...current, labels } : current;
      });
    }

    setParsed(merged);
    setProblems(failed);
    setError('');
    setMapping(null);

    /*
      The example statement arrives already consented to.

      This switch defaults to off, and it must: sending somebody's spending anywhere is theirs to
      agree to, once they know what goes. The example is the one case where that reasoning does
      not apply — the rows are invented, belong to nobody, and there is no one to ask. Leaving it
      off there protects no one and costs the visitor the only thing they came to see: the
      consultation quietly degrades to its single rule-based turn, which is indistinguishable
      from the feature being broken.

      Only ever set true, and only for the example. A real import leaves whatever the person
      chose exactly as they chose it.
    */
    if (isDemoData(merged)) setConsent(true);
    /* Only the example is remembered across a reload, and only as a flag — see example-flag.ts. */
    void saveExampleFlag(isDemoData(merged));

    return { kind: 'ready' };
  }, []);

  /**
   * Reads a batch of files that are already in hand.
   *
   * Split out from `openFiles` so that "where the bytes came from" and "what we do with them" are
   * separate concerns: the picker is a platform API with a cancel state and its own failure modes,
   * while this is the part worth exercising on its own.
   */
  const ingest = useCallback(
    async (files: SourceFile[]): Promise<Settled> => {
      if (!files.length) return { kind: 'cancelled' };
      setError('');
      try {
        setReading(files.map((file) => ({ fileName: file.name, state: 'waiting' })));

        // Progress comes from the parser's own per-file callback — never from a timer.
        const outcomes = await parseTransactionFiles(files, (done) => {
          setReading((current) =>
            current
              ? current.map((step, index) => ({
                  ...step,
                  state: index < done ? 'ok' : index === done ? 'reading' : 'waiting',
                }))
              : current,
          );
        });

        return await settle(outcomes, []);
      } catch (cause) {
        const message = cause instanceof ParseError ? cause.message : '파일을 읽지 못했습니다. 다시 시도해 주세요.';
        setError(message);
        return { kind: 'error', message };
      } finally {
        setReading(null);
      }
    },
    [settle],
  );

  /**
   * The image route's exit, and the file route's shape.
   *
   * A `ParseResult` is assembled by hand here because that is what the rest of the app consumes.
   * The mapping is synthetic — these rows came from a screen, not from columns — but every
   * consumer only reads `transactions`, `skipped` and `files`, and keeping one shape means the
   * analysis, cleanup, consultation and report code paths do not learn that images exist.
   */
  const ingestTransactions = useCallback(
    (transactions: Transaction[], source: { files: string[]; caveats?: string[] }) => {
      setError('');
      setProblems([]);
      setMapping(null);
      setImportCaveats(source.caveats ?? []);
      /*
        A month estimated from three answers carries nothing the user has not just typed: the
        totals sent to the coaches are arithmetic on the frequencies they chose a screen ago.
        Leaving the switch off there protects nothing and costs them the consultation, which is
        the only reason they answered. A real import never passes through here.
      */
      if (source.files.includes(QUICKSTART_FILE_NAME)) setConsent(true);
      void saveExampleFlag(false);
      setParsed({
        transactions: [...transactions].sort((a, b) => a.date.localeCompare(b.date)),
        skipped: [],
        mapping: { headerRow: 0, date: 0, merchant: 1, amount: 2, category: null, installment: null },
        headers: [],
        source: 'manual',
        files: source.files,
      });
    },
    [],
  );

  /* Bring the example back after a reload, if it was what was open. Never a real statement. */
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    void loadExampleFlag().then((on) => {
      if (on) void ingest([demoStatementFile()]);
    });
  }, [ingest]);

  const openFiles = useCallback(async (): Promise<Settled> => {
    setError('');
    try {
      const files = await pickStatements();
      return await ingest(files);
    } catch (cause) {
      const message = cause instanceof PickError ? cause.message : '파일을 읽지 못했습니다. 다시 시도해 주세요.';
      setError(message);
      return { kind: 'error', message };
    }
  }, [ingest]);

  /** Applies a hand-picked mapping, and reuses it for any remaining file of the same shape. */
  const chooseMapping = useCallback(
    (chosen: ColumnMapping): Settled => {
      if (!mapping) return { kind: 'error', message: '적용할 파일이 없습니다.' };

      let result: ParseResult;
      try {
        result = applyMapping(mapping.table, chosen, 'manual', mapping.fileName);
      } catch (cause) {
        const message = cause instanceof ParseError ? cause.message : '이 설정으로는 읽지 못했습니다.';
        setMapping({ ...mapping, message });
        return { kind: 'mapping' };
      }

      const done = [...mapping.done, result];
      const stillPending: FileOutcome[] = [];

      for (const item of mapping.pending) {
        if (item.status !== 'needs-mapping') {
          stillPending.push(item);
          continue;
        }
        // Card sites export the same layout every month, so the same mapping usually fits.
        try {
          done.push(applyMapping(item.table, chosen, 'manual', item.fileName));
        } catch {
          stillPending.push(item);
        }
      }

      /* `settle` is async only because of the stored dictionary, and the caller needs its routing
         decision now — so the outcome is derived here and the state update runs behind it. */
      const immediate: Settled = stillPending.some((item) => item.status === 'needs-mapping')
        ? { kind: 'mapping' }
        : { kind: 'ready' };
      void settle(stillPending, done);
      return immediate;
    },
    [mapping, settle],
  );

  const skipMapping = useCallback((): Settled => {
    if (!mapping) return { kind: 'error', message: '건너뛸 파일이 없습니다.' };
    const immediate: Settled = mapping.pending.some((item) => item.status === 'needs-mapping')
      ? { kind: 'mapping' }
      : mapping.done.length
        ? { kind: 'ready' }
        : { kind: 'error', message: '읽을 수 있는 파일이 없습니다. 열을 직접 골라 주세요.' };
    if (immediate.kind === 'error') setError(immediate.message);
    void settle(mapping.pending, mapping.done);
    return immediate;
  }, [mapping, settle]);

  const restart = useCallback(() => {
    consult.reset();
    void saveExampleFlag(false);
    setParsed(null);
    /* The comparison is *about* the analysis being thrown away; keeping it would leave the report
       showing last month's reduction against a month that is no longer loaded. */
    setComparison(null);
    setProblems([]);
    /* Take-home pay and household size survive: they describe the person, not the statement being replaced. */
    setProfile((current) => ({ ...emptyProfile(), monthlyIncome: current.monthlyIncome, household: current.household }));
    setConsent(false);
    setIncludeOutliers(false);
    setError('');
    setMapping(null);
    setReading(null);
    setImportCaveats([]);
  }, [consult]);

  const value: Session = {
    parsed,
    problems,
    profile,
    consent,
    includeOutliers,
    error,
    reading,
    mapping,
    ai,
    aiError,
    memory,
    shareHistory,
    cleanupRows,
    groups,
    adjusted,
    split,
    inPeriod,
    analysis,
    patterns,
    summary,
    facts,
    days,
    consult,
    openFiles,
    ingest,
    ingestTransactions,
    comparison,
    setComparison,
    importCaveats,
    chooseMapping,
    skipMapping,
    setProfile,
    setConsent,
    setIncludeOutliers,
    setShareHistory,
    reloadMemory,
    refreshAi: () => setAiNonce((current) => current + 1),
    restart,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
