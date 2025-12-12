import { Client } from "@modelcontextprotocol/sdk/client";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import {
  NostrClientTransport,
  type NostrTransportOptions,
  PrivateKeySigner,
  ApplesauceRelayPool,
} from "@contextvm/sdk";

const configuredServerPubkey =
  process.env.CVM_PUBKEY ||
  process.env.CVM_SERVER_PUBKEY;

if (!configuredServerPubkey) {
  throw new Error("CVM_PUBKEY environment variable is required to connect to the CVM server");
}

export interface RegisterSiteInput {
  /**
   * Unique site UUID (provided by the website)
   */
  siteUuid: string;
  /**
   * Human friendly name
   */
  name?: string;
  /**
   * Owner npub
   */
  ownerNpub: string;
}

export interface RegisterSiteOutput {
  [k: string]: unknown;
}

export interface RecordVisitInput {
  /**
   * Site UUID
   */
  siteUuid: string;
  /**
   * Page path or URL
   */
  pagePath?: string;
  /**
   * desktop|mobile|tablet|other
   */
  deviceType?: string;
  /**
   * Optional UA for device detection
   */
  userAgent?: string;
}

export interface RecordVisitOutput {
  [k: string]: unknown;
}

export interface ListSitesForNpubInput {
  /**
   * Owner npub
   */
  npub: string;
}

export interface ListSitesForNpubOutput {
  [k: string]: unknown;
}

export interface GetSiteStatsInput {
  /**
   * Site UUID
   */
  siteUuid: string;
  /**
   * Owner npub
   */
  npub: string;
}

export interface GetSiteStatsOutput {
  [k: string]: unknown;
}

export interface DeleteSiteInput {
  /**
   * Site UUID
   */
  siteUuid: string;
}

export interface DeleteSiteOutput {
  [k: string]: unknown;
}

export interface UpdateSiteInput {
  /**
   * Site UUID (min 8 chars)
   */
  siteUuid: string;
  /**
   * New site name. Pass null to clear. Omit to leave unchanged.
   */
  name?: string | null;
}

export interface UpdateSiteOutput {
  id: number;
  site_uuid: string;
  name: string;
  owner_npub: string;
  owner_signature: string | null;
  secret_token: string;
  created_at: string;
  updated_at: string;
  [k: string]: unknown;
}

export type HealthInput = Record<string, unknown>;

export interface HealthOutput {
  [k: string]: unknown;
}

export type AnalyticsCvmServer = {
  RegisterSite: (siteUuid: string, name?: string, ownerNpub: string) => Promise<RegisterSiteOutput>;
  RecordVisit: (siteUuid: string, pagePath?: string, deviceType?: string, userAgent?: string) => Promise<RecordVisitOutput>;
  ListSitesForNpub: (npub: string) => Promise<ListSitesForNpubOutput>;
  GetSiteStats: (siteUuid: string, npub: string) => Promise<GetSiteStatsOutput>;
  DeleteSite: (siteUuid: string) => Promise<DeleteSiteOutput>;
  UpdateSite: (siteUuid: string, name?: string | null) => Promise<UpdateSiteOutput>;
  Health: (args: HealthInput) => Promise<HealthOutput>;
};

export class AnalyticsCvmServerClient implements AnalyticsCvmServer {
  static readonly SERVER_PUBKEY = configuredServerPubkey;
  static readonly DEFAULT_RELAYS = ["wss://relay.contextvm.org"];
  private client: Client;
  private transport: Transport;
  private connectionPromise: Promise<void>;
  private isReady: boolean = false;

  constructor(
    options: Partial<NostrTransportOptions> & { privateKey?: string; relays?: string[]; isStateless?: boolean } = {}
  ) {
    this.client = new Client({
      name: "AnalyticsCvmServerClient",
      version: "1.0.0",
    });

    // Private key precedence: constructor options > config file
    const resolvedPrivateKey = options.privateKey ||
      "";

    const {
      privateKey: _,
      relays = AnalyticsCvmServerClient.DEFAULT_RELAYS,
      signer = new PrivateKeySigner(resolvedPrivateKey),
      relayHandler = new ApplesauceRelayPool(relays),
      serverPubkey,
      isStateless = true,
      ...rest
    } = options;

    this.transport = new NostrClientTransport({
      serverPubkey: serverPubkey || AnalyticsCvmServerClient.SERVER_PUBKEY,
      signer,
      relayHandler,
      isStateless,
      ...rest,
    });

    // Connect and track readiness
    this.connectionPromise = this.client.connect(this.transport).then(() => {
      console.log("AnalyticsCvmServerClient connected successfully");
      this.isReady = true;
    }).catch((error) => {
      console.error(`Failed to connect to server: ${error}`);
      throw error;
    });
  }

