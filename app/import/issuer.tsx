import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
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
  return (
    <>
      <TopBar title="어느 카드사인가요?" onBack={() => router.back()} />

      <ScrollView
        contentContainerStyle={{ padding: GUTTER, paddingBottom: space.section, gap: space.xl }}
        showsVerticalScrollIndicator={false}
      >
        <Txt variant="read" tone="muted">
          카드사마다 이용내역을 꺼내는 방법이 달라서, 고르시면 그 카드사에 맞는 안내를 보여드려요.
        </Txt>

        <ListGroup>
          {ISSUERS.map((issuer) => (
            <Row
              key={issuer.id}
              title={issuer.name}
              detail={
                issuer.id === 'other'
                  ? '캡처로 가져오기'
                  : issuer.image?.verified
                    ? '이미지·엑셀 모두 가능 (확인됨)'
                    : '캡처로 가져오기 · 엑셀 경로는 미확인'
              }
              trailing={<IssuerChip name={issuer.name} tint={issuer.tint} />}
              onPress={() => router.push({ pathname: '/import/guide', params: { issuer: issuer.id } })}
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
