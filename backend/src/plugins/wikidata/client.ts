/**
 * plugins/wikidata/client.ts
 *
 * HTTP wrappers for Wikidata APIs:
 * 1. wbsearchentities (Search API)
 * 2. query.wikidata.org (SPARQL endpoint)
 */

import axios from "axios";
import crypto from "crypto";

const WIKIDATA_API_URL = "https://www.wikidata.org/w/api.php";
const WIKIDATA_SPARQL_URL = "https://query.wikidata.org/sparql";

const USER_AGENT = "BlueberryApp/1.0 (dev; yash)";

export interface WikidataSearchResult {
  id: string; // e.g., "Q25188"
  title: string;
  label: string;
  description?: string;
}

export interface SparqlBinding {
  type: string;
  value: string;
  "xml:lang"?: string;
  datatype?: string;
}

export type SparqlRow = Record<string, SparqlBinding>;

export interface SparqlResponse {
  head: { vars: string[] };
  results: { bindings: SparqlRow[] };
}

/**
 * Helper to compute Wikimedia Commons image URL from filename
 */
export function wikimediaCommonsUrl(filename: string): string {
  const normalized = filename.replace(/ /g, "_");
  const hash = crypto.createHash("md5").update(normalized).digest("hex");
  return `https://upload.wikimedia.org/wikipedia/commons/${hash[0]}/${hash.substring(0, 2)}/${encodeURIComponent(normalized)}`;
}

interface WikidataRawSearchResponse {
  search?: WikidataSearchResult[];
  error?: { info: string };
}

export const wikidataClient = {
  /**
   * Search for an entity by title
   */
  async searchEntities(query: string, limit = 5): Promise<WikidataSearchResult[]> {
    try {
      const res = await axios.get<WikidataRawSearchResponse>(WIKIDATA_API_URL, {
        params: {
          action: "wbsearchentities",
          search: query,
          language: "en",
          format: "json",
          type: "item",
          limit: limit.toString(),
        },
        headers: { "User-Agent": USER_AGENT },
      });

      const data = res.data;
      if (data.error) {
        throw new Error(`Wikidata API error: ${data.error.info}`);
      }

      return (data.search || []).map((item) => ({
        id: item.id,
        title: item.title,
        label: item.label,
        description: item.description,
      }));
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        throw new Error(`Wikidata API error: ${err.response?.status} ${err.response?.statusText || err.message}`);
      }
      throw err;
    }
  },

  /**
   * Run a SPARQL query against Wikidata
   */
  async querySparql(sparql: string): Promise<SparqlRow[]> {
    try {
      const res = await axios.get<SparqlResponse>(WIKIDATA_SPARQL_URL, {
        params: { query: sparql },
        headers: {
          Accept: "application/sparql-results+json",
          "User-Agent": USER_AGENT,
        },
      });

      return res.data.results.bindings;
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        const text = typeof err.response?.data === "string" ? err.response.data : JSON.stringify(err.response?.data || "");
        throw new Error(`Wikidata SPARQL error: ${err.response?.status} ${text || err.message}`);
      }
      throw err;
    }
  }
};
