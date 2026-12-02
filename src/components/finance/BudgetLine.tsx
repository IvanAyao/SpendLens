import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { percentLabel, type CategoryBudgetLine } from '@/domain/finance';
import { useMoney } from '@/store/useFinance';

import { IconCircle, ProgressBar, T } from '../ui';

export function BudgetLine({ line, compact }: { line: CategoryBudgetLine; compact?: boolean }) {
  const { fmt } = useMoney();
  const over = line.remaining !== null && line.remaining < 0;
  return (
    <View className={`gap-2 ${compact ? 'py-2' : 'py-3'}`}>
      <View className="flex-row items-center gap-3">
        <IconCircle name={line.icon as keyof typeof Ionicons.glyphMap} size={compact ? 32 : 38} />
        <View className="flex-1">
          <T variant="body" className="font-medium">
            {line.parentId ? '↳ ' : ''}
            {line.name}
          </T>
          <T variant="caption" tone="secondary">
            {fmt(line.spent, { compact: true })} of {line.limit !== null ? fmt(line.limit, { compact: true }) : 'no limit'}
            {line.usage !== null ? ` · ${percentLabel(line.usage)}` : ''}
          </T>
        </View>
        {line.remaining !== null ? (
          <View className="items-end">
            <T variant="body" className="font-semibold" tone={over ? 'danger' : 'default'}>
              {fmt(Math.abs(line.remaining), { compact: true })}
            </T>
            <T variant="caption" tone={over ? 'danger' : 'secondary'}>
              {over ? 'over' : 'left'}
            </T>
          </View>
        ) : null}
      </View>
      {line.limit !== null ? <ProgressBar value={line.usage} label={`${line.name} ${percentLabel(line.usage)} used`} /> : null}
    </View>
  );
}
