import { Pool, type PoolConfig } from 'pg';

export function createPool(config: PoolConfig): Pool {
  return new Pool(config);
}
