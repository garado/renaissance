import { transaction } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { iso, isValidTimeZone, localDate, localTime } from '../time.ts';
import { backupDirProblem, backupTo, newBackupKey, recipientProblem } from '../backup.ts';
import { createClient, rotateClientToken, type Scope } from '../auth.ts';
import type { CalDavConfig } from '../caldav.ts';
import { type S, type Settings, type Client, stamp } from './shared.ts';
import { Views } from './views.ts';

export class Service extends Views {
  getSettings(): Settings {
    return {
      timezone: this.timezone,
      backup_dir: this.setting<string | null>('backup_dir', null),
      backup_keep: this.setting('backup_keep', 14),
      backup_time: this.setting('backup_time', '03:00'),
      backup_last_at: this.setting<string | null>('backup_last_at', null),
      backup_last_file: this.setting<string | null>('backup_last_file', null),
      backup_last_error: this.setting<string | null>('backup_last_error', null),
      backup_recipient: this.setting<string | null>('backup_recipient', null),
      caldav_url: this.setting<string | null>('caldav_url', this.caldavDefault?.url ?? null),
      caldav_user: this.setting<string | null>('caldav_user', this.caldavDefault?.user ?? null),
      caldav_password_set: Boolean(this.setting<string | null>('caldav_password', this.caldavDefault?.password ?? null)),
    };
  }

  // settings win over the env
  caldavConfig(): CalDavConfig | null {
    const url = this.setting<string | null>('caldav_url', this.caldavDefault?.url ?? null);
    if (!url) return null;
    return {
      url,
      user: this.setting<string | null>('caldav_user', this.caldavDefault?.user ?? null) ?? undefined,
      password: this.setting<string | null>('caldav_password', this.caldavDefault?.password ?? null) ?? undefined,
    };
  }

  async updateSettings(patch: S['SettingsPatch']): Promise<Settings> {
    if (patch.backup_recipient !== undefined) patch = { ...patch, backup_recipient: patch.backup_recipient?.trim() || null };
    if (patch.timezone !== undefined && !isValidTimeZone(patch.timezone)) throw badRequest(`timezone: ${patch.timezone} is not a time zone`);
    if (patch.caldav_url && !/^https?:\/\/[^/\s]+/.test(patch.caldav_url)) throw badRequest('caldav_url: must start with http:// or https://');
    if (patch.backup_dir) {
      const problem = await backupDirProblem(patch.backup_dir);
      if (problem) throw badRequest(`backup_dir: ${patch.backup_dir} ${problem}`);
    }
    if (patch.backup_recipient) {
      const problem = recipientProblem(patch.backup_recipient);
      if (problem) throw badRequest(`backup_recipient: ${problem}`);
    }
    transaction(this.db, () => {
      for (const key of ['timezone', 'backup_dir', 'backup_keep', 'backup_time', 'backup_recipient', 'caldav_url', 'caldav_user', 'caldav_password'] as const) {
        if (patch[key] !== undefined) this.putSetting(key, patch[key]);
      }
    });
    if (patch.timezone !== undefined) this.timezone = patch.timezone;
    return this.getSettings();
  }

  #backingUp = false;

  async runBackup(): Promise<Settings> {
    const { backup_dir: dir, backup_keep: keep, backup_recipient: recipient } = this.getSettings();
    if (!dir) throw badRequest('Set a backup folder first');
    if (this.#backingUp) throw badRequest('A backup is already running');
    this.#backingUp = true;
    const now = this.clock.now();
    const stamp = `${localDate(now, this.timezone)}-${localTime(now, this.timezone).replaceAll(':', '')}`;
    let file: string | null = null;
    let error: string | null = null;
    try {
      file = await backupTo(this.db, dir, keep, stamp, recipient);
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      this.#backingUp = false;
    }
    transaction(this.db, () => {
      this.putSetting('backup_last_at', iso(now));
      this.putSetting('backup_last_error', error);
      if (file) this.putSetting('backup_last_file', file);
    });
    return this.getSettings();
  }

  async createBackupKey(): Promise<{ identity: string; settings: Settings }> {
    const { identity, recipient } = await newBackupKey();
    this.putSetting('backup_recipient', recipient);
    return { identity, settings: this.getSettings() };
  }

  /** a backup folder is set, it's past backup_time, and nothing ran yet today */
  backupDue(): boolean {
    if (this.#backingUp) return false;
    const s = this.getSettings();
    if (!s.backup_dir) return false;
    const now = this.clock.now();
    if (localTime(now, this.timezone).slice(0, 5) < s.backup_time) return false;
    return !s.backup_last_at || localDate(new Date(s.backup_last_at), this.timezone) < localDate(now, this.timezone);
  }

  listClients(currentId: string): Client[] {
    return this.all('SELECT id, name, scope, created_at, revoked_at FROM clients ORDER BY created_at')
      .map((r) => ({ ...(r as Omit<Client, 'current'>), current: r.id === currentId }));
  }

  createClient(name: string, scope: Scope, currentId: string): { client: Client; token: string } {
    if (this.get('SELECT 1 FROM clients WHERE name = ?', name)) throw badRequest(`name: a client named ${name} already exists`);
    const { client, token } = createClient(this.db, name, scope);
    return { client: this.clientById(client.id, currentId), token };
  }

  updateClient(id: string, patch: { revoked?: boolean; scope?: Scope }, currentId: string): Client {
    this.clientById(id, currentId);
    const { revoked, scope } = patch;
    if (revoked && id === currentId) throw badRequest("You can't revoke the client you're using. Sign out instead.");
    if (scope === 'data' && id === currentId) throw badRequest("You can't take full access away from the client you're using.");
    transaction(this.db, () => {
      if (revoked !== undefined) {
        this.run(`UPDATE clients SET revoked_at = ${revoked ? 'COALESCE(revoked_at, ?)' : 'NULL'} WHERE id = ?`, ...(revoked ? [this.now(), id] : [id]));
      }
      if (scope !== undefined) this.run('UPDATE clients SET scope = ? WHERE id = ?', scope, id);
    });
    return this.clientById(id, currentId);
  }

  rotateClientToken(id: string, currentId: string): { client: Client; token: string } {
    const token = rotateClientToken(this.db, this.clientById(id, currentId).name);
    return { client: this.clientById(id, currentId), token };
  }

  protected clientById(id: string, currentId: string): Client {
    const client = this.listClients(currentId).find((c) => c.id === id);
    if (!client) throw notFound('Client', id);
    return client;
  }
}
