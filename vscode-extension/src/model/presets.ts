import { FaultConfig } from './types';

export interface Preset {
    id: string;
    name: string;
    codicon: string;
    description: string;
    fault: FaultConfig;
}

export const PRESETS: Preset[] = [
    {
        id: 'slow-network',
        name: 'Slow Network',
        codicon: 'clock',
        description: 'Adds 500-3000ms random jitter',
        fault: { type: 'JITTER', minMs: 500, maxMs: 3000 },
    },
    {
        id: 'service-outage',
        name: 'Service Outage',
        codicon: 'error',
        description: '100% of requests fail with 503',
        fault: { type: 'FAIL_RATE', rate: 1.0, statusCode: 503 },
    },
    {
        id: 'intermittent-errors',
        name: 'Flaky Errors',
        codicon: 'warning',
        description: '30% of requests fail with 500',
        fault: { type: 'FAIL_RATE', rate: 0.3, statusCode: 500 },
    },
    {
        id: 'high-latency',
        name: 'High Latency',
        codicon: 'watch',
        description: 'Adds 5 second fixed delay',
        fault: { type: 'FIXED_DELAY', delayMs: 5000 },
    },
    {
        id: 'connection-drops',
        name: 'Drop Connections',
        codicon: 'debug-disconnect',
        description: 'Drops all connections immediately',
        fault: { type: 'DROP_CONNECTION' },
    },
];
