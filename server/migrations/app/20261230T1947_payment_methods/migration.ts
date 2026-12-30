#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/4bc4b10a7b1a9a4cbd906cc3339964fcb3b5aef82dd245c5032b8a1e4eb734f9/contract';
import startContract from '../../snapshots/4bc4b10a7b1a9a4cbd906cc3339964fcb3b5aef82dd245c5032b8a1e4eb734f9/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/860cbc9890e752f0b99ed96d7e038fa7ea5d21bb73752879a35b45af544815a6/contract';
import endContract from '../../snapshots/860cbc9890e752f0b99ed96d7e038fa7ea5d21bb73752879a35b45af544815a6/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Payment',
        constraint: 'Payment_method_check_f4c664ff',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Payment',
        constraint: 'Payment_method_check_50063f12',
        expression: sql`"method" IN ('ONLINE', 'CASH', 'BKASH', 'NAGAD', 'DBBL_CARD')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
