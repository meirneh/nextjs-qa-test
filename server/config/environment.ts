import { Buffer } from "node:buffer";
import { isIP } from "node:net";
import { validatePassword } from "../security/password-policy.ts";

export type ShopHubEnvironment = "development" | "qa" | "ci";
export type LogLevel = "debug" | "info" | "warn" | "error";
export type SecurityProfile = "standard" | "qa-short-lived";

export interface GeneralConfig {
  readonly environment: ShopHubEnvironment;
  readonly instanceId: string;
  readonly dataDir: string;
  readonly appOrigin: string;
  readonly port: number;
  readonly logLevel: LogLevel;
}

export interface RuntimeConfig {
  readonly general: GeneralConfig;
  readonly authMasterKey: string;
  readonly trustProxy: boolean;
  readonly trustedProxyIps: readonly string[];
  readonly sqliteBusyTimeoutMs: number;
  readonly securityProfile: SecurityProfile;
}

export interface DatabaseConfig {
  readonly dataDir: string;
  readonly sqliteBusyTimeoutMs: number;
}

export interface SeedConfig {
  readonly adminEmail: string;
  readonly adminPassword: string;
}

function invalid(variable: string, requirement: string): never {
  // Values and underlying parser errors must never enter diagnostics.
  throw new Error(`${variable}: ${requirement}`);
}

function rejectObsoleteConfiguration(): void {
  if (Object.hasOwn(process.env, "SHOPHUB_SECURITY_GENERATION")) {
    invalid("SHOPHUB_SECURITY_GENERATION", "is obsolete and must be absent.");
  }
}

function required(variable: string): string {
  const value = process.env[variable];
  if (value === undefined || value === "") {
    invalid(variable, "is required and must not be empty.");
  }
  return value;
}

function choice<T extends string>(
  variable: string,
  allowed: readonly T[],
  fallback?: T,
): T {
  const value = process.env[variable] ?? fallback;
  if (value === undefined || !allowed.includes(value as T)) {
    invalid(variable, `must be exactly one of: ${allowed.join(", ")}.`);
  }
  return value as T;
}

function integer(
  variable: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const value = process.env[variable];
  if (value === undefined) return fallback;
  if (!/^[0-9]+$/.test(value) || value.trim() !== value) {
    invalid(variable, "must contain decimal digits only.");
  }
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < minimum || number > maximum) {
    invalid(variable, `must be an integer from ${minimum} to ${maximum}.`);
  }
  return number;
}

function instanceId(): string {
  const value = required("SHOPHUB_INSTANCE_ID");
  if (value.length > 63 || value.trim() !== value || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    invalid(
      "SHOPHUB_INSTANCE_ID",
      "must contain 1-63 lowercase ASCII letters, digits or single internal hyphens.",
    );
  }
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(value)) {
    invalid("SHOPHUB_INSTANCE_ID", "must not be a Windows reserved device name.");
  }
  return value;
}

function appOrigin(): string {
  const value = required("SHOPHUB_APP_ORIGIN");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    invalid("SHOPHUB_APP_ORIGIN", "must be a canonical HTTP or HTTPS origin.");
  }
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    value !== url.origin
  ) {
    invalid(
      "SHOPHUB_APP_ORIGIN",
      "must be a canonical HTTP or HTTPS origin without credentials, path, query or fragment.",
    );
  }
  return value;
}

export function decodeMasterKey(value: string): Buffer {
  const variable = "SHOPHUB_AUTH_MASTER_KEY";
  if (typeof value !== "string" || value.length !== 44 || !/^[A-Za-z0-9+/]{43}=$/.test(value)) {
    invalid(variable, "must be canonical padded Base64 encoding of exactly 32 bytes.");
  }
  const decoded = Buffer.from(value, "base64");
  if (decoded.length !== 32 || decoded.toString("base64") !== value) {
    invalid(variable, "must be canonical padded Base64 encoding of exactly 32 bytes.");
  }
  return decoded;
}

function masterKey(): string {
  const value = required("SHOPHUB_AUTH_MASTER_KEY");
  decodeMasterKey(value);
  return value;
}

