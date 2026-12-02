import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Card, Divider, EmptyState, Row, Screen, T } from '@/components/ui';
import { multiply } from '@/domain/finance';
import { useAppStore } from '@/store/useAppStore';
import { useFinanceState, useMoney } from '@/store/useFinance';

export default function Saved() {
  const f = useFinanceState();
  const { fmt } = useMoney();
  const setOutcome = useAppStore((s) => s.setAssessmentOutcome);
  const saved = f.assessments.filter((a) => a.outcome === 'saved_for_later');
  return (
    <Screen title="Saved for later" back>
      {saved.length === 0 ? (
        <EmptyState icon="bookmark-outline" title="Nothing saved" body="Items you save from “Can I afford this?” show up here." />
      ) : (
        <Card className="py-1">
          {saved.map((a, i) => (
            <View key={a.id}>
              {i > 0 ? <Divider /> : null}
              <Row
                icon="bookmark"
                title={a.productName}
                subtitle={a.priceSource === 'ai_estimate' ? 'Estimated price' : undefined}
                right={
                  <View className="items-end gap-1">
                    <T variant="body" className="font-semibold">
                      {fmt(multiply(a.unitPrice, a.quantity), { compact: true })}
                    </T>
                    <Button label="Remove" size="md" variant="ghost" onPress={() => setOutcome(a.id, 'skipped')} />
                  </View>
                }
              />
            </View>
          ))}
        </Card>
      )}
      <Button label="Check something new" variant="secondary" onPress={() => router.replace('/scan/afford')} />
    </Screen>
  );
}
