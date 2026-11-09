import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Button, LinkButton } from '@/ui/Button';
import type { Transaction } from '@/domain/transactions';
import { Disclosure } from '@/ui/Disclosure';
import { Field } from '@/ui/Field';
import { Tag } from '@/ui/Figure';
import { Meter } from '@/ui/Meter';
import { Notice } from '@/ui/Notice';
import { Divider, Panel } from '@/ui/Panel';
import { KeyboardScreen, Screen } from '@/ui/Screen';
import { Chip, ChipRow, Segments } from '@/ui/Chip';
import { Sheet, SheetOption } from '@/ui/Sheet';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { SwitchRow } from '@/ui/TransactionList';
import { CATEGORIES } from '@/domain/categorize';
import { focusGroups, similarUnlabelled, type MerchantGroup } from '@/domain/cleanup';
import { won } from '@/domain/format';
import { EXCLUSION_HINT, EXCLUSION_LABEL, matchesRule, type Exclusion, type Rule } from '@/domain/profile';
import { remember } from '@/native/dictionary';
import { postCleanupAssist } from '@/api/client';
import { useSession } from '@/state/session';
import { color, radius, space, TOUCH } from '@/theme/tokens';

/**
 * 정리하기 — everything the data cannot know, and nothing else.
 *
 * Two questions only: which of these payments were not really yours, and what are the shops the
 * app could not recognise. Both are optional. "아는 것만 체크하고 넘어가세요" is the literal
 * instruction, because a half-filled form still improves the analysis and an abandoned one does
 * not.
 *
 * Three things make it finishable on a phone. Branches collapse — GS25 역삼점 and GS25 선릉점 are
 * one row, decided once. The list stops where the remaining rows stop moving the total. And the
 * alternative to tapping through sixty rows is a sentence: "평일 점심에 2만원 넘게 쓴 건 정산받은
 * 거예요" is read by the model into conditions, and the *code* decides which rows those touch and
 * shows the count and the money before anything is applied.
 */

type ConditionChoice = { label: string; when: Rule['when'] };

type AssistProposal = {
  labels: { merchant: string; category: string }[];
  rules: { text: string; when: Rule['when']; action: Exclusion }[];
  /**
   * Rules the helper understood but could not make applicable.
   *
   * These used to be deleted on the server without a word — "주유소 결제는 전부 회사 출장비예요"
   * came back with no condition attached and simply vanished, so the user saw one rule where
   * they had described two. They now arrive here with the conditions they could plausibly mean,
   * and nothing is applied until a condition is chosen.
   */
  needsCondition?: { text: string; action: Exclusion; choices: ConditionChoice[] }[];
  notice?: string;
};

const NOTE_PLACEHOLDER =
  '예를 들면 이렇게요.\n· 평일 점심에 2만원 넘게 쓴 건 여럿이 먹고 정산받은 거예요\n· 주유소 결제는 전부 회사 출장비예요';

const EXCLUSIONS: { value: Exclusion; label: string }[] = [
  { value: 'business', label: EXCLUSION_LABEL.business },
  { value: 'settled', label: EXCLUSION_LABEL.settled },
];

/**
 * The purchases inside one merchant group, with the time of each.
 *
 * Capped at four with a count for the rest: the list is here to jog a memory, and a group of
 * thirty 편의점 rows would push every other group off the screen. Four is enough to recognise
 * a pattern and short enough that the control underneath stays in view.
 */
const SHOWN = 4;