  async waitForReady(): Promise<void> {
    await this.connectionPromise;
  }

  async disconnect(): Promise<void> {
    await this.transport.close();
  }

  private async call<T = unknown>(
    name: string,
    args: Record<string, unknown>
  ): Promise<T> {
    // Ensure client is ready before making calls
    if (!this.isReady) {
      console.log("Client not ready, waiting for connection...");
      await this.waitForReady();
    }

    const result = await this.client.callTool({
      name,
      arguments: { ...args },
    });

    // Handle different MCP response formats
    // Some tools return structuredContent, others return content array with text
    if (result.structuredContent) {
      return result.structuredContent as T;
    } else if (result.content && Array.isArray(result.content) && result.content.length > 0) {
      const firstContent = result.content[0];
      if (firstContent.type === 'text' && firstContent.text) {
        // Parse JSON string from text content
        try {
          return JSON.parse(firstContent.text) as T;
        } catch (e) {
          console.error('Failed to parse MCP text content:', e);
          throw new Error('Invalid JSON in MCP text response');
        }
      }
    }

    // Return undefined if neither format is found (maintain current behavior)
    return result.structuredContent as T;
  }

    /**
   * Create or update a site record with owner npub
   * @param {string} siteUuid Unique site UUID (provided by the website)
   * @param {string} name [optional] Human friendly name
   * @param {string} ownerNpub Owner npub
   * @returns {Promise<RegisterSiteOutput>} The result of the register_site operation
   */
  async RegisterSite(
    siteUuid: string, name?: string, ownerNpub: string
  ): Promise<RegisterSiteOutput> {
    return this.call("register_site", { siteUuid, name, ownerNpub });
  }

    /**
   * Increment visit/device counters for a site page
   * @param {string} siteUuid Site UUID
   * @param {string} pagePath [optional] Page path or URL
   * @param {string} deviceType [optional] desktop|mobile|tablet|other
   * @param {string} userAgent [optional] Optional UA for device detection
   * @returns {Promise<RecordVisitOutput>} The result of the record_visit operation
   */
  async RecordVisit(
    siteUuid: string, pagePath?: string, deviceType?: string, userAgent?: string
  ): Promise<RecordVisitOutput> {
    return this.call("record_visit", { siteUuid, pagePath, deviceType, userAgent });
  }

    /**
   * List sites where owner npub matches
   * @param {string} npub Owner npub
   * @returns {Promise<ListSitesForNpubOutput>} The result of the list_sites_for_npub operation
   */
  async ListSitesForNpub(
    npub: string
  ): Promise<ListSitesForNpubOutput> {
    return this.call("list_sites_for_npub", { npub });
  }

    /**
   * Aggregate page/device counts for a site UUID
   * @param {string} siteUuid Site UUID
   * @param {string} npub Owner npub
   * @returns {Promise<GetSiteStatsOutput>} The result of the get_site_stats operation
   */
  async GetSiteStats(
    siteUuid: string, npub: string
  ): Promise<GetSiteStatsOutput> {
    return this.call("get_site_stats", { siteUuid, npub });
  }

    /**
   * Remove a site and all visit data (must be called by the owning npub)
   * @param {string} siteUuid Site UUID
   * @returns {Promise<DeleteSiteOutput>} The result of the delete_site operation
   */
  async DeleteSite(
    siteUuid: string
  ): Promise<DeleteSiteOutput> {
    return this.call("delete_site", { siteUuid });
  }

    /**
   * Update site details (must be called by the owning npub)
   * @param {string} siteUuid Site UUID (min 8 chars)
   * @param {string | null} name [optional] New site name. Pass null to clear. Omit to leave unchanged.
   * @returns {Promise<UpdateSiteOutput>} The updated site record
   */
  async UpdateSite(
    siteUuid: string,
    name?: string | null
  ): Promise<UpdateSiteOutput> {
    const args: Record<string, unknown> = { siteUuid };
    if (name !== undefined) {
      args.name = name;
    }
    return this.call("update_site", args);
  }

    /**
   * Ping the analytics server
   * @returns {Promise<HealthOutput>} The result of the health operation
   */
  async Health(
    args: HealthInput
  ): Promise<HealthOutput> {
    return this.call("health", args);
  }
}

/**
 * Default singleton instance of AnalyticsCvmServerClient.
 * This instance uses the default configuration and can be used directly
 * without creating a new instance.
 *
 * @example
 * import { analyticsCvmServer } from './AnalyticsCvmServerClient';
 * const result = await analyticsCvmServer.SomeMethod();
 */
export const analyticsCvmServer = new AnalyticsCvmServerClient();
