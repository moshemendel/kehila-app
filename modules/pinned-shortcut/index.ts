import { requireOptionalNativeModule } from 'expo';

// Android only; absent on iOS and in a build made before it was added.
export default requireOptionalNativeModule<{
  isSupported(): boolean;
  pin(section: string, title: string, icon: string): Promise<boolean>;
}>('PinnedShortcut');
