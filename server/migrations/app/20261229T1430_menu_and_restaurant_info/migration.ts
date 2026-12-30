#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/3585b5430433a9cdb5a32fc4fd5080ec757ffdc7abc0e9d336fcb8a96f67cf8b/contract';
import endContract from '../../snapshots/3585b5430433a9cdb5a32fc4fd5080ec757ffdc7abc0e9d336fcb8a96f67cf8b/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/749459d32ca4d2d9f6868200cdc81896e7eb4d91096ac3e3c072977af586a995/contract';
import startContract from '../../snapshots/749459d32ca4d2d9f6868200cdc81896e7eb4d91096ac3e3c072977af586a995/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'RestaurantInfo',
        columns: [
          col('about', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('logoUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', {
            notNull: true,
            default: lit('RestFood'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('openingHours', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('socialLinks', 'json', { codecRef: { codecId: 'pg/json@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'MenuItem',
        column: col('archivedAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'MenuItem',
        index: 'MenuItem_archivedAt_idx_5fc66e5b',
        columns: ['archivedAt'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
