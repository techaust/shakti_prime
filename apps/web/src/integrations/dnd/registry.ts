import { fixtureDndRegistry, unavailableDndRegistry, type DndRegistry } from '@shakti/domain';
import { hostedRuntime } from '../../auth/deps';

/**
 * The DND register this runtime asks before a promotional dial (docs/03-roadmap-appendix/phase2.md
 * §5.2). The scrub source is chosen with the DLT registration in the final phase; until then a
 * developer's machine and CI ask the fixture register, and a hosted runtime has none (question
 * 13), so a promotional dial whose check has gone stale is refused there and a consented service
 * call is not.
 */
export function dndRegistry(env: NodeJS.ProcessEnv = process.env): DndRegistry {
  return hostedRuntime(env) ? unavailableDndRegistry() : fixtureDndRegistry();
}
