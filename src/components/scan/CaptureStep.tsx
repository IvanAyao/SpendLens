import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { Image, Pressable, View } from 'react-native';

import { Button, Card, MockBadge, Notice, T } from '@/components/ui';
import { useThemeColors } from '@/theme/useTheme';

export interface Sample {
  id: string;
  label: string;
  emoji: string;
}

/**
 * Phase 1 simulated camera. Real capture arrives in Phase 3; for now the user
 * may attach a gallery photo for reference and picks which demo result the
 * mock AI returns. Nothing is uploaded anywhere.
 */
export function CaptureStep({
  title,
  samples,
  imageUri,
  onImage,
  onPick,
  onManual,
}: {
  title: string;
  samples: Sample[];
  imageUri?: string;
  onImage: (uri: string | undefined) => void;
  onPick: (sampleId: string) => void;
  onManual: () => void;
}) {
  const c = useThemeColors();
  const pickFromGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (!res.canceled) onImage(res.assets[0]?.uri);
  };
  return (
    <View className="gap-4">
      <View className="aspect-[4/3] items-center justify-center overflow-hidden rounded-card bg-ink">
        {imageUri ? (
          <Image source={{ uri: imageUri }} className="h-full w-full" resizeMode="cover" accessibilityLabel="Selected photo" />
        ) : (
          <View className="items-center gap-2">
            <View className="h-40 w-56 items-center justify-center rounded-3xl border-2 border-dashed border-white/40">
              <Ionicons name="camera-outline" size={40} color="#FFFFFF99" />
            </View>
            <T variant="caption" className="text-white/70">
              {title}
            </T>
          </View>
        )}
      </View>
      <View className="flex-row gap-3">
        <Button label="Gallery" icon="images-outline" variant="secondary" className="flex-1" onPress={pickFromGallery} size="md" />
        <Button label="Enter manually" icon="create-outline" variant="secondary" className="flex-1" onPress={onManual} size="md" />
      </View>
      <MockBadge />
      <Notice>The camera and real AI recognition arrive in a later phase. Pick a sample below to try the full flow.</Notice>
      <Card className="gap-1 py-2">
        {samples.map((s) => (
          <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`Simulate scan: ${s.label}`} onPress={() => onPick(s.id)} className="flex-row items-center gap-3 py-3 active:opacity-60">
            <T variant="title">{s.emoji}</T>
            <T variant="body" className="flex-1">
              {s.label}
            </T>
            <Ionicons name="scan" size={18} color={c.primary} />
          </Pressable>
        ))}
      </Card>
    </View>
  );
}

export function Analyzing({ label }: { label: string }) {
  return (
    <View className="items-center gap-3 py-24">
      <Ionicons name="sparkles" size={36} color="#16A34A" />
      <T variant="heading">{label}</T>
      <T variant="caption" tone="secondary">
        Demo AI · no data leaves your phone
      </T>
    </View>
  );
}
