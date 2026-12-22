import { methodSupport, type MethodSupport } from '../shared/capabilities';
import { useStore } from './store';

/**
 * Whether the connected Muse CLI serves `method`, with the reason when it
 * does not. Controls that call the method render disabled and show
 * `reason` (tooltip plus visible hint).
 */
export function useCapability(method: string): MethodSupport {
  return useStore((s) => methodSupport(s.caps, method));
}
