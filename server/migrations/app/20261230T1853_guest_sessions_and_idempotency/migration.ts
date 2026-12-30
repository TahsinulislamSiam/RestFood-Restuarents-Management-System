#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/3585b5430433a9cdb5a32fc4fd5080ec757ffdc7abc0e9d336fcb8a96f67cf8b/contract';
import startContract from '../../snapshots/3585b5430433a9cdb5a32fc4fd5080ec757ffdc7abc0e9d336fcb8a96f67cf8b/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/4bc4b10a7b1a9a4cbd906cc3339964fcb3b5aef82dd245c5032b8a1e4eb734f9/contract';
import endContract from '../../snapshots/4bc4b10a7b1a9a4cbd906cc3339964fcb3b5aef82dd245c5032b8a1e4eb734f9/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Order',
        column: col('idempotencyKey', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'TableSession',
        column: col('csrfHash', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'TableSession',
        column: col('expiresAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'Order',
        constraint: 'Order_idempotencyKey_key',
        columns: ['idempotencyKey'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
