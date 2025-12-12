import { AnalyticsCvmServerClient } from "./ctxcn/AnalyticsCvmServerClient";
import { nip19 } from "nostr-tools";
import { randomUUID } from "crypto";
import indexHtml from "./index.html";

// Private key for signing (required)
const privateKeyHex = process.env.PRIV_HEX;
if (!privateKeyHex) {
  throw new Error("PRIV_HEX environment variable is required");
}

const cvmServerPubkey = process.env.CVM_PUBKEY || process.env.CVM_SERVER_PUBKEY;
if (!cvmServerPubkey) {
  throw new Error("CVM_PUBKEY environment variable is required");
}

// Get public key from private key (using nostr-tools)
const { getPublicKey } = await import("nostr-tools");
const publicKeyHex = getPublicKey(privateKeyHex);
const ownerNpub = nip19.npubEncode(publicKeyHex);

console.log(`Server starting with npub: ${ownerNpub}`);

// Create analytics client (disable stateless mode for better reliability)
const analyticsClient = new AnalyticsCvmServerClient({
  privateKey: privateKeyHex,
  isStateless: false,
  serverPubkey: cvmServerPubkey,
});

// Wait for client to be ready before starting server
console.log("Waiting for analytics client to connect...");
await analyticsClient.waitForReady();
console.log("Analytics client ready!");

const port = process.env.PORT || 3000;

const manifestFile = Bun.file("./manifest.webmanifest");
const faviconFile = Bun.file("./public/favicon.ico");
const iconRoot = "./public/icons";

