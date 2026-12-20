import * as migration_20260911_125424 from './20260911_125424';
import * as migration_20261206_121545_add_target_area from './20261206_121545_add_target_area';
import * as migration_20261212_212137_unique_petition_signature from './20261212_212137_unique_petition_signature';
import * as migration_20261222_151611_accounts from './20261222_151611_accounts';
import * as migration_20261222_164716_account_oidc from './20261222_164716_account_oidc';
import * as migration_20261222_170412_memberships from './20261222_170412_memberships';
import * as migration_20261230_132905_add_jobs_queue from './20261230_132905_add_jobs_queue';

export const migrations = [
  {
    up: migration_20260911_125424.up,
    down: migration_20260911_125424.down,
    name: '20260911_125424',
  },
  {
    up: migration_20261206_121545_add_target_area.up,
    down: migration_20261206_121545_add_target_area.down,
    name: '20261206_121545_add_target_area',
  },
  {
    up: migration_20261212_212137_unique_petition_signature.up,
    down: migration_20261212_212137_unique_petition_signature.down,
    name: '20261212_212137_unique_petition_signature',
  },
  {
    up: migration_20261222_151611_accounts.up,
    down: migration_20261222_151611_accounts.down,
    name: '20261222_151611_accounts',
  },
  {
    up: migration_20261222_164716_account_oidc.up,
    down: migration_20261222_164716_account_oidc.down,
    name: '20261222_164716_account_oidc',
  },
  {
    up: migration_20261222_170412_memberships.up,
    down: migration_20261222_170412_memberships.down,
    name: '20261222_170412_memberships',
  },
  {
    up: migration_20261230_132905_add_jobs_queue.up,
    down: migration_20261230_132905_add_jobs_queue.down,
    name: '20261230_132905_add_jobs_queue'
  },
];
