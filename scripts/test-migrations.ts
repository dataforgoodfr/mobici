/**
 * Runs the migrations on throwaway databases, never the dev or test one.
 *
 * A. Empty database: migrate → seed → migrate:down → migrate. On a fresh
 *    database every migration lands in one batch, so the down undoes them all,
 *    with data in place.
 * B. Seeded like prod: migrate and seed with the base branch's code, then
 *    migrate → migrate:down → migrate with this checkout's. The only run where a
 *    new migration meets existing rows. Skipped when no migration was added.
 *
 * Usage: pnpm test:migrations. BASE_REF (default origin/main) picks the base.
 * Needs `psql` and a role allowed to create databases.
 */
import { execFileSync, execSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

try {
  process.loadEnvFile('.env')
} catch {
  // no .env: the variables come from the environment (CI)
}

const source = process.env.DATABASE_URL_TEST || process.env.DATABASE_URL
if (!source) throw new Error('DATABASE_URL_TEST or DATABASE_URL must be set')

const ROOT = process.cwd()
const BASE_REF = process.env.BASE_REF || 'origin/main'
const GEOJSON = 'data/out/circos.geojson' // the seed's `area` validation reads it

const withDatabase = (name: string) => {
  const url = new URL(source)
  url.pathname = `/${name}`
  return url.toString()
}
const psql = (statement: string) =>
  execFileSync('psql', [withDatabase('postgres'), '-qc', statement], { stdio: 'inherit' })

/** Runs Payload from `cwd` against `database`. */
const payload = (cwd: string, database: string, ...args: string[]) => {
  console.log(`\n▶ ${cwd === ROOT ? 'branch' : 'base'}: payload ${args.join(' ')}`)
  execFileSync(path.join(cwd, 'node_modules/.bin/payload'), args, {
    cwd,
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: withDatabase(database),
      NODE_OPTIONS: '--no-deprecation',
      // Otherwise the seed's dev-mode init pushes the schema and hides the migrations.
      PAYLOAD_MIGRATING: 'true',
    },
  })
}

const cycle = (name: string, run: (database: string) => void) => {
  const database = `mobici_migrations_${Date.now()}`
  console.log(`\n=== ${name} (${database})`)
  psql(`CREATE DATABASE "${database}"`)
  try {
    run(database)
  } finally {
    psql(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`)
  }
}

const migrations = (ref?: string) =>
  ref
    ? execFileSync('git', ['ls-tree', '--name-only', ref, 'src/migrations/'], { encoding: 'utf8' })
        .split('\n')
        .map((file) => path.basename(file))
        .filter(Boolean)
    : readdirSync('src/migrations')

cycle('A. empty database', (database) => {
  payload(ROOT, database, 'migrate')
  payload(ROOT, database, 'run', 'src/seed.ts')
  payload(ROOT, database, 'migrate:down')
  payload(ROOT, database, 'migrate')
})

const base = execFileSync('git', ['merge-base', 'HEAD', BASE_REF], { encoding: 'utf8' }).trim()
const known = new Set(migrations(base))
if (migrations().every((file) => known.has(file))) {
  console.log(`\n=== B. seeded database: skipped, no migration added since ${BASE_REF}`)
} else {
  const worktree = mkdtempSync(path.join(tmpdir(), 'mobici-base-'))
  execFileSync('git', ['worktree', 'add', '--detach', worktree, base], { stdio: 'inherit' })
  try {
    execSync('pnpm install --frozen-lockfile --prefer-offline', { cwd: worktree, stdio: 'inherit' })
    if (existsSync(GEOJSON)) cpSync(GEOJSON, path.join(worktree, GEOJSON))

    cycle(`B. seeded with ${BASE_REF}`, (database) => {
      payload(worktree, database, 'migrate')
      payload(worktree, database, 'run', 'src/seed.ts')
      payload(ROOT, database, 'migrate')
      payload(ROOT, database, 'migrate:down')
      payload(ROOT, database, 'migrate')
    })
  } finally {
    execFileSync('git', ['worktree', 'remove', '--force', worktree])
    rmSync(worktree, { recursive: true, force: true })
  }
}

console.log('\n✓ Migrations OK')
