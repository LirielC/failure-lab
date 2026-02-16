export interface FaultConfig {
  type: 'FIXED_DELAY' | 'JITTER' | 'FAIL_RATE' | 'TIMEOUT' | 'STATUS_OVERRIDE' | 'DROP_CONNECTION';
  delayMs?: number;
  minMs?: number;
  maxMs?: number;
  rate?: number;
  statusCode?: number;
  maxHoldSeconds?: number;
  body?: string;
}

export interface Rule {
  id: string;
  host: string;
  pathPrefix?: string;
  method?: string;
  headerKey?: string;
  headerValue?: string;
  fault: FaultConfig;
  enabled: boolean;
}

export interface Stats {
  totalRequests: number;
  faultsInjected: number;
  avgLatencyMs: number;
  uptimeMs: number;
  globalEnabled: boolean;
}

export interface RequestEvent {
  timestamp: string;
  ruleId: string;
  host: string;
  path: string;
  method: string;
  action: string;
  injectedLatencyMs: number;
}
