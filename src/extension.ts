import * as vscode from 'vscode';
import { decodeRttDump, decodeTextLog, looksBinary, RttReport } from './rtt';
import { rttHtml } from './webview';

async function analyze(uri: vscode.Uri): Promise<RttReport> {
  const bytes = await vscode.workspace.fs.readFile(uri);
  const d = new Uint8Array(bytes);
  if (looksBinary(d)) {
    const cfg = vscode.workspace.getConfiguration('rttmap');
    return decodeRttDump(d, parseInt(cfg.get<string>('ramBase', '0x20000000'), 16));
  }
  return decodeTextLog(Buffer.from(bytes).toString('utf8'));
}

class RttProvider implements vscode.CustomReadonlyEditorProvider {
  public static readonly viewType = 'rttmap.rttView';

  public openCustomDocument(
    uri: vscode.Uri,
    _openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken
  ): vscode.CustomDocument {
    return { uri, dispose: () => {} };
  }

  public async resolveCustomEditor(
    document: vscode.CustomDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    webviewPanel.webview.options = { enableScripts: true };
    webviewPanel.title = `${document.uri.fsPath.split(/[\\/]/).pop()} (RttMap)`;
    webviewPanel.webview.html = rttHtml(await analyze(document.uri));
  }
}

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(RttProvider.viewType, new RttProvider()),
    vscode.commands.registerCommand('rttmap.openDecoder', async () => {
      const picked = await vscode.window.showOpenDialog({
        filters: {
          'RTT captures': ['rtt', 'rttlog', 'log', 'txt', 'bin'],
          'All files': ['*'],
        },
        canSelectMany: false,
      });
      if (picked?.length) {
        await vscode.commands.executeCommand('vscode.openWith', picked[0], RttProvider.viewType);
      }
    }),
  );
}

export function deactivate() {}
