import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Icon } from '@/ui/Icon';
import { ListGroup, Row } from '@/ui/List';
import { Notice } from '@/ui/Notice';
import { Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { ISSUERS } from '@/domain/issuers';
import { color, GUTTER, radius, space } from '@/theme/tokens';

/**
 * Step 1 — which card company.
 *
 * The question is not bureaucratic: the answer decides which instructions to show next and, for
 * 현대카드, whether there is a confirmed menu path at all. "다른 카드사" is a real option rather
 * than a dead end — the screenshot route works the same everywhere, which is most of the point
 * of moving away from spreadsheet downloads.
 */
export default function IssuerRoute() {
  /* `compare` means the rows will be measured against this month rather than replacing it.
     It only has to survive the trip to `review`, so it rides the route params. */
  const { mode } = useLocalSearchParams<{ mode?: string }>();

  return (
    <>
      <TopBar
        title="어느 카드사인가요?"
        meta={mode === 'compare' ? '다음 달 내역과 비교합니다' : undefined}
        onBack={() => router.back()}
      />

      <ScrollView
        contentContainerStyle={{ padding: GUTTER, paddingBottom: space.section, gap: space.xl }}
        showsVerticalScrollIndicator={false}
      >
        <Txt variant="read" tone="muted">
          고르시면 그 카드사에 맞는 캡처 방법을 알려드려요.
        </Txt>

        <ListGroup>
          {/* The second line is the menu path inside that company's own app, which is the thing
              the user is about to go looking for. It used to read 사진으로 가져오기 on all nine
              rows — nine identical subtitles under nine different names, which tells the reader
              nothing and makes the list look auto-generated. */}
          {ISSUERS.map((issuer) => (
            <Row
              key={issuer.id}
              title={issuer.name}
              detail={issuer.image?.path ?? issuer.file?.path ?? '화면을 캡처해서 가져와요'}
              trailing={<IssuerChip name={issuer.name} tint={issuer.tint} />}
              onPress={() =>
                router.push({ pathname: '/import/guide', params: { issuer: issuer.id, ...(mode ? { mode } : {}) } })
              }
            />
          ))}
        </ListGroup>

        <Notice
          tone="quiet"
          glyph="🔒"
          title="고른 카드사 이름은 어디에도 보내지 않아요"
          detail="어떤 안내를 보여줄지 정하는 데만 씁니다."
        />
      </ScrollView>
    </>
  );
}

/** The company's initial in its own tint — enough to find a row at a glance, no logo assets. */
function IssuerChip({ name, tint }: { name: string; tint: string }) {
  return (
    <View
      style={{
        width: 30,
        height: 30,
        borderRadius: radius.sm,
        backgroundColor: tint,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {name === '다른 카드사' ? (
        <Icon name="card" size={16} tint={color.onDark} strokeWidth={2} />
      ) : (
        <Txt variant="label" tone="onDark">
          {name.slice(0, 1)}
        </Txt>
      )}
    </View>
  );
}
