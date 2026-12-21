export const ASSISTANT_OVERLAY_WIDTH = 760

/** Collapse the slot, not its contents: text and composer keep their width. */
export const assistantMotionStyles = `
.sd-workspace-body{position:relative;container:sdworkspace / inline-size;--sd-assistant-width:clamp(320px,30cqw,400px);--sd-dock-duration:320ms;--sd-dock-ease:cubic-bezier(.22,.8,.25,1)}
.sd-workspace-assistant{position:relative;z-index:26;flex:0 0 var(--sd-assistant-width);min-width:0;max-width:none;min-height:0;border:0;background:transparent;overflow:hidden;visibility:visible;transition:flex-basis var(--sd-dock-duration) var(--sd-dock-ease),visibility 0s}
.sd-workspace-assistant>.sd-assistant{flex:none;width:var(--sd-assistant-width);height:100%;min-height:0;overflow:hidden;border-left:1px solid var(--sd-line);background:color-mix(in srgb,var(--sd-bg) 94%,transparent);opacity:1;transform:translateX(0);transition:transform var(--sd-dock-duration) var(--sd-dock-ease),opacity 180ms ease}
.sd-workspace-assistant[data-open=false]{flex-basis:0;visibility:hidden;pointer-events:none;transition:flex-basis var(--sd-dock-duration) var(--sd-dock-ease),visibility 0s var(--sd-dock-duration)}
.sd-workspace-assistant[data-open=false]>.sd-assistant{opacity:0;transform:translateX(24px)}
/* Reserve the final slot on first mount so the canvas measures its actual viewport. */
@starting-style{
  .sd-workspace-assistant[data-open=true]>.sd-assistant{opacity:0;transform:translateX(24px)}
}
@container sdworkspace (max-width:${ASSISTANT_OVERLAY_WIDTH}px){
  .sd-workspace-assistant{position:absolute;z-index:34;right:8px;top:8px;bottom:8px;width:min(340px,calc(100% - 16px));border-radius:18px;box-shadow:var(--sd-shadow-lg);opacity:1;transform:translateX(0);transition:transform var(--sd-dock-duration) var(--sd-dock-ease),opacity 180ms ease,visibility 0s}
  .sd-workspace-assistant>.sd-assistant{width:100%;border:0;background:var(--sd-bg);transition:none;transform:none}
  .sd-workspace-assistant[data-open=false]{opacity:0;transform:translateX(calc(100% + 8px));transition:transform var(--sd-dock-duration) var(--sd-dock-ease),opacity 180ms ease,visibility 0s var(--sd-dock-duration)}
  .sd-workspace-assistant[data-open=false]>.sd-assistant{opacity:1;transform:none}
  @starting-style{
    .sd-workspace-assistant[data-open=true]{opacity:0;transform:translateX(calc(100% + 8px))}
    .sd-workspace-assistant[data-open=true]>.sd-assistant{opacity:1;transform:none}
  }
}
@media(prefers-reduced-motion:reduce){.sd-workspace-assistant,.sd-workspace-assistant>.sd-assistant{transition:none!important}}
`
