import { Rule, Stats, RequestEvent, FaultConfig } from '../model/types';

const API_BASE = 'http://127.0.0.1:7778';

export class CoreClient {
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  async health(): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(3000) });
      return res.ok;
    } catch {
      return false;
    }
  }

  async getRules(): Promise<Rule[]> {
    const res = await fetch(`${API_BASE}/rules`);
    if (!res.ok) { throw new Error(`Failed to get rules: ${res.status}`); }
    return res.json() as Promise<Rule[]>;
  }

  async createRule(rule: Omit<Rule, 'id'>): Promise<Rule> {
    const res = await fetch(`${API_BASE}/rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rule),
    });
    if (!res.ok) { throw new Error(`Failed to create rule: ${res.status}`); }
    return res.json() as Promise<Rule>;
  }

  async updateRule(id: string, rule: Partial<Rule>): Promise<Rule> {
    const res = await fetch(`${API_BASE}/rules/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rule),
    });
    if (!res.ok) { throw new Error(`Failed to update rule: ${res.status}`); }
    return res.json() as Promise<Rule>;
  }

  async deleteRule(id: string): Promise<void> {
    const res = await fetch(`${API_BASE}/rules/${id}`, { method: 'DELETE' });
    if (!res.ok) { throw new Error(`Failed to delete rule: ${res.status}`); }
  }

  async toggle(): Promise<{ enabled: boolean }> {
    const res = await fetch(`${API_BASE}/toggle`, { method: 'POST' });
    if (!res.ok) { throw new Error(`Failed to toggle: ${res.status}`); }
    return res.json() as Promise<{ enabled: boolean }>;
  }

  async getStats(): Promise<Stats> {
    const res = await fetch(`${API_BASE}/stats`);
    if (!res.ok) { throw new Error(`Failed to get stats: ${res.status}`); }
    return res.json() as Promise<Stats>;
  }

  async getEvents(): Promise<RequestEvent[]> {
    const res = await fetch(`${API_BASE}/events`);
    if (!res.ok) { throw new Error(`Failed to get events: ${res.status}`); }
    return res.json() as Promise<RequestEvent[]>;
  }

  startPolling(onStatusChange: (connected: boolean) => void, intervalMs = 3000): void {
    this.stopPolling();
    this.pollTimer = setInterval(async () => {
      const connected = await this.health();
      onStatusChange(connected);
    }, intervalMs);
  }

  stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
