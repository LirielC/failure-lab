import * as vscode from 'vscode';
import { CoreClient } from '../api/coreClient';
import { CoreProcessManager } from '../core/processManager';
import { PRESETS } from '../model/presets';

export class SidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'failureLab.sidebar';

  private view?: vscode.WebviewView;
  private client: CoreClient;
  private processManager: CoreProcessManager;

  constructor(
    private readonly extensionUri: vscode.Uri,
    client: CoreClient,
    processManager: CoreProcessManager,
  ) {
    this.client = client;
    this.processManager = processManager;

    // Forward core status changes to webview
    this.processManager.on('statusChanged', (status: string) => {
      this.postMessage({ command: 'coreStatus', status });
    });
  }

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ): void {
    this.view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    webviewView.webview.html = this.getHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (msg) => {
      try {
        switch (msg.command) {
          case 'getState':
            this.postMessage({ command: 'coreStatus', status: this.processManager.status });
            this.postMessage({ command: 'presets', presets: PRESETS });
            await this.refreshState();
            break;
          case 'toggle':
            await this.client.toggle();
            await this.refreshState();
            break;
          case 'createRule':
            await this.client.createRule(msg.rule);
            this.postMessage({ command: 'actionResult', action: 'create', success: true });
            await this.refreshState();
            break;
          case 'deleteRule':
            await this.client.deleteRule(msg.id);
            this.postMessage({ command: 'actionResult', action: 'delete', success: true });
            await this.refreshState();
            break;
          case 'toggleRule': {
            const rules = await this.client.getRules();
            const rule = rules.find(r => r.id === msg.id);
            if (rule) {
              await this.client.updateRule(msg.id, { ...rule, enabled: !rule.enabled });
              this.postMessage({ command: 'actionResult', action: 'toggle', success: true });
              await this.refreshState();
            }
            break;
          }
          case 'applyPreset': {
            const preset = PRESETS.find(p => p.id === msg.presetId);
            if (preset) {
              await this.client.createRule({
                host: msg.host,
                fault: preset.fault,
                enabled: true,
              });
              this.postMessage({ command: 'actionResult', action: 'preset', success: true });
              await this.refreshState();
            }
            break;
          }
          case 'startCore':
            await this.processManager.start();
            break;
          case 'stopCore':
            await this.processManager.stop();
            break;
          case 'restartCore':
            await this.processManager.restart();
            break;
          case 'showLogs':
            this.processManager.showLogs();
            break;
          case 'export':
            vscode.commands.executeCommand('failureLab.exportRules');
            break;
          case 'import':
            await vscode.commands.executeCommand('failureLab.importRules');
            setTimeout(() => this.refreshState(), 500);
            break;
        }
      } catch (err: any) {
        this.postMessage({ command: 'error', message: err.message || 'Unknown error' });
        this.postMessage({ command: 'actionResult', action: '', success: false });
      }
    });

    this.startPolling();
  }

  private async refreshState(): Promise<void> {
    try {
      const connected = await this.client.health();
      if (!connected) {
        this.postMessage({ command: 'stateUpdate', connected: false });
        return;
      }
      const [rules, stats, events] = await Promise.all([
        this.client.getRules(),
        this.client.getStats(),
        this.client.getEvents(),
      ]);
      this.postMessage({ command: 'stateUpdate', connected: true, rules, stats, events });
    } catch {
      this.postMessage({ command: 'stateUpdate', connected: false });
    }
  }

  private startPolling(): void {
    const interval = setInterval(async () => {
      if (!this.view) {
        clearInterval(interval);
        return;
      }
      await this.refreshState();
    }, 2000);

    this.view?.onDidDispose(() => clearInterval(interval));
  }

  private postMessage(msg: any): void {
    this.view?.webview.postMessage(msg);
  }

  private getHtml(webview: vscode.Webview): string {
    const codiconsUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'media', 'codicons', 'codicon.css')
    );

    return /*html*/ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource}; script-src 'unsafe-inline';">
  <link href="${codiconsUri}" rel="stylesheet">
  <title>Failure Lab</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size, 13px);
      color: var(--vscode-foreground);
      padding: 8px;
    }

    /* === Animations === */
    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      20% { transform: translateX(-3px); }
      40% { transform: translateX(3px); }
      60% { transform: translateX(-2px); }
      80% { transform: translateX(2px); }
    }
    @keyframes pulse {
      0% { transform: scale(1); }
      50% { transform: scale(1.02); }
      100% { transform: scale(1); }
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .fade-in { animation: fadeIn 0.2s ease-out; }
    .flash-success { animation: pulse 0.4s ease-out; }
    .flash-error { animation: shake 0.4s ease-out; }

    .spinner {
      display: inline-block; width: 12px; height: 12px;
      border: 2px solid var(--vscode-foreground); border-top-color: transparent;
      border-radius: 50%; animation: spin 0.6s linear infinite;
    }

    /* === Core Control === */
    .core-control {
      background: var(--vscode-input-background);
      padding: 8px;
      border-radius: 3px;
      margin-bottom: 8px;
    }
    .core-status {
      display: flex; align-items: center; gap: 6px; margin-bottom: 6px;
    }
    .core-dot {
      width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0;
    }
    .core-dot.running { background: var(--vscode-testing-iconPassed); }
    .core-dot.stopped { background: var(--vscode-descriptionForeground); }
    .core-dot.starting { background: var(--vscode-editorWarning-foreground); animation: pulse 1s ease-in-out infinite; }
    .core-dot.stopping { background: var(--vscode-editorWarning-foreground); }
    .core-label {
      font-size: 11px; font-weight: 600; text-transform: uppercase;
      color: var(--vscode-descriptionForeground);
    }
    .core-buttons { display: flex; gap: 4px; flex-wrap: wrap; }

    /* === Header === */
    .header {
      display: flex; align-items: center; justify-content: space-between;
      margin-bottom: 8px;
    }
    .header-left { display: flex; align-items: center; gap: 8px; }
    .status-badge {
      padding: 3px 8px; border-radius: 3px; font-weight: 600;
      font-size: 11px; text-transform: uppercase; letter-spacing: 0.3px;
    }
    .status-safe {
      background: var(--vscode-badge-background);
      color: var(--vscode-badge-foreground);
    }
    .status-chaos {
      background: var(--vscode-statusBarItem-errorBackground, var(--vscode-editorError-foreground));
      color: var(--vscode-statusBarItem-errorForeground, #fff);
    }
    .status-offline {
      background: transparent;
      color: var(--vscode-descriptionForeground);
      border: 1px solid var(--vscode-input-border);
    }
    .header-actions { display: flex; gap: 2px; }

    /* === Buttons === */
    button {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none; padding: 4px 10px;
      border-radius: 2px; cursor: pointer; font-size: 12px;
      display: inline-flex; align-items: center; gap: 4px;
      transition: opacity 0.1s;
    }
    button:hover { background: var(--vscode-button-hoverBackground); }
    button:disabled { opacity: 0.4; cursor: not-allowed; }
    button.danger {
      background: var(--vscode-editorError-foreground);
      color: #fff;
    }
    button.small { padding: 2px 6px; font-size: 11px; }
    button.ghost {
      background: transparent;
      color: var(--vscode-foreground);
      border: 1px solid var(--vscode-input-border);
      padding: 2px 6px; font-size: 11px;
    }
    button.ghost:hover { background: var(--vscode-list-hoverBackground); }
    button.icon-btn {
      background: transparent;
      color: var(--vscode-foreground);
      border: none; padding: 2px 4px;
    }
    button.icon-btn:hover {
      background: var(--vscode-list-hoverBackground);
      border-radius: 3px;
    }

    /* === Stats === */
    .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-bottom: 8px; }
    .stat-card {
      background: var(--vscode-input-background);
      padding: 8px; border-radius: 3px; text-align: center;
    }
    .stat-value { font-size: 18px; font-weight: 700; }
    .stat-label {
      font-size: 10px; text-transform: uppercase;
      color: var(--vscode-descriptionForeground);
    }

    /* === Sections === */
    .section-header {
      display: flex; align-items: center; justify-content: space-between;
      margin: 12px 0 4px; cursor: pointer; user-select: none;
      padding: 2px 0;
    }
    .section-header:hover { opacity: 0.8; }
    .section-title {
      font-size: 11px; font-weight: 600; text-transform: uppercase;
      color: var(--vscode-descriptionForeground);
      letter-spacing: 0.5px;
      display: flex; align-items: center; gap: 4px;
    }
    .section-title .codicon { font-size: 12px; }
    .section-content.collapsed { display: none; }

    /* === Search === */
    .search-bar { display: flex; gap: 4px; margin-bottom: 4px; }
    .search-bar input {
      flex: 1; padding: 3px 6px;
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
      border-radius: 2px; font-size: 12px;
    }
    .search-bar input:focus {
      outline: none;
      border-color: var(--vscode-focusBorder);
    }
    .search-bar select {
      padding: 3px 4px;
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
      border-radius: 2px; font-size: 11px;
    }
    .search-count {
      font-size: 10px;
      color: var(--vscode-descriptionForeground);
      margin-bottom: 4px;
    }

    /* === Rules === */
    .rule-card {
      background: var(--vscode-input-background);
      padding: 8px; border-radius: 3px; margin-bottom: 4px;
      transition: background 0.1s;
    }
    .rule-card:hover { background: var(--vscode-list-hoverBackground); }
    .rule-card.disabled { opacity: 0.5; }
    .rule-header { display: flex; justify-content: space-between; align-items: center; }
    .rule-host { font-weight: 600; font-size: 13px; }
    .rule-details {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
      margin-top: 2px;
    }
    .rule-fault {
      font-size: 11px; margin-top: 4px; font-weight: 500;
      display: flex; align-items: center; gap: 4px;
    }
    .rule-fault .codicon { font-size: 12px; }
    .rule-actions { display: flex; gap: 2px; margin-top: 4px; }

    /* === Presets === */
    .presets-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
    .preset-btn {
      background: var(--vscode-input-background);
      border: 1px solid var(--vscode-input-border);
      color: var(--vscode-foreground);
      padding: 6px; border-radius: 3px; cursor: pointer; text-align: center;
      font-size: 11px; transition: border-color 0.1s;
      display: flex; flex-direction: column; align-items: center; gap: 2px;
    }
    .preset-btn:hover {
      border-color: var(--vscode-focusBorder);
      background: var(--vscode-list-hoverBackground);
    }
    .preset-btn .codicon { font-size: 16px; }
    .preset-name { font-weight: 600; }
    .preset-host-input {
      display: none; margin-top: 4px; padding: 8px;
      background: var(--vscode-input-background);
      border: 1px solid var(--vscode-focusBorder);
      border-radius: 3px;
    }
    .preset-host-input.active { display: block; animation: fadeIn 0.15s ease-out; }
    .preset-host-input input {
      width: 100%; padding: 3px 6px;
      background: var(--vscode-sideBar-background, var(--vscode-editor-background));
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
      border-radius: 2px; font-size: 12px; margin-bottom: 4px;
    }
    .preset-host-input input:focus {
      outline: none;
      border-color: var(--vscode-focusBorder);
    }
    .preset-host-input .desc {
      font-size: 10px;
      color: var(--vscode-descriptionForeground);
      margin-bottom: 4px;
    }

    /* === Form === */
    .form {
      background: var(--vscode-input-background);
      padding: 8px; border-radius: 3px; margin-bottom: 8px;
    }
    .form-row { margin-bottom: 4px; }
    .form-row label {
      display: block; font-size: 11px; margin-bottom: 2px;
      color: var(--vscode-descriptionForeground);
    }
    .form-row input, .form-row select {
      width: 100%; padding: 3px 6px;
      background: var(--vscode-sideBar-background, var(--vscode-editor-background));
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
      border-radius: 2px; font-size: 12px;
    }
    .form-row input:focus, .form-row select:focus {
      outline: none;
      border-color: var(--vscode-focusBorder);
    }
    .form-actions { display: flex; gap: 4px; margin-top: 8px; }

    /* === Chart === */
    .chart-container { margin-bottom: 8px; }
    .chart-canvas {
      width: 100%; height: 80px;
      background: var(--vscode-input-background);
      border-radius: 3px;
    }

    /* === Events === */
    .events { max-height: 200px; overflow-y: auto; }
    .event-row {
      font-size: 11px; padding: 2px 0;
      border-bottom: 1px solid var(--vscode-input-border);
      font-family: var(--vscode-editor-font-family);
      display: flex; align-items: center; gap: 4px;
    }
    .event-row .codicon { font-size: 11px; flex-shrink: 0; }
    .event-time { color: var(--vscode-descriptionForeground); }

    .add-rule-btn {
      cursor: pointer; font-size: 11px; margin-bottom: 8px;
      display: flex; align-items: center; gap: 4px;
      color: var(--vscode-textLink-foreground);
    }
    .add-rule-btn:hover { text-decoration: underline; }

    /* === Toast === */
    .toast {
      position: fixed; bottom: 8px; left: 8px; right: 8px; padding: 6px 10px;
      border-radius: 3px; font-size: 12px; z-index: 100;
      animation: fadeIn 0.15s ease-out; transition: opacity 0.3s;
      background: var(--vscode-editorWidget-background);
      border: 1px solid var(--vscode-input-border);
      display: flex; align-items: center; gap: 6px;
    }
    .toast.success {
      border-color: var(--vscode-testing-iconPassed);
    }
    .toast.success .codicon { color: var(--vscode-testing-iconPassed); }
    .toast.error {
      border-color: var(--vscode-editorError-foreground);
    }
    .toast.error .codicon { color: var(--vscode-editorError-foreground); }

    .empty-msg {
      font-size: 12px;
      color: var(--vscode-descriptionForeground);
      padding: 8px 0;
    }
  </style>
</head>
<body>
  <div id="app">
    <!-- Core Control -->
    <div class="core-control" id="coreControl">
      <div class="core-status">
        <span class="core-dot stopped" id="coreDot"></span>
        <span class="core-label" id="coreLabel">Core: Stopped</span>
      </div>
      <div class="core-buttons">
        <button class="small" id="coreStartBtn" onclick="postMsg('startCore')"><i class="codicon codicon-play"></i> Start</button>
        <button class="small" id="coreStopBtn" onclick="postMsg('stopCore')" disabled><i class="codicon codicon-debug-stop"></i> Stop</button>
        <button class="small ghost" onclick="postMsg('restartCore')"><i class="codicon codicon-refresh"></i></button>
        <button class="small ghost" onclick="postMsg('showLogs')"><i class="codicon codicon-output"></i></button>
      </div>
    </div>

    <!-- Header -->
    <div class="header">
      <div class="header-left">
        <span id="statusBadge" class="status-badge status-offline">OFFLINE</span>
        <button class="small" id="toggleBtn" onclick="toggle()">Toggle</button>
      </div>
      <div class="header-actions">
        <button class="icon-btn" onclick="postMsg('import')" title="Import rules"><i class="codicon codicon-cloud-download"></i></button>
        <button class="icon-btn" onclick="postMsg('export')" title="Export rules"><i class="codicon codicon-cloud-upload"></i></button>
      </div>
    </div>

    <!-- Stats -->
    <div class="stats">
      <div class="stat-card"><div class="stat-value" id="statReqs">0</div><div class="stat-label">Requests</div></div>
      <div class="stat-card"><div class="stat-value" id="statFaults">0</div><div class="stat-label">Faults</div></div>
    </div>

    <!-- Latency Chart -->
    <div class="section-header" onclick="toggleSection('chart')">
      <span class="section-title"><i class="codicon codicon-chevron-down" id="chartToggle"></i> Latency Chart</span>
    </div>
    <div id="chartSection" class="chart-container">
      <canvas id="latencyChart" class="chart-canvas"></canvas>
    </div>

    <!-- Presets -->
    <div class="section-header" onclick="toggleSection('presets')">
      <span class="section-title"><i class="codicon codicon-chevron-down" id="presetsToggle"></i> Quick Presets</span>
    </div>
    <div id="presetsSection">
      <div class="presets-grid" id="presetsGrid"></div>
      <div class="preset-host-input" id="presetHostInput">
        <div class="desc" id="presetDesc"></div>
        <input id="presetHost" placeholder="api.example.com" onkeydown="if(event.key==='Enter')confirmPreset()">
        <div style="display:flex;gap:4px">
          <button class="small" onclick="confirmPreset()"><i class="codicon codicon-check"></i> Apply</button>
          <button class="small ghost" onclick="cancelPreset()">Cancel</button>
        </div>
      </div>
    </div>

    <!-- Rules -->
    <div class="section-header">
      <span class="section-title">Rules</span>
    </div>
    <div class="search-bar">
      <input id="searchInput" placeholder="Filter by host or path..." oninput="filterRules()">
      <select id="filterSelect" onchange="filterRules()">
        <option value="all">All</option>
        <option value="enabled">Enabled</option>
        <option value="disabled">Disabled</option>
        <option value="FIXED_DELAY">Delay</option>
        <option value="JITTER">Jitter</option>
        <option value="FAIL_RATE">Fail Rate</option>
        <option value="TIMEOUT">Timeout</option>
        <option value="STATUS_OVERRIDE">Status</option>
        <option value="DROP_CONNECTION">Drop</option>
      </select>
    </div>
    <div class="search-count" id="searchCount"></div>
    <div id="rulesList"></div>

    <div class="add-rule-btn" onclick="toggleForm()"><i class="codicon codicon-add"></i> Add Rule</div>
    <div id="addForm" class="form" style="display:none">
      <div class="form-row"><label>Host *</label><input id="fHost" placeholder="api.example.com"></div>
      <div class="form-row"><label>Path Prefix</label><input id="fPath" placeholder="/v1/users"></div>
      <div class="form-row"><label>Method</label>
        <select id="fMethod"><option value="">Any</option><option>GET</option><option>POST</option><option>PUT</option><option>DELETE</option><option>PATCH</option></select>
      </div>
      <div class="form-row"><label>Header Key</label><input id="fHeaderKey" placeholder="X-Env"></div>
      <div class="form-row"><label>Header Value</label><input id="fHeaderVal" placeholder="dev"></div>
      <div class="form-row"><label>Fault Type *</label>
        <select id="fType" onchange="onFaultTypeChange()">
          <option value="FIXED_DELAY">Fixed Delay</option>
          <option value="JITTER">Jitter</option>
          <option value="FAIL_RATE">Fail Rate</option>
          <option value="TIMEOUT">Timeout</option>
          <option value="STATUS_OVERRIDE">Status Override</option>
          <option value="DROP_CONNECTION">Drop Connection</option>
        </select>
      </div>
      <div id="faultParams"></div>
      <div class="form-actions">
        <button onclick="createRule()"><i class="codicon codicon-check"></i> Create</button>
        <button onclick="toggleForm()" class="small ghost">Cancel</button>
      </div>
    </div>

    <!-- Events -->
    <div class="section-header" onclick="toggleSection('events')">
      <span class="section-title"><i class="codicon codicon-chevron-down" id="eventsToggle"></i> Recent Events</span>
    </div>
    <div id="eventsSection" class="events"></div>
  </div>

  <!-- Toast -->
  <div id="toast" class="toast" style="display:none"></div>

  <script>
    const vscode = acquireVsCodeApi();
    let state = { connected: false, rules: [], stats: null, events: [] };
    let coreStatus = 'stopped';
    let presets = [];
    let activePresetId = null;

    function postMsg(command, data) { vscode.postMessage({ command, ...data }); }
    function toggle() { postMsg('toggle'); }

    // === Fault type codicons ===
    const faultCodicon = {
      FIXED_DELAY: 'clock',
      JITTER: 'pulse',
      FAIL_RATE: 'warning',
      TIMEOUT: 'watch',
      STATUS_OVERRIDE: 'symbol-method',
      DROP_CONNECTION: 'debug-disconnect',
    };

    // === Toast notifications ===
    function showToast(msg, type) {
      const t = document.getElementById('toast');
      const icon = type === 'success' ? 'check' : 'close';
      t.innerHTML = '<i class="codicon codicon-' + icon + '"></i> ' + esc(msg);
      t.className = 'toast ' + type;
      t.style.display = 'flex';
      setTimeout(() => { t.style.display = 'none'; }, 2000);
    }

    // === Section toggle ===
    function toggleSection(name) {
      const el = document.getElementById(name + 'Section');
      const tog = document.getElementById(name + 'Toggle');
      if (el.classList.contains('collapsed')) {
        el.classList.remove('collapsed');
        if (tog) { tog.className = 'codicon codicon-chevron-down'; }
      } else {
        el.classList.add('collapsed');
        if (tog) { tog.className = 'codicon codicon-chevron-right'; }
      }
    }

    // === Core control ===
    function updateCoreUI() {
      const dot = document.getElementById('coreDot');
      const label = document.getElementById('coreLabel');
      const startBtn = document.getElementById('coreStartBtn');
      const stopBtn = document.getElementById('coreStopBtn');
      dot.className = 'core-dot ' + coreStatus;
      const labels = { stopped: 'Core: Stopped', starting: 'Core: Starting...', running: 'Core: Running', stopping: 'Core: Stopping...' };
      label.textContent = labels[coreStatus] || 'Core: Unknown';
      startBtn.disabled = coreStatus === 'running' || coreStatus === 'starting';
      stopBtn.disabled = coreStatus === 'stopped' || coreStatus === 'stopping';
    }

    // === Presets ===
    function renderPresets() {
      const grid = document.getElementById('presetsGrid');
      grid.innerHTML = presets.map(p =>
        '<div class="preset-btn" onclick="selectPreset(\\'' + p.id + '\\')">' +
        '<i class="codicon codicon-' + p.codicon + '"></i>' +
        '<span class="preset-name">' + esc(p.name) + '</span></div>'
      ).join('');
    }

    function selectPreset(id) {
      activePresetId = id;
      const preset = presets.find(p => p.id === id);
      if (!preset) return;
      const container = document.getElementById('presetHostInput');
      document.getElementById('presetDesc').textContent = preset.description;
      document.getElementById('presetHost').value = '';
      container.classList.add('active');
      document.getElementById('presetHost').focus();
    }

    function confirmPreset() {
      const host = document.getElementById('presetHost').value.trim();
      if (!host || !activePresetId) return;
      postMsg('applyPreset', { presetId: activePresetId, host: host });
      cancelPreset();
    }

    function cancelPreset() {
      activePresetId = null;
      document.getElementById('presetHostInput').classList.remove('active');
    }

    // === Search/Filter ===
    function filterRules() { renderRules(); }

    function getFilteredRules() {
      const search = (document.getElementById('searchInput').value || '').toLowerCase();
      const filter = document.getElementById('filterSelect').value;
      return state.rules.filter(r => {
        const matchSearch = !search ||
          r.host.toLowerCase().includes(search) ||
          (r.pathPrefix && r.pathPrefix.toLowerCase().includes(search));
        let matchFilter = true;
        if (filter === 'enabled') matchFilter = r.enabled;
        else if (filter === 'disabled') matchFilter = !r.enabled;
        else if (filter !== 'all') matchFilter = r.fault.type === filter;
        return matchSearch && matchFilter;
      });
    }

    // === Form ===
    function toggleForm() {
      const f = document.getElementById('addForm');
      f.style.display = f.style.display === 'none' ? 'block' : 'none';
      if (f.style.display === 'block') onFaultTypeChange();
    }

    function onFaultTypeChange() {
      const type = document.getElementById('fType').value;
      const p = document.getElementById('faultParams');
      let html = '';
      switch (type) {
        case 'FIXED_DELAY':
          html = '<div class="form-row"><label>Delay (ms)</label><input id="fp1" type="number" value="800"></div>';
          break;
        case 'JITTER':
          html = '<div class="form-row"><label>Min (ms)</label><input id="fp1" type="number" value="100"></div>'
               + '<div class="form-row"><label>Max (ms)</label><input id="fp2" type="number" value="2000"></div>';
          break;
        case 'FAIL_RATE':
          html = '<div class="form-row"><label>Rate (0-1)</label><input id="fp1" type="number" step="0.1" value="0.3"></div>'
               + '<div class="form-row"><label>Status Code</label><input id="fp2" type="number" value="500"></div>';
          break;
        case 'TIMEOUT':
          html = '<div class="form-row"><label>Max Hold (seconds)</label><input id="fp1" type="number" value="60"></div>';
          break;
        case 'STATUS_OVERRIDE':
          html = '<div class="form-row"><label>Status Code</label><input id="fp1" type="number" value="503"></div>'
               + '<div class="form-row"><label>Body</label><input id="fp2" value="Service Unavailable"></div>';
          break;
        case 'DROP_CONNECTION':
          html = '<div class="form-row"><label>Delay before drop (ms)</label><input id="fp1" type="number" value="0"></div>';
          break;
      }
      p.innerHTML = html;
    }

    function buildFault() {
      const type = document.getElementById('fType').value;
      const g = id => { const e = document.getElementById(id); return e ? e.value : ''; };
      switch (type) {
        case 'FIXED_DELAY': return { type, delayMs: +g('fp1') };
        case 'JITTER': return { type, minMs: +g('fp1'), maxMs: +g('fp2') };
        case 'FAIL_RATE': return { type, rate: +g('fp1'), statusCode: +g('fp2') };
        case 'TIMEOUT': return { type, maxHoldSeconds: +g('fp1') };
        case 'STATUS_OVERRIDE': return { type, statusCode: +g('fp1'), body: g('fp2') };
        case 'DROP_CONNECTION': return { type, delayMs: +g('fp1') };
      }
    }

    function createRule() {
      const host = document.getElementById('fHost').value.trim();
      if (!host) return;
      postMsg('createRule', { rule: {
        host,
        pathPrefix: document.getElementById('fPath').value.trim() || null,
        method: document.getElementById('fMethod').value || null,
        headerKey: document.getElementById('fHeaderKey').value.trim() || null,
        headerValue: document.getElementById('fHeaderVal').value.trim() || null,
        fault: buildFault(),
        enabled: true,
      }});
      toggleForm();
    }

    function deleteRule(id) { postMsg('deleteRule', { id }); }
    function toggleRule(id) { postMsg('toggleRule', { id }); }

    // === Render ===
    function renderRules() {
      const filtered = getFilteredRules();
      const total = state.rules.length;
      const countEl = document.getElementById('searchCount');
      countEl.textContent = filtered.length < total ? 'Showing ' + filtered.length + ' of ' + total + ' rules' : '';

      const rl = document.getElementById('rulesList');
      if (filtered.length === 0) {
        rl.innerHTML = '<div class="empty-msg">' +
          (total === 0 ? 'No rules configured' : 'No matching rules') + '</div>';
      } else {
        rl.innerHTML = filtered.map(r => {
          const cls = r.enabled ? 'rule-card' : 'rule-card disabled';
          const details = [r.method, r.pathPrefix].filter(Boolean).join(' ');
          const hdr = r.headerKey ? r.headerKey + '=' + (r.headerValue||'*') : '';
          const ico = faultCodicon[r.fault.type] || 'question';
          return '<div class="' + cls + '">'
            + '<div class="rule-header"><span class="rule-host">' + esc(r.host) + '</span></div>'
            + (details ? '<div class="rule-details">' + esc(details) + '</div>' : '')
            + (hdr ? '<div class="rule-details">' + esc(hdr) + '</div>' : '')
            + '<div class="rule-fault"><i class="codicon codicon-' + ico + '"></i> ' + esc(faultLabel(r.fault)) + '</div>'
            + '<div class="rule-actions">'
            + '<button class="icon-btn" onclick="toggleRule(\\'' + r.id + '\\')" title="' + (r.enabled ? 'Disable' : 'Enable') + '">'
            + '<i class="codicon codicon-' + (r.enabled ? 'eye' : 'eye-closed') + '"></i></button>'
            + '<button class="icon-btn" onclick="deleteRule(\\'' + r.id + '\\')" title="Delete">'
            + '<i class="codicon codicon-trash"></i></button>'
            + '</div></div>';
        }).join('');
      }
    }

    function render() {
      const badge = document.getElementById('statusBadge');

      if (!state.connected) {
        badge.className = 'status-badge status-offline';
        badge.textContent = 'OFFLINE';
      } else if (state.stats && state.stats.globalEnabled) {
        badge.className = 'status-badge status-chaos';
        badge.textContent = 'CHAOS';
      } else {
        badge.className = 'status-badge status-safe';
        badge.textContent = 'SAFE';
      }

      if (state.stats) {
        document.getElementById('statReqs').textContent = state.stats.totalRequests;
        document.getElementById('statFaults').textContent = state.stats.faultsInjected;
      }

      renderRules();
      renderChart();
      renderEvents();
    }

    function renderEvents() {
      const el = document.getElementById('eventsSection');
      if (state.events.length === 0) {
        el.innerHTML = '<div class="empty-msg">No events yet</div>';
      } else {
        el.innerHTML = state.events.slice(0, 50).map(e => {
          const t = new Date(e.timestamp).toLocaleTimeString();
          const shortPath = e.path ? e.path.replace(/^https?:\\/\\/[^/]+/, '') : '';
          const ico = faultCodicon[e.action] || 'circle-outline';
          return '<div class="event-row">'
            + '<i class="codicon codicon-' + ico + '"></i>'
            + '<span class="event-time">' + t + '</span> '
            + '<span>' + esc(e.method) + ' ' + esc(shortPath || e.path) + '</span>'
            + (e.injectedLatencyMs > 0 ? ' <span>(+' + e.injectedLatencyMs + 'ms)</span>' : '')
            + '</div>';
        }).join('');
      }
    }

    // === Latency Chart (canvas) ===
    function renderChart() {
      const canvas = document.getElementById('latencyChart');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;

      ctx.clearRect(0, 0, w, h);

      const events = (state.events || []).filter(e => e.injectedLatencyMs > 0).slice(0, 50).reverse();
      if (events.length < 2) {
        ctx.fillStyle = getComputedStyle(document.body).color || '#888';
        ctx.globalAlpha = 0.3;
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Waiting for events with latency...', w / 2, h / 2);
        ctx.globalAlpha = 1;
        return;
      }

      const maxLatency = Math.max(...events.map(e => e.injectedLatencyMs), 100);
      const pad = { top: 8, bottom: 16, left: 4, right: 4 };
      const cw = w - pad.left - pad.right;
      const ch = h - pad.top - pad.bottom;

      const cs = getComputedStyle(document.documentElement);
      const chartColors = {
        FIXED_DELAY: cs.getPropertyValue('--vscode-charts-green').trim() || '#89d185',
        JITTER: cs.getPropertyValue('--vscode-charts-orange').trim() || '#d18616',
        FAIL_RATE: cs.getPropertyValue('--vscode-charts-red').trim() || '#f14c4c',
        TIMEOUT: cs.getPropertyValue('--vscode-charts-purple').trim() || '#b180d7',
        STATUS_OVERRIDE: cs.getPropertyValue('--vscode-charts-blue').trim() || '#3794ff',
        DROP_CONNECTION: cs.getPropertyValue('--vscode-charts-yellow').trim() || '#cca700',
      };

      // Grid lines
      ctx.strokeStyle = cs.getPropertyValue('--vscode-input-border').trim() || '#333';
      ctx.lineWidth = 0.5;
      for (let i = 0; i <= 3; i++) {
        const y = pad.top + (ch / 3) * i;
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(w - pad.right, y);
        ctx.stroke();
      }

      // Line
      ctx.strokeStyle = getComputedStyle(document.body).color || '#ccc';
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      events.forEach((e, i) => {
        const x = pad.left + (i / (events.length - 1)) * cw;
        const y = pad.top + ch - (e.injectedLatencyMs / maxLatency) * ch;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Dots
      events.forEach((e, i) => {
        const x = pad.left + (i / (events.length - 1)) * cw;
        const y = pad.top + ch - (e.injectedLatencyMs / maxLatency) * ch;
        ctx.fillStyle = chartColors[e.action] || '#888';
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      });

      // Max label
      ctx.fillStyle = getComputedStyle(document.body).color || '#888';
      ctx.globalAlpha = 0.4;
      ctx.font = '9px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(maxLatency + 'ms', w - pad.right, pad.top + 8);
      ctx.fillText('0ms', w - pad.right, h - pad.bottom + 10);
      ctx.globalAlpha = 1;
    }

    function faultLabel(f) {
      switch (f.type) {
        case 'FIXED_DELAY': return 'Delay ' + f.delayMs + 'ms';
        case 'JITTER': return 'Jitter ' + f.minMs + '-' + f.maxMs + 'ms';
        case 'FAIL_RATE': return 'Fail ' + Math.round(f.rate * 100) + '% -> ' + f.statusCode;
        case 'TIMEOUT': return 'Timeout (' + f.maxHoldSeconds + 's hold)';
        case 'STATUS_OVERRIDE': return 'Status ' + f.statusCode;
        case 'DROP_CONNECTION': return 'Drop' + (f.delayMs > 0 ? ' after ' + f.delayMs + 'ms' : '');
        default: return f.type;
      }
    }

    function esc(s) { if (!s) return ''; const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

    // === Message handler ===
    window.addEventListener('message', e => {
      const msg = e.data;
      switch (msg.command) {
        case 'stateUpdate':
          state = { ...state, ...msg };
          render();
          break;
        case 'coreStatus':
          coreStatus = msg.status;
          updateCoreUI();
          break;
        case 'presets':
          presets = msg.presets;
          renderPresets();
          break;
        case 'actionResult':
          if (msg.success) {
            const msgs = { create: 'Rule created', delete: 'Rule deleted', toggle: 'Rule updated', preset: 'Preset applied' };
            showToast(msgs[msg.action] || 'Done', 'success');
          } else {
            showToast('Action failed', 'error');
          }
          break;
        case 'error':
          showToast(msg.message || 'Error', 'error');
          break;
      }
    });

    // Init
    postMsg('getState');
    onFaultTypeChange();
    updateCoreUI();
  </script>
</body>
</html>`;
  }
}
