import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type OdooApiMode = 'auto' | 'json2' | 'legacy-jsonrpc';

interface OdooVersionResponse {
  version?: string;
  server_version?: string;
  version_info?: Array<string | number>;
}

interface OdooJsonRpcResponse {
  result?: unknown;
  error?: unknown;
}

@Injectable()
export class OdooService {
  constructor(private readonly config: ConfigService) {}

  getStatus() {
    const baseUrl = this.getBaseUrl();
    const mode = this.config.get<OdooApiMode>('ODOO_API_MODE') ?? 'auto';
    const database = this.config.get<string>('ODOO_DATABASE')?.trim();
    const username = this.config.get<string>('ODOO_USERNAME')?.trim();
    const apiKey = this.config.get<string>('ODOO_API_KEY')?.trim();

    return {
      configured: Boolean(baseUrl),
      baseUrl,
      databaseConfigured: Boolean(database),
      usernameConfigured: Boolean(username),
      apiKeyConfigured: Boolean(apiKey),
      companyId: this.config.get<number>('ODOO_COMPANY_ID') ?? null,
      apiMode: mode,
    };
  }

  async testConnection() {
    const status = this.getStatus();
    if (!status.baseUrl) {
      return {
        ...status,
        reachable: false,
        authenticated: false,
        message: 'Set ODOO_BASE_URL in apps/api/.env to your Odoo web address.',
      };
    }

    try {
      const versionResponse = await this.fetchWithTimeout(
        `${status.baseUrl}/web/version`,
        { method: 'GET' },
      );
      if (!versionResponse.ok) {
        return {
          ...status,
          reachable: false,
          authenticated: false,
          message: `Odoo returned HTTP ${versionResponse.status} from /web/version.`,
        };
      }

      const versionData = (await versionResponse.json()) as OdooVersionResponse;
      const version = this.getVersion(versionData);
      const mode = this.resolveApiMode(status.apiMode, version);
      const apiKey = this.config.get<string>('ODOO_API_KEY')?.trim();
      const username = this.config.get<string>('ODOO_USERNAME')?.trim();
      const database = this.config.get<string>('ODOO_DATABASE')?.trim();

      if (!apiKey) {
        return {
          ...status,
          reachable: true,
          authenticated: false,
          version,
          resolvedApiMode: mode,
          message: 'Odoo is reachable. Add a dedicated Odoo API key to verify authentication.',
        };
      }

      if (mode === 'legacy-jsonrpc' && (!username || !database)) {
        return {
          ...status,
          reachable: true,
          authenticated: false,
          version,
          resolvedApiMode: mode,
          message: 'Legacy JSON-RPC requires ODOO_USERNAME and ODOO_DATABASE.',
        };
      }

      const authenticated =
        mode === 'json2'
          ? await this.authenticateJson2(status.baseUrl, apiKey, database)
          : await this.authenticateLegacyJsonRpc(status.baseUrl, apiKey, username!, database!);

      return {
        ...status,
        reachable: true,
        authenticated,
        version,
        resolvedApiMode: mode,
        message: authenticated
          ? 'Odoo connection and API authentication are working.'
          : 'Odoo is reachable, but the API key or account permissions were rejected.',
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown connection error';
      return {
        ...status,
        reachable: false,
        authenticated: false,
        message: `Could not connect to Odoo: ${reason}`,
      };
    }
  }

  private getBaseUrl(): string | null {
    const configured = this.config.get<string>('ODOO_BASE_URL')?.trim();
    if (!configured) return null;

    const url = new URL(configured);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString().replace(/\/$/, '');
  }

  private getVersion(data: OdooVersionResponse): string {
    if (data.version) return data.version;
    if (data.server_version) return data.server_version;
    if (data.version_info?.length) return data.version_info.slice(0, 2).join('.');
    return 'unknown';
  }

  private resolveApiMode(mode: OdooApiMode, version: string): Exclude<OdooApiMode, 'auto'> {
    if (mode !== 'auto') return mode;
    const major = Number.parseInt(version.split('.')[0] ?? '', 10);
    return Number.isFinite(major) && major >= 19 ? 'json2' : 'legacy-jsonrpc';
  }

  private async authenticateJson2(baseUrl: string, apiKey: string, database?: string) {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    };
    if (database) headers['X-Odoo-Database'] = database;

    const response = await this.fetchWithTimeout(`${baseUrl}/json/2/res.users/context_get`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
    return response.ok;
  }

  private async authenticateLegacyJsonRpc(
    baseUrl: string,
    apiKey: string,
    username: string,
    database: string,
  ) {
    const response = await this.fetchWithTimeout(`${baseUrl}/jsonrpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'call',
        params: {
          service: 'common',
          method: 'authenticate',
          args: [database, username, apiKey, {}],
        },
        id: Date.now(),
      }),
    });
    if (!response.ok) return false;

    const result = (await response.json()) as OdooJsonRpcResponse;
    return typeof result.result === 'number' && result.result > 0;
  }

  private async fetchWithTimeout(url: string, init: RequestInit) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
  }
}
