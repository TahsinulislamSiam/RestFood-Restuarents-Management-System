#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0f880978048a67dd51d4cbb49598b07646d936aa722cb5675a39ae15a27831a2/contract';
import startContract from '../../snapshots/0f880978048a67dd51d4cbb49598b07646d936aa722cb5675a39ae15a27831a2/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/749459d32ca4d2d9f6868200cdc81896e7eb4d91096ac3e3c072977af586a995/contract';
import endContract from '../../snapshots/749459d32ca4d2d9f6868200cdc81896e7eb4d91096ac3e3c072977af586a995/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'StaffSession',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('csrfHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('expiresAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('ipAddress', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('lastUsedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('revokedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('staffId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('tokenHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('userAgent', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'StaffSession',
        constraint: 'StaffSession_tokenHash_key',
        columns: ['tokenHash'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'StaffSession',
        index: 'StaffSession_expiresAt_idx_6b6b8c10',
        columns: ['expiresAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'StaffSession',
        index: 'StaffSession_staffId_idx_ce92c64e',
        columns: ['staffId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StaffSession',
        foreignKey: {
          name: 'StaffSession_staffId_fkey',
          columns: ['staffId'],
          references: { schema: 'public', table: 'Staff', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
