/**
 * MAAYA Security & Permission Engine (Phase 7)
 */
export type PermissionClass = 'AUTO' | 'ASK' | 'ALWAYS_ASK';

export interface SecurityPolicy {
  defaultClass: PermissionClass;
  allowedPaths: string[];
}