function Receipts({ group, rows }: { group: MerchantGroup; rows: Transaction[] }) {
  const mine = rows
    .filter((row) => group.merchants.includes(row.merchant) && row.amount > 0)
    .sort((a, b) => (a.date === b.date ? (a.time ?? '').localeCompare(b.time ?? '') : a.date.localeCompare(b.date)));

  if (!mine.length) return null;
  const hidden = mine.length - SHOWN;

  return (
    <View style={{ gap: 6, paddingLeft: space.sm, borderLeftWidth: 2, borderLeftColor: color.sunken }}>
      {mine.slice(0, SHOWN).map((row, index) => (
        <View
          key={index}
          style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm }}
        >
          <Txt variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
            {row.merchant}
          </Txt>
          <Num variant="micro" tone="faint">
            {row.date.slice(5).replace('-', '.')}
            {row.time ? ` ${row.time}` : ''}
          </Num>
          <Num variant="caption">{won(row.amount)}</Num>
        </View>
      ))}
      {hidden > 0 ? (
        <Num variant="micro" tone="faint">
          외 {hidden}건
        </Num>
      ) : null}
    </View>
  );
}

export default function CleanupRoute() {
  const { groups, cleanupRows, profile, setProfile, ai, parsed } = useSession();

  const [showAll, setShowAll] = useState(false);
  const [note, setNote] = useState('');
  const [nameConsent, setNameConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [proposal, setProposal] = useState<AssistProposal | null>(null);
  const [editing, setEditing] = useState<MerchantGroup | null>(null);
  const [share, setShare] = useState(String(profile.sharePerPerson));

  const { focus, rest } = useMemo(() => focusGroups(groups), [groups]);
  const shown = showAll ? groups : focus;

  if (!parsed) {
    return (
      <>
        <TopBar title="정리하기" step={0} onBack={() => router.back()} />
        <Screen>
          <Notice tone="quiet" title="정리할 내역이 없어요" detail="카드 이용내역 파일을 먼저 올려주세요." />
          <Button label="내역 가져오기" kind="secondary" onPress={() => router.push('/import/issuer')} />
        </Screen>
      </>
    );
  }

  /* A group is decided as a unit: every merchant behind the row gets the same answer. */
  const choiceOf = (group: MerchantGroup) => profile.excluded[group.merchants[0]];
  const labelOf = (group: MerchantGroup) => profile.labels[group.merchants[0]] ?? '';
  const decided = (group: MerchantGroup) =>
    Boolean(choiceOf(group)) || !group.unclassified || Boolean(labelOf(group));

  const accounted = groups.filter(decided).reduce((sum, group) => sum + group.total, 0);
  const everything = groups.reduce((sum, group) => sum + group.total, 0);
  const percent = everything > 0 ? Math.round((accounted / everything) * 100) : 100;

  const settledCount = groups.filter((group) => choiceOf(group) === 'settled').length;
  const unlabelled = groups.filter((group) => group.unclassified && !labelOf(group) && !choiceOf(group));

  const setChoice = (group: MerchantGroup, value: Exclusion | undefined) => {
    const excluded = { ...profile.excluded };
    const labels = { ...profile.labels };
    for (const merchant of group.merchants) {
      if (value) {
        excluded[merchant] = value;
        // Money that is not the user's does not need a category.
        delete labels[merchant];
      } else {
        delete excluded[merchant];
      }
    }
    setProfile({ ...profile, excluded, labels });
  };

  /** Labels the group, teaches the phone, and offers the same answer to merchants that rhyme. */
  const setLabel = (group: MerchantGroup, category: string) => {
    const labels = { ...profile.labels };
    for (const merchant of group.merchants) {
      if (category) labels[merchant] = category;
      else delete labels[merchant];
    }

    /**
     * Other merchants sharing a word with this one.
     *
     * This is what makes teaching the app worthwhile: naming 통계청구내매점 as 카페 should settle
     * every other 매점 in the file at the same time, rather than asking again for each.
     */
    const similar = category
      ? similarUnlabelled(groups, group).filter((item) => !labelOf(item) && !choiceOf(item))
      : [];
    for (const item of similar) for (const merchant of item.merchants) labels[merchant] = category;

    setProfile({ ...profile, labels });
    if (category) {
      const taught = [...group.merchants, ...similar.flatMap((item) => item.merchants)];
      void remember(Object.fromEntries(taught.map((merchant) => [merchant, category])));
    }
  };

  const askAssist = async () => {
    setBusy(true);
    setError('');
    setProposal(null);
    try {
      const payload = await postCleanupAssist<AssistProposal>({
        // Only the names of merchants we still cannot place, and only with consent.
        merchants: nameConsent ? unlabelled.flatMap((group) => group.merchants).slice(0, 40) : [],
        note,
        nameConsent,
      });
      setProposal(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '정리 도우미를 실행하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  /** What each proposed rule would actually do, counted against the real rows. */
  const ruleImpact = (rule: { when: Rule['when']; action: Exclusion }) => {
    const hits = cleanupRows.filter((item) =>
      matchesRule(item, { id: 'preview', text: '', when: rule.when, action: rule.action }),
    );
    return { count: hits.length, total: hits.reduce((sum, item) => sum + Math.abs(item.amount), 0) };
  };

  /**
   * Moves a rule from "needs a condition" into the ordinary pending list.
   *
   * It is still not applied — it joins the proposal the user confirms with 적용하기, and the row
   * above it already shows how many transactions the chosen condition touches. The point of this
   * screen is that nothing changes a total until the user has seen what it would do.
   */
  const acceptCondition = (index: number, choice: ConditionChoice) => {
    setProposal((current) => {
      if (!current?.needsCondition) return current;
      const pending = current.needsCondition[index];
      if (!pending) return current;
      return {
        ...current,
        rules: [...current.rules, { text: pending.text, when: choice.when, action: pending.action }],
        needsCondition: current.needsCondition.filter((_, position) => position !== index),
      };
    });
  };

  const applyProposal = () => {
    if (!proposal) return;
    const labels = { ...profile.labels };
    for (const { merchant, category } of proposal.labels) labels[merchant] = category;
    void remember(Object.fromEntries(proposal.labels.map(({ merchant, category }) => [merchant, category])));

    const rules: Rule[] = proposal.rules.map((rule, index) => ({
      id: 'rule-' + Date.now() + '-' + index,
      text: rule.text,
      when: rule.when,
      action: rule.action,
    }));

    setProfile({ ...profile, labels, rules: [...profile.rules, ...rules] });
    setProposal(null);
    setNote('');
  };

  const commitShare = () => {
    const digits = share.replace(/[^\d]/g, '');
    setProfile({ ...profile, sharePerPerson: digits ? Math.max(0, Number(digits)) : 0 });
  };

  return (
    <KeyboardScreen>
      <TopBar title="정리하기" step={0} onBack={() => router.back()} />
      <Screen
        action={
          <View style={{ gap: space.sm }}>
            <Button label="저장하고 분석으로" full onPress={() => router.back()} />
          </View>
        }
      >
        <Txt variant="read" tone="muted">
          아는 것만 체크하고 돌아가셔도 됩니다. 고친 만큼 분석이 정확해지고, 애매한 건 비워두거나 아래에 말로
          설명해 주세요.
        </Txt>

        <Panel>
          <Meter label="어디에 쓴 건지 확인된 지출" used={percent} cap={100} suffix="%" />
          <Num variant="caption" tone="faint" style={{ marginTop: space.sm }}>
            {won(accounted)} / {won(everything)}
            {unlabelled.length ? ' · 아직 모르는 곳 ' + unlabelled.length + '개' : ' · 전부 확인됐어요'}
          </Num>
        </Panel>

        {/* --- say it in words --- */}
        <Panel
          title="상황을 말로 알려주기"
          footnote="해석한 결과를 먼저 보여드리고, 확인하시면 적용합니다. 금액 계산은 코드가 합니다."
        >
          <Field
            value={note}
            onChangeText={setNote}
            placeholder={NOTE_PLACEHOLDER}
            multiline
            rows={4}
            maxLength={600}
            label="하나씩 체크하기 번거로운 건 문장으로"
          />

          {unlabelled.length > 0 ? (
            <View style={{ marginTop: space.base }}>
              <SwitchRow
                tone="quiet"
                title={'모르는 가맹점 ' + unlabelled.length + '곳의 이름을 보내서 자동으로 분류하기'}
                detail="가맹점 이름만 보냅니다. 금액·날짜·횟수는 보내지 않아요."
                value={nameConsent}
                onChange={setNameConsent}
              />
            </View>
          ) : null}

          <View style={{ marginTop: space.base }}>
            <Button
              label={busy ? '해석하는 중…' : '해석해서 적용하기'}
              kind="secondary"
              busy={busy}
              disabled={busy || !ai?.ready || (!note.trim() && !nameConsent)}
              onPress={() => void askAssist()}
            />
          </View>
          {!ai?.ready ? (
            <Txt variant="caption" tone="faint" style={{ marginTop: space.sm }}>
              지금은 문장으로 알려주시는 기능을 쓸 수 없어요. 아래에서 직접 체크해 주세요.
            </Txt>
          ) : null}

          {error ? (
            <View style={{ marginTop: space.md }}>
              <Notice tone="alert" title="해석하지 못했어요" detail={error} />
            </View>
          ) : null}

          {proposal ? (
            <View style={{ marginTop: space.base }}>
              <Panel tone="pine" title="이렇게 이해했어요">
                {proposal.labels.length ? (
                  <View style={{ gap: space.xs, marginBottom: space.md }}>
                    <Txt variant="micro" tone="faint">
                      자동 분류 {proposal.labels.length}곳
                    </Txt>
                    {proposal.labels.slice(0, 8).map((item) => (
                      <Txt key={item.merchant} variant="body" numberOfLines={1}>
                        {item.merchant} → <Txt variant="bodyStrong">{item.category}</Txt>
                      </Txt>
                    ))}
                    {proposal.labels.length > 8 ? (
                      <Txt variant="caption" tone="faint">
                        … 외 {proposal.labels.length - 8}곳
                      </Txt>
                    ) : null}
                  </View>
                ) : null}

                {proposal.rules.length ? (
                  <View style={{ gap: space.sm }}>
                    <Txt variant="micro" tone="faint">
                      규칙 {proposal.rules.length}개
                    </Txt>
                    {proposal.rules.map((rule, index) => {
                      const impact = ruleImpact(rule);
                      return (
                        <View key={index} style={{ gap: 1 }}>
                          <Txt variant="bodyStrong">{rule.text}</Txt>
                          <Num variant="caption" tone="muted">
                            → {EXCLUSION_LABEL[rule.action]} · {impact.count}건 {won(impact.total)} 해당
                            {impact.count === 0 ? ' (해당 거래 없음)' : ''}
                          </Num>
                        </View>
                      );
                    })}
                  </View>
                ) : null}

                {proposal.needsCondition?.length ? (
                  <View style={{ gap: space.md, marginTop: proposal.rules.length ? space.base : 0 }}>
                    <View style={{ gap: 2 }}>
                      <Txt variant="micro" tone="faint">
                        조건 확인 필요 {proposal.needsCondition.length}개
                      </Txt>
                      <Txt variant="caption" tone="muted">
                        어떤 결제에 적용할지가 빠져 있어 아직 적용하지 않았어요. 조건을 고르면 몇 건이 해당되는지
                        먼저 보여드립니다.
                      </Txt>
                    </View>

                    {proposal.needsCondition.map((pending, index) => (
                      <View key={index} style={{ gap: space.sm }}>
                        <Txt variant="bodyStrong">{pending.text}</Txt>
                        <Num variant="caption" tone="muted">
                          → {EXCLUSION_LABEL[pending.action]}
                        </Num>
                        {pending.choices.length ? (
                          <ChipRow>
                            {pending.choices.map((choice) => {
                              const impact = ruleImpact({ when: choice.when, action: pending.action });
                              return (
                                <Chip
                                  key={choice.label}
                                  label={`${choice.label} · ${impact.count}건`}
                                  onPress={() => acceptCondition(index, choice)}
                                />
                              );
                            })}
                          </ChipRow>
                        ) : (
                          <Txt variant="caption" tone="clay">
                            적용할 조건을 찾지 못했어요. 「{EXCLUSION_LABEL[pending.action]}」 체크로 직접 골라주세요.
                          </Txt>
                        )}
                      </View>
                    ))}
                  </View>
                ) : null}

                {!proposal.labels.length && !proposal.rules.length && !proposal.needsCondition?.length ? (
                  <Txt variant="body" tone="muted">
                    {proposal.notice ?? '적용할 내용을 찾지 못했어요. 조금 더 구체적으로 적어주세요.'}
                  </Txt>
                ) : (
                  <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.base }}>
                    <Button label="적용하기" onPress={applyProposal} />
                    <Button label="취소" kind="ghost" onPress={() => setProposal(null)} />
                  </View>
                )}
              </Panel>
            </View>
          ) : null}
        </Panel>

        {/* --- the list --- */}
        <Panel
          title="가맹점 확인"
          padded={false}
          footnote={
            EXCLUSION_LABEL.business +
            ': ' +
            EXCLUSION_HINT.business +
            '  ·  ' +
            EXCLUSION_LABEL.settled +
            ': ' +
            EXCLUSION_HINT.settled
          }
        >
          {shown.map((group, index) => {
            const choice = choiceOf(group);
            const label = labelOf(group);
            return (
              <View key={group.key}>
                {index > 0 ? <Divider inset={space.base} /> : null}
                <View style={{ paddingHorizontal: space.base, paddingVertical: space.md, gap: space.sm }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'baseline',
                      justifyContent: 'space-between',
                      gap: space.sm,
                    }}
                  >
                    <Txt variant="bodyStrong" style={{ flexShrink: 1 }} numberOfLines={1}>
                      {group.label}
                    </Txt>
                    <Num variant="bodyStrong">
                      {won(group.total)}
                      <Num variant="caption" tone="faint">
                        {'  ' + group.count}건
                      </Num>
                    </Num>
                  </View>

                  {/*
                    What the group is actually made of, shown rather than offered.

                    "GS25 외 3곳 · 4건 · 14,800원" is a thing you can label but not recognise, and
                    labelling something you do not recognise is guessing. These lines were behind
                    a 언제 썼는지 보기 toggle; a disclosure you have to open to answer the question
                    on the same row is a disclosure that should not exist.
                  */}
                  <Receipts group={group} rows={cleanupRows} />

                  {/*
                    One control, not three.

                    업무·출장비 and 정산받음 used to be a segmented pair sitting on every row next
                    to the category button — two controls answering a question most rows never
                    raise, on every row. They are now the last two options inside the category
                    sheet, because "이건 내 소비가 아니에요" is an answer to "이건 뭐예요", not a
                    separate axis.
                  */}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={group.label + ' 분류 고르기'}
                    onPress={() => setEditing(group)}
                    style={({ pressed }) => ({
                      minHeight: 38,
                      alignSelf: 'flex-start',
                      justifyContent: 'center',
                      paddingHorizontal: space.md,
                      borderRadius: radius.sm,
                      borderWidth: 1,
                      borderColor: choice
                        ? color.clayEdge
                        : group.unclassified && !label
                          ? color.brand
                          : color.hairlineStrong,
                      backgroundColor: choice
                        ? color.claySoft
                        : group.unclassified && !label
                          ? color.brandSoft
                          : color.surface,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Txt
                      variant="label"
                      tone={choice ? 'clay' : group.unclassified && !label ? 'brand' : 'muted'}
                    >
                      {choice
                        ? EXCLUSION_LABEL[choice]
                        : label || (group.unclassified ? '어디인가요?' : group.category)}{' '}
                      ▾
                    </Txt>
                  </Pressable>
                </View>
              </View>
            );
          })}

          {rest.length && !showAll ? (
            <View style={{ paddingHorizontal: space.base, paddingBottom: space.base, paddingTop: space.sm }}>
              <LinkButton label={'나머지 ' + rest.length + '개도 보기'} onPress={() => setShowAll(true)} />
            </View>
          ) : null}
        </Panel>

        {settledCount > 0 ? (
          <Panel title="정산한 결제에서 남길 내 몫">
            <Field
              hint="몇 명이서 나눴는지는 데이터에 없으니, 한 끼 값만 내 소비로 남깁니다."
              value={share}
              onChangeText={setShare}
              onSubmit={commitShare}
              suffix="원"
              keyboardType="number-pad"
              maxLength={9}
            />
            <View style={{ marginTop: space.md }}>
              <Button label="적용" kind="secondary" onPress={commitShare} />
            </View>
          </Panel>
        ) : null}

        {profile.rules.length ? (
          <Disclosure summary="적용 중인 규칙" count={profile.rules.length}>
            <View style={{ gap: space.md }}>
              {profile.rules.map((rule) => (
                <View key={rule.id} style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Txt variant="body">{rule.text}</Txt>
                    <Num variant="caption" tone="faint">
                      {EXCLUSION_LABEL[rule.action]} · {ruleImpact(rule).count}건
                    </Num>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="이 규칙 삭제"
                    hitSlop={10}
                    onPress={() =>
                      setProfile({ ...profile, rules: profile.rules.filter((item) => item.id !== rule.id) })
                    }
                    style={{ minHeight: TOUCH - 12, justifyContent: 'center' }}
                  >
                    <Txt variant="label" tone="clay">
                      삭제
                    </Txt>
                  </Pressable>
                </View>
              ))}
            </View>
          </Disclosure>
        ) : null}

        <Sheet
          open={editing !== null}
          onClose={() => setEditing(null)}
          title={editing ? editing.label : ''}
          subtitle={
            editing
              ? won(editing.total) +
                ' · ' +
                editing.count +
                '건' +
                (editing.merchants.length > 1 ? ' · ' + editing.merchants.length + '곳을 한 번에' : '')
              : undefined
          }
        >
          {/* What the row currently reads as — the user's own label if they set one, otherwise
              whatever the keyword list worked out. Marking only the manual label would show
              "모르겠어요" as the current answer for a shop the app had already placed. */}
          <SheetOption
            label="모르겠어요 (비워두기)"
            detail="비워두면 미분류로 남습니다"
            selected={editing ? !labelOf(editing) && editing.unclassified : false}
            onPress={() => {
              if (editing) setLabel(editing, '');
              setEditing(null);
            }}
          />
          {CATEGORIES.map((category) => (
            <SheetOption
              key={category}
              label={category}
              detail={
                editing && !labelOf(editing) && editing.category === category ? '지금은 이렇게 보고 있어요' : undefined
              }
              selected={editing ? !choiceOf(editing) && (labelOf(editing) || editing.category) === category : false}
              onPress={() => {
                if (editing) {
                  setChoice(editing, undefined);
                  setLabel(editing, category);
                }
                setEditing(null);
              }}
            />
          ))}

          {/* The money that is not the user's to cut. Same list, because answering "what is
              this" with "not mine" is answering the same question. */}
          {(['business', 'settled'] as const).map((action) => (
            <SheetOption
              key={action}
              label={`내 소비 아님 · ${EXCLUSION_LABEL[action]}`}
              detail={EXCLUSION_HINT[action]}
              selected={editing ? choiceOf(editing) === action : false}
              onPress={() => {
                if (editing) setChoice(editing, action);
                setEditing(null);
              }}
            />
          ))}
        </Sheet>

        {/* The two consents on this screen are different things, and saying so avoids the
            assumption that agreeing to the coaching also agreed to sending shop names. */}
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Tag text="가맹점명은 별도 동의 시에만 전송" tone="neutral" />
          <Tag text="금액·날짜는 전송하지 않음" tone="neutral" />
        </View>
      </Screen>
    </KeyboardScreen>
  );
}
