/** Settings are shared by the workspace, host preferences and plugin details. */
export const settingsStyles = `
.sd-scroll:has(>.sd-settings){background:color-mix(in srgb,var(--sd-text) 2%,var(--sd-bg))}
.sd-settings{container:sdsettings / inline-size;width:100%;max-width:760px;margin:0 auto;padding:32px 24px 40px;display:flex;flex-direction:column;gap:16px}
.sd-settings h2{margin:0;font-size:15px;font-weight:600;line-height:1.45}
.sd-settings-card{min-width:0;border:1px solid var(--sd-line);border-radius:18px;background:var(--sd-bg);box-shadow:0 2px 5px #10182803,0 8px 26px #10182804}
.sd-settings .ai4s-shared-account{position:relative;margin:0;padding:26px 26px 22px;border:0;border-radius:18px;background:linear-gradient(120deg,var(--sd-fill),transparent 75%);font-size:13px;line-height:1.6}
.sd-settings .ai4s-shared-account h2{margin:0 0 16px;font-size:12px;font-weight:500;color:var(--sd-muted)}
.sd-settings .ai4s-account-row{gap:14px;min-height:32px}
.sd-settings .ai4s-account-row>strong{min-width:0;font-size:20px;font-weight:550;line-height:1.4;letter-spacing:-.3px;overflow-wrap:anywhere}
.sd-settings .ai4s-shared-account p{margin:8px 0 0;color:var(--sd-muted);opacity:1;font-size:12px;line-height:1.65}
.sd-settings .ai4s-shared-account [role=alert]{color:var(--sd-danger)}
.sd-settings .ai4s-account-actions{gap:8px;margin-top:20px}
.sd-settings .ai4s-shared-account button,.sd-settings .ai4s-shared-account a{display:inline-flex;justify-content:center;align-items:center;min-height:34px;padding:5px 12px;font-size:12px;line-height:20px;border:1px solid var(--sd-line);border-radius:9px;background:var(--sd-bg);transition:background .15s,border-color .15s,color .15s}
.sd-settings .ai4s-shared-account button:hover:not(:disabled),.sd-settings .ai4s-shared-account a:hover{background:var(--sd-fill);border-color:color-mix(in srgb,var(--sd-text) 22%,var(--sd-line))}
.sd-settings .ai4s-shared-account .ai4s-account-primary{background:var(--sd-text);color:var(--sd-bg);border-color:transparent;padding-inline:16px}
.sd-settings .ai4s-shared-account .ai4s-account-primary:hover:not(:disabled){background:color-mix(in srgb,var(--sd-text) 86%,var(--sd-bg))}
.sd-settings .ai4s-account-actions>button:last-child{color:var(--sd-muted);border-color:transparent;background:transparent}
.sd-settings .ai4s-account-actions>button:last-child:hover:not(:disabled){color:var(--sd-danger);background:color-mix(in srgb,var(--sd-danger) 7%,var(--sd-bg))}
.sd-settings-heading,.sd-key-heading,.sd-key-status,.sd-settings-actions{display:flex;align-items:center}
.sd-settings-actions{flex-wrap:wrap;gap:8px;margin-top:14px}
.sd-settings-connection{justify-content:space-between;gap:12px;margin:0;padding:12px 26px;border-top:1px solid var(--sd-line)}
.sd-settings-connection>span{display:inline-flex;align-items:center;gap:8px;color:var(--sd-muted);font-size:12px}
.sd-settings-connection .sd-button{height:30px;padding:0 10px;font-size:12px;background:transparent;border-color:transparent;color:var(--sd-muted)}
.sd-settings-card-heading{display:flex;align-items:center;gap:10px;padding:19px 24px 15px}
.sd-settings-glyph{display:inline-flex;align-items:center;justify-content:center;flex:none;width:30px;height:30px;border:1px solid var(--sd-line);border-radius:9px;background:var(--sd-fill);color:var(--sd-muted)}
.sd-settings-row{display:flex;align-items:center;justify-content:space-between;gap:20px;min-height:68px;margin:0 24px;padding:16px 0;font-size:13px}
.sd-settings-row+.sd-settings-row{border-top:1px solid var(--sd-line)}
.sd-settings-row:last-child{padding-bottom:22px}
.sd-settings-row small{display:block;color:var(--sd-muted);font-size:11.5px;line-height:1.6;margin-top:3px}
.sd-settings-select{position:relative;display:inline-flex;flex:none;align-items:center}
.sd-settings-select select{appearance:none;min-width:94px;height:36px;padding:0 34px 0 14px;border:1px solid var(--sd-line);border-radius:10px;background:var(--sd-fill);cursor:pointer;font-size:13px}
.sd-settings-select>svg{position:absolute;right:12px;pointer-events:none;color:var(--sd-muted)}
.sd-settings-switch{appearance:none;flex:none;display:inline-flex;align-items:center;width:38px;height:23px;margin:0;padding:3px;border:1px solid var(--sd-line);border-radius:99px;background:var(--sd-fill-strong);cursor:pointer;transition:background .18s,border-color .18s}
.sd-settings-switch::before{content:"";width:15px;height:15px;border-radius:50%;background:var(--sd-muted);box-shadow:0 1px 2px #0001;transition:transform .18s,background .18s}
.sd-settings-switch:checked{border-color:var(--sd-text);background:var(--sd-text)}
.sd-settings-switch:checked::before{transform:translateX(15px);background:var(--sd-bg)}
.sd-settings-switch:disabled,.sd-settings-select select:disabled{opacity:.45;cursor:default}
.sd-settings-advanced>summary{display:flex;align-items:center;gap:10px;list-style:none;cursor:pointer;padding:18px 24px;font-size:14px;font-weight:500;border-radius:18px;transition:background .15s}
.sd-settings-advanced>summary:hover{background:var(--sd-fill)}
.sd-settings-advanced>summary>span:nth-child(2){display:flex;align-items:baseline;flex:1;flex-wrap:wrap;gap:8px}
.sd-settings-advanced>summary small{color:var(--sd-muted);font-size:12px;font-weight:400}
.sd-settings-advanced>summary>svg{color:var(--sd-muted);flex:none;transition:transform .18s}
.sd-settings-advanced[open]>summary>svg{transform:rotate(180deg)}
.sd-settings-advanced fieldset{min-width:0;border:0;border-top:1px solid var(--sd-line);margin:0 24px;padding:20px 0 24px}
.sd-settings-advanced fieldset:disabled .sd-key-row{opacity:.55}
.sd-settings-heading{flex-wrap:wrap;justify-content:space-between;gap:10px 16px}
.sd-key-heading{flex:1 1 155px;flex-direction:column;align-items:flex-start;gap:5px}
.sd-settings-heading h2{font-size:13px}
.sd-settings-heading .sd-button-primary{height:32px;padding:0 12px;font-size:12px}
.sd-key-status{gap:2px;color:var(--sd-muted);font-size:11.5px;max-width:100%}
.sd-key-status>span{display:inline-flex;align-items:center;gap:6px;min-width:0;overflow-wrap:anywhere}
.sd-key-status .sd-icon-button{width:24px;height:24px}
.sd-status-dot{width:6px;height:6px;flex:none;border-radius:50%;background:var(--sd-muted)}
.sd-status-dot[data-ready=true]{background:#2fa37a}
.sd-key-row{display:flex;gap:8px;margin:14px 0 0}
.sd-key-row input{flex:1;min-width:0;height:38px;padding:0 12px;border:1px solid var(--sd-line);border-radius:10px;background:var(--sd-fill)}
.sd-key-row .sd-button{height:38px;padding:0 16px}
.sd-settings-note,.sd-settings-footer p{margin:10px 0 0;color:var(--sd-muted);font-size:12px;line-height:1.7}
.sd-settings .sd-alert{margin:0;padding:12px 16px;font-size:13px}
.sd-settings-footer{display:flex;align-items:baseline;justify-content:space-between;gap:16px;padding:2px 4px 0;color:var(--sd-muted);font-size:11.5px}
.sd-settings-footer summary{display:flex;align-items:center;gap:6px;width:fit-content;list-style:none;cursor:pointer}
.sd-settings summary::-webkit-details-marker{display:none}
.sd-settings-footer summary:hover{color:var(--sd-text)}
.sd-settings-footer details[open] summary>svg{transform:rotate(180deg)}
.sd-settings-footer>span{white-space:nowrap;font-variant-numeric:tabular-nums}
@container sdsettings (max-width:440px){
  .sd-settings .ai4s-shared-account{padding:20px 18px}.sd-settings .ai4s-account-row>strong{font-size:18px}
  .sd-settings-connection{padding:11px 18px}.sd-settings-card-heading{padding:16px 18px 10px}
  .sd-settings-row{margin-inline:18px}.sd-settings-advanced>summary{padding:16px 18px}
  .sd-settings-advanced fieldset{margin-inline:18px}.sd-settings .ai4s-account-actions{gap:6px}
  .sd-settings .ai4s-account-actions>*{flex:1 1 calc(50% - 6px)}
}
@media(max-width:480px){.sd-settings{padding:18px 12px 28px;gap:12px}}
@media(prefers-reduced-motion:reduce){.sd-settings *,.sd-settings *::before{transition:none!important}}
@media(forced-colors:active){.sd-settings-switch{appearance:auto}.sd-settings-switch::before{display:none}}
`
