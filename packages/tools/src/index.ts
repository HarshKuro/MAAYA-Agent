/**
 * MAAYA Host Tools (Phase 7)
 */
export interface MaayaTool<TParams = unknown, TResult = unknown> {
  name: string;
  description: string;
  execute(params: TParams): Promise<TResult>;
}