Bun.serve({
  port,
  routes: {
    "/": indexHtml,
    "/manifest.webmanifest": async () =>
      new Response(manifestFile, {
        headers: { "Content-Type": "application/manifest+json" },
      }),
    "/favicon.ico": async () =>
      new Response(faviconFile, { headers: { "Content-Type": "image/x-icon" } }),
    "/public/icons/:filename": async (req) => {
      const filename = req.params.filename;
      const iconFile = Bun.file(`${iconRoot}/${filename}`);
      return new Response(iconFile, { headers: { "Content-Type": "image/png" } });
    },
    "/api/register": {
      POST: async (req) => {
        try {
          const body = await req.json();
          const { siteName } = body;

          if (!siteName || typeof siteName !== "string") {
            return Response.json(
              { error: "siteName is required and must be a string" },
              { status: 400 }
            );
          }

          // Generate random UUID for the site
          const siteUuid = randomUUID();

          console.log(`Registering site: ${siteName} with UUID: ${siteUuid}`);

          // Register the site
          const result = await analyticsClient.RegisterSite(
            siteUuid,
            siteName,
            ownerNpub
          );

          return Response.json({
            success: true,
            siteUuid,
            siteName,
            ownerNpub,
            result,
          });
        } catch (error) {
          console.error("Registration error:", error);
          return Response.json(
            {
              error:
                error instanceof Error ? error.message : "Unknown error occurred",
            },
            { status: 500 }
          );
        }
      },
    },
    "/api/config": {
      GET: async () => {
        return Response.json({
          cvmPubkey: cvmServerPubkey,
          ownerNpub,
        });
      },
    },
    "/api/sites": {
      GET: async (req) => {
        try {
          console.log(`Fetching sites for npub: ${ownerNpub}`);

          // Get all sites for this npub (client now handles parsing)
          const sites = await analyticsClient.ListSitesForNpub(ownerNpub);

          console.log("Received sites:", sites);

          return Response.json({
            success: true,
            ownerNpub,
            sites: sites || [],
          });
        } catch (error) {
          console.error("List sites error:", error);
          return Response.json(
            {
              error:
                error instanceof Error ? error.message : "Unknown error occurred",
            },
            { status: 500 }
          );
        }
      },
    },
    "/api/visit": {
      POST: async (req) => {
        try {
          const body = await req.json();
          const { siteUuid } = body;

          if (!siteUuid || typeof siteUuid !== "string") {
            return Response.json(
              { error: "siteUuid is required and must be a string" },
              { status: 400 }
            );
          }

          console.log(`Recording test visit for site: ${siteUuid}`);

          // Record visit with test data
          const result = await analyticsClient.RecordVisit(
            siteUuid,
            "test.html",
            "mobile",
            undefined // userAgent not set
          );

          console.log("RecordVisit result:", result);

          return Response.json({
            success: true,
            siteUuid,
            pagePath: "test.html",
            deviceType: "mobile",
            result,
          });
        } catch (error) {
          console.error("Record visit error:", error);
          return Response.json(
            {
              error:
                error instanceof Error ? error.message : "Unknown error occurred",
            },
            { status: 500 }
          );
        }
      },
    },
    "/api/stats/:siteUuid": {
      GET: async (req) => {
        try {
          const siteUuid = req.params.siteUuid;

          if (!siteUuid) {
            return Response.json(
              { error: "siteUuid is required" },
              { status: 400 }
            );
          }

          console.log(`Fetching stats for site: ${siteUuid}`);

          // Get site stats
          const stats = await analyticsClient.GetSiteStats(siteUuid, ownerNpub);

          console.log("GetSiteStats result:", stats);

          return Response.json({
            success: true,
            siteUuid,
            ownerNpub,
            stats,
          });
        } catch (error) {
          console.error("Get stats error:", error);
          return Response.json(
            {
              error:
                error instanceof Error ? error.message : "Unknown error occurred",
            },
            { status: 500 }
          );
        }
      },
    },
    "/api/update-site/:siteUuid": {
      PATCH: async (req) => {
        try {
          const siteUuid = req.params.siteUuid;
          const body = await req.json();
          const { name } = body;

          if (!siteUuid) {
            return Response.json(
              { error: "siteUuid is required" },
              { status: 400 }
            );
          }

          console.log(`Updating site: ${siteUuid}, name: ${name}`);

          // Update the site
          const result = await analyticsClient.UpdateSite(siteUuid, name);

          console.log("UpdateSite result:", result);

          return Response.json({
            success: true,
            site: result,
          });
        } catch (error) {
          console.error("Update site error:", error);
          return Response.json(
            {
              error:
                error instanceof Error ? error.message : "Unknown error occurred",
            },
            { status: 500 }
          );
        }
      },
    },
    "/api/delete-site/:siteUuid": {
      DELETE: async (req) => {
        try {
          const siteUuid = req.params.siteUuid;

          if (!siteUuid) {
            return Response.json(
              { error: "siteUuid is required" },
              { status: 400 }
            );
          }

          console.log(`Deleting site: ${siteUuid}`);

          // Delete the site
          const result = await analyticsClient.DeleteSite(siteUuid);

          console.log("DeleteSite result:", result);

          return Response.json({
            success: true,
            siteUuid,
            result,
          });
        } catch (error) {
          console.error("Delete site error:", error);
          return Response.json(
            {
              error:
                error instanceof Error ? error.message : "Unknown error occurred",
            },
            { status: 500 }
          );
        }
      },
    },
    "/track": {
      POST: async (req) => {
        try {
          const body = await req.json();
          const { siteUuid, pagePath, deviceType, userAgent } = body;

          if (!siteUuid || typeof siteUuid !== "string") {
            return Response.json(
              { error: "siteUuid is required" },
              { status: 400 }
            );
          }

          console.log(`Public tracking for site: ${siteUuid}, page: ${pagePath}`);

          // Record visit using the analytics client
          const result = await analyticsClient.RecordVisit(
            siteUuid,
            pagePath,
            deviceType,
            userAgent
          );

          console.log("Track result:", result);

          return Response.json({
            success: true,
            tracked: true,
          });
        } catch (error) {
          console.error("Tracking error:", error);
          return Response.json(
            {
              error:
                error instanceof Error ? error.message : "Unknown error occurred",
            },
            { status: 500 }
          );
        }
      },
    },
  },
  development: {
    hmr: true,
  },
});

console.log(`Server running at http://localhost:${port}`);