function proxyEntryIdentity(address: string, family: number, prefix: number): string {
  // Compare network identities without changing the supplied allowlist entries.
  let bits: bigint;
  const width = family === 4 ? 32 : 128;
  if (family === 4) {
    bits = address.split(".").reduce((value, part) => (value << BigInt(8)) | BigInt(part), BigInt(0));
  } else {
    const canonical = new URL(`http://[${address}]`).hostname.slice(1, -1);
    const halves = canonical.split("::");
    const left = halves[0] ? halves[0].split(":") : [];
    const right = halves[1] ? halves[1].split(":") : [];
    const groups = halves.length === 1
      ? left
      : [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
    bits = groups.reduce((value, part) => (value << BigInt(16)) | BigInt(`0x${part}`), BigInt(0));
  }
  return `${family}/${prefix}/${bits >> BigInt(width - prefix)}`;
}

function trustedProxyIps(trustProxy: boolean): readonly string[] {
  const variable = "SHOPHUB_TRUSTED_PROXY_IPS";
  const value = process.env[variable];
  if (value === undefined || value === "") {
    if (trustProxy) invalid(variable, "must be non-empty when SHOPHUB_TRUST_PROXY is true.");
    return Object.freeze([] as string[]);
  }
  if (!trustProxy) {
    invalid(variable, "must be empty or absent when SHOPHUB_TRUST_PROXY is false.");
  }
  const entries = value.split(",");
  const identities = new Set<string>();
  for (const entry of entries) {
    const parts = entry.split("/");
    const address = parts[0];
    const family = isIP(address);
    if (parts.length > 2 || !family || /\s|%/.test(entry)) {
      invalid(variable, "must contain comma-separated IPv4/IPv6 addresses or CIDRs without whitespace or zone identifiers.");
    }
    const width = family === 4 ? 32 : 128;
    let prefix = width;
    if (parts.length === 2) {
      if (!/^[0-9]+$/.test(parts[1])) {
        invalid(variable, "contains an invalid CIDR prefix.");
      }
      prefix = Number(parts[1]);
      if (!Number.isSafeInteger(prefix) || prefix < 1 || prefix > width) {
        invalid(variable, "CIDR prefixes must be 1-32 for IPv4 or 1-128 for IPv6; universal ranges are prohibited.");
      }
    }
    let identity: string;
    try {
      identity = proxyEntryIdentity(address, family, prefix);
    } catch {
      invalid(variable, "contains an invalid IP address or CIDR.");
    }
    if (identities.has(identity)) {
      invalid(variable, "must not contain duplicate addresses or equivalent CIDR ranges.");
    }
    identities.add(identity);
  }
  return Object.freeze(entries);
}

function environmentName(): ShopHubEnvironment {
  return choice<ShopHubEnvironment>("SHOPHUB_ENV", ["development", "qa", "ci"]);
}

function instanceDataDirectory(environment?: ShopHubEnvironment, id?: string): string {
  const dataDir = process.env.SHOPHUB_DATA_DIR;
  if (dataDir === "") invalid("SHOPHUB_DATA_DIR", "must not be explicitly empty.");
  if (dataDir !== undefined) return dataDir;
  return `.shophub/instances/${environment ?? environmentName()}/${id ?? instanceId()}`;
}

function sqliteBusyTimeoutMs(): number {
  return integer("SHOPHUB_SQLITE_BUSY_TIMEOUT_MS", 5000, 0, 60000);
}

export function getGeneralConfig(): GeneralConfig {
  rejectObsoleteConfiguration();
  const environment = environmentName();
  const id = instanceId();
  const dataDir = instanceDataDirectory(environment, id);
  return Object.freeze({
    environment,
    instanceId: id,
    dataDir,
    appOrigin: appOrigin(),
    port: integer("PORT", 3000, 1, 65535),
    logLevel: choice<LogLevel>("SHOPHUB_LOG_LEVEL", ["debug", "info", "warn", "error"], "info"),
  });
}

export function getRuntimeConfig(): RuntimeConfig {
  const general = getGeneralConfig();
  const trustProxy = choice("SHOPHUB_TRUST_PROXY", ["true", "false"], "false") === "true";
  const securityProfile = choice<SecurityProfile>(
    "SHOPHUB_SECURITY_PROFILE", ["standard", "qa-short-lived"], "standard",
  );
  if (securityProfile === "qa-short-lived" && general.environment === "development") {
    invalid("SHOPHUB_SECURITY_PROFILE", "qa-short-lived is permitted only in qa or ci.");
  }
  const config: RuntimeConfig = {
    general,
    authMasterKey: masterKey(),
    trustProxy,
    trustedProxyIps: trustedProxyIps(trustProxy),
    sqliteBusyTimeoutMs: sqliteBusyTimeoutMs(),
    securityProfile,
  };
  // Keep secrets out of ordinary object inspection, spreading and JSON diagnostics.
  Object.defineProperty(config, "authMasterKey", { enumerable: false });
  return Object.freeze(config);
}

export function getDatabaseConfig(): DatabaseConfig {
  rejectObsoleteConfiguration();
  return Object.freeze({
    dataDir: instanceDataDirectory(),
    sqliteBusyTimeoutMs: sqliteBusyTimeoutMs(),
  });
}

export function getSeedConfig(): SeedConfig {
  rejectObsoleteConfiguration();
  const adminEmail = (process.env.SHOPHUB_SEED_ADMIN_EMAIL ?? "admin@shophub.local").trim().toLowerCase();
  const [local, domain, extra] = adminEmail.split("@");
  if (
    adminEmail.length > 254 || !local || local.length > 64 || !domain || extra !== undefined ||
    !/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/.test(local) ||
    !domain.includes(".") || domain.split(".").some(
      (label) => label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
    )
  ) {
    invalid("SHOPHUB_SEED_ADMIN_EMAIL", "must be a valid email address of at most 254 characters.");
  }
  const adminPassword = required("SHOPHUB_SEED_ADMIN_PASSWORD");
  if (!validatePassword(adminPassword)) {
    invalid("SHOPHUB_SEED_ADMIN_PASSWORD", "must contain 15-128 Unicode characters and at most 512 UTF-8 bytes.");
  }
  const config: SeedConfig = { adminEmail, adminPassword };
  Object.defineProperty(config, "adminPassword", { enumerable: false });
  return Object.freeze(config);
}
