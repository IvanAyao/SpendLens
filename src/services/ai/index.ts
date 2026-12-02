import { MockRecognitionProvider } from './mockProvider';
import { RemoteRecognitionProvider } from './remoteProvider';
import type { RecognitionProvider } from './types';

export * from './schemas';
export * from './types';

let instance: RecognitionProvider | null = null;

/** Mock unless EXPO_PUBLIC_AI_PROVIDER=remote. Only public config is read here; no secrets. */
export function getRecognitionProvider(): RecognitionProvider {
  if (!instance) {
    instance =
      process.env.EXPO_PUBLIC_AI_PROVIDER === 'remote' ? new RemoteRecognitionProvider() : new MockRecognitionProvider();
  }
  return instance;
}
