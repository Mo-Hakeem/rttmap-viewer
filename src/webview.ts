import { RttReport } from './rtt';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function rttHtml(report: RttReport): string {
  const lvlColor = { info: 'var(--vscode-foreground)', warn: 'var(--vscode-editorWarning-foreground,#cca700)', error: 'var(--vscode-errorForeground)', milestone: 'var(--vscode-charts-blue,#3794ff)' };
  const warnings = report.warnings.map((w) => `<div class="warn-banner">⚠ ${esc(w)}</div>`).join('');

  const tabs = report.channels.map((c, i) =>
    `<button class="tab${i === 0 ? ' active' : ''}" data-ch="${i}">${esc(c.name)} <span class="dim">${c.data.split('\n').filter(Boolean).length} lines</span></button>`).join('');

  const panes = report.channels.map((c, i) => {
    const lines = c.data.split(/\r?\n/).filter((l) => l.trim());
    const shown = lines.slice(-2000);
    return `<div class="pane${i === 0 ? ' active' : ''}" data-ch="${i}"><pre>${shown.map((l) => esc(l)).join('\n') || '<span class="dim">(empty)</span>'}</pre></div>`;
  }).join('');

  const events = report.events.map((e) =>
    `<tr><td class="mono">${esc(e.channel)}</td>
     <td><span class="badge" style="color:${lvlColor[e.level]}">${e.tag ?? e.level.toUpperCase()}</span></td>
     <td class="mono">${esc(e.line)}</td></tr>`).join('');

  const chMeta = report.channels.map((c) =>
    `<tr><td class="mono">${esc(c.name)}</td><td class="mono">#${c.index}</td>
     <td class="mono">${c.bufferSize || '—'}</td>
     <td class="mono">wr=0x${(c.wrOff >>> 0).toString(16)} rd=0x${(c.rdOff >>> 0).toString(16)}</td>
     <td class="mono">${c.flags}</td></tr>`).join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>
 body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:12px;background:var(--vscode-editor-background);margin:0}
 h1{font-size:16px} h2{font-size:13px;margin-top:16px;color:var(--vscode-sideBarSectionHeader-foreground)}
 .dim{opacity:.55;font-size:10px}
 .tabs{display:flex;gap:4px;flex-wrap:wrap;margin:10px 0}
 .tab{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);border:none;border-radius:4px;padding:5px 12px;cursor:pointer;font-size:12px}
 .tab.active{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}
 .pane{display:none;max-height:50vh;overflow:auto;border:1px solid var(--vscode-panel-border);border-radius:4px}
 .pane.active{display:block}
 .pane pre{font-family:var(--vscode-editor-font-family,monospace);font-size:11px;padding:8px;margin:0;white-space:pre-wrap;word-break:break-all}
 table{border-collapse:collapse;width:100%;font-size:12px;margin-top:6px}
 th,td{border:1px solid var(--vscode-panel-border);padding:3px 8px;text-align:left;vertical-align:top}
 th{background:var(--vscode-sideBar-background)}
 .mono{font-family:var(--vscode-editor-font-family,monospace);font-size:11px}
 .badge{font-size:10px;font-weight:600;letter-spacing:.5px}
 .warn-banner{background:var(--vscode-inputValidation-warningBackground);border:1px solid var(--vscode-inputValidation-warningBorder);padding:6px 10px;border-radius:4px;margin:8px 0;font-size:12px}
</style></head><body>
<h1>RttMap — RTT Telemetry <span class="dim">${report.mode === 'ram' ? 'RAM dump @0x' + (report.baseAddress ?? 0).toString(16) : 'text log'}</span></h1>
${warnings}

<div class="tabs">${tabs}</div>
${panes}

<h2>Events &amp; milestones (${report.events.length})</h2>
<table><tr><th>Channel</th><th>Tag</th><th>Line</th></tr>${events || '<tr><td colspan="3" class="dim">no tagged events</td></tr>'}</table>

<h2>Channels</h2>
<table><tr><th>Name</th><th>Idx</th><th>Buf size</th><th>Offsets</th><th>Flags</th></tr>${chMeta}</table>

<script>
document.querySelectorAll('.tab').forEach(function(b){
  b.addEventListener('click',function(){
    var i=b.getAttribute('data-ch');
    document.querySelectorAll('.tab').forEach(function(x){x.classList.remove('active')});
    document.querySelectorAll('.pane').forEach(function(x){x.classList.remove('active')});
    b.classList.add('active');
    document.querySelector('.pane[data-ch="'+i+'"]').classList.add('active');
  });
});
</script>
</body></html>`;
}
