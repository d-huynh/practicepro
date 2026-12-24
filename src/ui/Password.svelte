<!-- Asks for a playlist's password. Closing the sheet cancels. -->
<script lang="ts">
  import { focusSoon } from './focus';
  let { code, open }: { code: string; open: (password: string, keep: boolean) => Promise<void> } = $props();
  let password = $state(''), keep = $state(false), error = $state(''), busy = $state(false), input: HTMLInputElement;
  async function run(e: SubmitEvent) {
    e.preventDefault(); if (!password) return input.focus();
    busy = true; error = '';
    try { await open(password, keep); }
    catch (x: any) { error = x.wrongKey ? tx('Wrong password. Check it with the person who gave you the code.') : x.message; busy = false; input.select(); }
  }
</script>
<p class="muted" style="margin:0">{tx('This playlist is protected with a password. Your director or section leader gives it to you with the code.')}</p>
<!-- A form, so the browser offers to save the password; the code is its user name. -->
<form class="pwform" novalidate onsubmit={run}><input type="text" name="username" value={code} tabindex="-1" autocomplete="username" aria-hidden="true" style="display:none">
  <div class="field"><label for="plPw">{tx('Password')}</label><input type="password" id="plPw" name="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" bind:this={input} bind:value={password} {@attach focusSoon}></div><p class="small" style="color:var(--danger);margin:0" role="alert">{error}</p>
  <label class="opt" for="plPwKeep" style="cursor:pointer"><div><b>{tx('Remember on this device')}</b><span class="muted">{tx('Otherwise the app asks again after you close it, before it checks for updates.')}</span></div><input type="checkbox" id="plPwKeep" bind:checked={keep}></label>
  <button class="btn primary" type="submit" disabled={busy}>{busy ? tx('Checking…') : tx('Open')}</button></form>
