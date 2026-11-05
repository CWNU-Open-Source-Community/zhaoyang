import { useSyncExternalStore } from 'react';
import { getNativeState, subscribeNativeState } from './nativeBridge.js';

export default function useNativeState() {
  return useSyncExternalStore(subscribeNativeState, getNativeState);
}
