import * as vscode from 'vscode';
import { CoreClient } from './api/coreClient';
import { SidebarProvider } from './providers/sidebarProvider';
import { CoreProcessManager } from './core/processManager';

let client: CoreClient;
let processManager: CoreProcessManager;

export function activate(context: vscode.ExtensionContext) {
  client = new CoreClient();
  processManager = new CoreProcessManager();

  const sidebarProvider = new SidebarProvider(context.extensionUri, client, processManager);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(SidebarProvider.viewType, sidebarProvider)
  );

  // Core process commands
  context.subscriptions.push(
    vscode.commands.registerCommand('failureLab.startCore', () => processManager.start()),
    vscode.commands.registerCommand('failureLab.stopCore', () => processManager.stop()),
    vscode.commands.registerCommand('failureLab.restartCore', () => processManager.restart()),
    vscode.commands.registerCommand('failureLab.showCoreLogs', () => processManager.showLogs()),
  );

  // Chaos toggle
  context.subscriptions.push(
    vscode.commands.registerCommand('failureLab.toggle', async () => {
      try {
        const result = await client.toggle();
        vscode.window.showInformationMessage(
          `Failure Lab: chaos ${result.enabled ? 'ENABLED' : 'DISABLED'}`
        );
      } catch (err: any) {
        vscode.window.showErrorMessage(`Failure Lab: ${err.message}`);
      }
    })
  );

  // Export rules
  context.subscriptions.push(
    vscode.commands.registerCommand('failureLab.exportRules', async () => {
      try {
        const rules = await client.getRules();
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file('failure-lab-rules.json'),
          filters: { 'JSON': ['json'] },
        });
        if (uri) {
          await vscode.workspace.fs.writeFile(uri, Buffer.from(JSON.stringify(rules, null, 2)));
          vscode.window.showInformationMessage(`Exported ${rules.length} rules`);
        }
      } catch (err: any) {
        vscode.window.showErrorMessage(`Export failed: ${err.message}`);
      }
    })
  );

  // Import rules
  context.subscriptions.push(
    vscode.commands.registerCommand('failureLab.importRules', async () => {
      try {
        const uris = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { 'JSON': ['json'] },
        });
        if (uris && uris[0]) {
          const data = await vscode.workspace.fs.readFile(uris[0]);
          const rules = JSON.parse(Buffer.from(data).toString('utf-8'));
          let count = 0;
          for (const rule of rules) {
            await client.createRule(rule);
            count++;
          }
          vscode.window.showInformationMessage(`Imported ${count} rules`);
        }
      } catch (err: any) {
        vscode.window.showErrorMessage(`Import failed: ${err.message}`);
      }
    })
  );

  // Auto-start core if configured
  const autoStart = vscode.workspace.getConfiguration('failureLab').get<boolean>('autoStart', true);
  if (autoStart) {
    // Check if core is already running first
    client.health().then(ok => {
      if (!ok) {
        processManager.start();
      }
    });
  } else {
    client.health().then(ok => {
      if (!ok) {
        vscode.window.showWarningMessage(
          'Failure Lab core is not running.',
          'Start Core', 'Ignore'
        ).then(action => {
          if (action === 'Start Core') { processManager.start(); }
        });
      }
    });
  }
}

export function deactivate() {
  if (client) {
    client.stopPolling();
  }
  if (processManager) {
    processManager.dispose();
  }
}
