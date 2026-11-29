// GizSmart <-> Gizmo admin web page.
// Keeps the Gizmo page open (in its own window), logs in if asked, reads the PC boxes every
// couple of seconds and replays the operator's recorded selling steps with real mouse clicks.
// The window itself is supplied by main.js through a small "adapter", so this file can be tested
// with a normal browser too.
const AGENT_V = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MSG = {
  tile: 'Click any PC box (one with a PC number in it).',
  free: 'Click a PC box that is FREE right now.',
  busy: 'Click a PC box that is IN USE right now (someone playing).',
  off: 'Click a PC box that is UNAVAILABLE right now (off, broken or offline).',
};

class GizmoWebDriver {
  constructor({ adapter, agentSource, getWeb, saveWeb, onState, known, log }) {
    Object.assign(this, { adapter, agentSource, getWeb, saveWeb, onState, known: known || (() => []), log: log || (() => {}) });
    this.state = { at: 0, ok: false, login: false, error: 'Not started', tiles: [], url: '' };
    this.busy = false; this.loginTries = 0; this.lastLogin = 0; this.loadError = '';
  }
  cfg() {
    const w = this.getWeb() || {}, l = w.learn || {};
    return { known: this.known(), group: l.group || '', examples: l.examples || {}, timerFormat: w.timerFormat || 'auto', timerMode: w.timerMode || 'left' };
  }
  async js(code) { return this.adapter.eval(code); }
  async ensureAgent() {
    const v = await this.js('window.__gz && window.__gz.v').catch(() => null);
    if (v !== AGENT_V) await this.js(this.agentSource);
  }
  async call(fn, ...args) {
    await this.ensureAgent();
    return this.js(`window.__gz.${fn}(${args.map((a) => JSON.stringify(a)).join(',')})`);
  }

  // ---- reading ----
  async tick() {
    if (this.busy || this.ticking) return this.state;
    this.ticking = true;
    try {
      const w = this.getWeb() || {};
      if (this.loadError) { this.push({ ok: false, error: this.loadError, tiles: [] }); return this.state; }
      const r = await this.call('read', this.cfg());
      if (r.login) {
        const can = w.user && w.pass && w.autoLogin !== false;
        if (can && Date.now() - this.lastLogin > 40000 && this.loginTries < 3) {
          this.lastLogin = Date.now(); this.loginTries++;
          await this.call('fillLogin', w.user, w.pass);
          this.push({ ok: false, login: true, error: 'Logging in to the Gizmo page...', tiles: [] });
        } else this.push({ ok: false, login: true, error: can && this.loginTries >= 3 ? 'The Gizmo page didn\'t accept the username and password. Check them, or log in yourself in the Gizmo window.' : 'The Gizmo page is asking for a login. Add the username and password here, or log in yourself in the Gizmo window.', tiles: [] });
      } else {
        this.loginTries = 0;
        const n = r.tiles.length;
        this.push({ ok: n > 0, login: false, tiles: r.tiles, url: r.url, title: r.title, error: n ? '' : 'Logged in, but no PC boxes found on this page. Open the page that shows the PCs (the map/grid view), or use "Show it which box is a PC".' });
      }
    } catch (e) {
      this.push({ ok: false, error: 'Can\'t read the Gizmo page: ' + (e && e.message || e), tiles: [] });
    } finally { this.ticking = false; }
    return this.state;
  }
  push(s) {
    this.state = { ...this.state, login: false, ...s, at: Date.now() };
    try { this.onState(this.state); } catch (e) {}
  }
  pageLoaded() { this.loadError = ''; }
  pageFailed(desc, url) { this.loadError = `Couldn't open ${url || 'the Gizmo page'} (${desc}). Check the address, and that this PC can reach the Gizmo server.`; this.push({ ok: false, error: this.loadError, tiles: [] }); }

  // ---- teaching ----
  async pick(kind) {
    if (this.picking) await this.call('stopPick').catch(() => {});
    this.picking = kind;
    try {
      await this.adapter.show(true);
      await this.call('startPick', MSG[kind] || MSG.tile);
      const until = Date.now() + 120000;
      while (Date.now() < until && this.picking === kind) {
        await sleep(300);
        const p = await this.call('pickResult').catch(() => ({ done: false }));
        if (p.done) {
          if (!p.result) return { ok: false, error: 'Cancelled' };
          const w = this.getWeb() || {}, learn = { group: '', examples: {}, ...(w.learn || {}) };
          learn.group = p.result.group;
          if (kind !== 'tile') { const ex = { ...(learn.examples || {}) }; ex[kind] = [...(ex[kind] || []), p.result.features].slice(-4); learn.examples = ex; }
          await this.saveWeb({ learn });
          this.tick();
          return { ok: true, pc: p.result.n, text: p.result.text, kind };
        }
      }
      await this.call('stopPick').catch(() => {});
      return { ok: false, error: 'No PC box was clicked in time.' };
    } finally { if (this.picking === kind) this.picking = null; }
  }
  async cancelPick() { this.picking = null; await this.call('stopPick').catch(() => {}); }

  // ---- recording ----
  async recStart(kind = 'sell') { await this.adapter.show(false); await this.call('startRec'); this.recording = true; this.recKind = kind === 'end' ? 'end' : 'sell'; return { ok: true }; }
  async recStop() {
    const steps = await this.call('stopRec'); this.recording = false;
    const kind = this.recKind || 'sell';
    let minutes = false;
    if (kind === 'sell') for (const s of steps) if (s.act === 'type' && /^\s*\d+([.,]\d+)?\s*$/.test(s.value || '') && !minutes) { s.param = 'minutes'; minutes = true; }
    return { ok: true, steps, kind };
  }
  async recCount() { return this.call('recording').catch(() => -1); }

  // ---- selling: replay the recorded steps for these PCs ----
  plan(flow, { pcs, minutes, name }, kind = 'sell') {
    if (!flow || !flow.length) throw new Error(`No ${kind === 'end' ? 'stop-session' : 'selling'} steps recorded yet. Record them on the Gizmo tab first.`);
    const i = flow.findIndex((s) => s.pc != null);
    if (i < 0) throw new Error('The recorded steps don\'t click a PC box. Record again, starting by clicking the PC.');
    let j = i; while (j + 1 < flow.length && flow[j + 1].pc != null) j++;
    const group = flow.slice(i, j + 1), out = [];
    const sel = pcs.map((pc, k) => ({ act: 'click', pc, ctrl: k > 0, label: `Pick PC ${pc}`, wait: k === 0 ? group[0].wait : 0 }));
    out.push(...flow.slice(0, i), ...sel);
    const rc = group.find((s) => s.act === 'right');
    if (rc) out.push({ act: 'right', pc: pcs[pcs.length - 1], label: `Right-click PC ${pcs[pcs.length - 1]}`, wait: rc.wait });
    for (const s of flow.slice(j + 1)) {
      const c = { ...s };
      if (c.pc != null) c.pc = pcs[0];
      if (c.act === 'type' && c.param === 'minutes') c.value = String(minutes);
      if (c.act === 'type' && c.param === 'name') c.value = String(name || '');
      out.push(c);
    }
    return out;
  }
  async findTarget(step, ms = 8000) {
    const until = Date.now() + ms;
    for (;;) {
      const loc = await this.call('locate', step.pc != null ? { pc: step.pc } : step.target, this.cfg()).catch(() => null);
      if (loc && !loc.disabled) return loc;
      if (Date.now() > until) return null;
      await sleep(250);
    }
  }
  static label(s) {
    if (s.label) return s.label;
    const t = s.target || {}, what = t.text || t.aria || t.title || t.placeholder || t.label || t.name || t.tag || 'item';
    return s.act === 'type' ? `Type into "${what}"` : s.act === 'key' ? `Press ${s.key}` : s.act === 'right' ? `Right-click "${what}"` : `Click "${what}"`;
  }
  sell(o) { return this.run('sell', o); }
  end(o) { return this.run('end', o); }
  async run(kind, { pcs, minutes, name }) {
    if (this.busy) return { ok: false, error: 'GizSmart is already working in the Gizmo window. Wait for it to finish.' };
    const w = this.getWeb() || {};
    pcs = [...new Set((pcs || []).map(Number).filter(Boolean))];
    if (!pcs.length) return { ok: false, error: 'No PCs given.' };
    let plan; try { plan = this.plan(kind === 'end' ? w.endFlow : w.flow, { pcs, minutes, name }, kind); } catch (e) { return { ok: false, error: e.message }; }
    const stopEarly = kind === 'end' ? w.endStopBeforeLast === true : w.stopBeforeLast !== false;
    const run = stopEarly ? plan.slice(0, -1) : plan;
    // pause between steps (Gizmo tab setting) and any extra wait set on a step
    const gap = Math.max(0, Math.min(10, +w.stepDelay || 0.5)) * 1000;
    this.busy = true;
    const done = [];
    try {
      await this.adapter.show(false);
      await sleep(300);
      if (await this.call('loginForm')) return { ok: false, error: 'The Gizmo page is on the login screen. Log in first.' };
      let lastRight = null;
      for (const [k, s] of run.entries()) {
        const what = GizmoWebDriver.label(s);
        if (+s.wait > 0) await sleep(Math.min(60, +s.wait) * 1000);
        if (s.act === 'key') { await this.adapter.key(s.key); done.push(what); lastRight = null; await sleep(Math.max(gap, 300)); continue; }
        let loc = await this.findTarget(s, k === 0 ? 4000 : lastRight ? 3000 : 8000);
        if (!loc && lastRight) { // the right-click menu didn't open: open it the other way and look again
          await this.call('ctxAt', lastRight.x, lastRight.y).catch(() => {});
          loc = await this.findTarget(s, 5000);
        }
        if (!loc) {
          await this.call('banner', `GizSmart stopped: couldn't find step ${k + 1} (${what}). Finish this sale by hand.`).catch(() => {});
          setTimeout(() => this.call('banner', '').catch(() => {}), 9000);
          return { ok: false, error: `Couldn't find step ${k + 1} on the Gizmo page: ${what}`, done };
        }
        if (s.act === 'type') {
          await this.adapter.click(loc.x, loc.y, {}); await sleep(120);
          await this.adapter.selectAll(); await this.adapter.insertText(String(s.value ?? ''));
          await sleep(150);
          const v = await this.call('focusValue').catch(() => null);
          if (v !== String(s.value ?? '')) await this.call('setValue', s.target, String(s.value ?? ''));
        } else {
          await this.adapter.click(loc.x, loc.y, { button: s.act === 'right' ? 'right' : 'left', ctrl: !!s.ctrl, shift: !!s.shift });
        }
        lastRight = s.act === 'right' ? { x: loc.x, y: loc.y } : null;
        done.push(what);
        await sleep(Math.max(gap, s.act === 'right' ? 550 : 250));
      }
      if (stopEarly) {
        const last = GizmoWebDriver.label(plan[plan.length - 1]);
        await this.adapter.show(false, true);
        await this.call('banner', `Check ${kind === 'end' ? 'it' : 'the sale'}, then press "${(plan[plan.length - 1].target || {}).text || last.replace(/^Click /, '')}" yourself.`).catch(() => {});
        setTimeout(() => this.call('banner', '').catch(() => {}), 12000);
        return { ok: true, waiting: true, done, last };
      }
      await sleep(2500); this.busy = false; await this.tick();
      const busyNow = pcs.filter((pc) => (this.state.tiles || []).some((t) => t.n === pc && t.state === 'busy'));
      if (kind === 'end') return { ok: true, done, confirmed: pcs.filter((p) => !busyNow.includes(p)), unconfirmed: busyNow };
      return { ok: true, done, confirmed: busyNow, unconfirmed: pcs.filter((p) => !busyNow.includes(p)) };
    } catch (e) {
      return { ok: false, error: e.message || String(e), done };
    } finally { this.busy = false; }
  }
  async snapshot() { return this.call('snapshot', this.cfg()); }
}
GizmoWebDriver.AGENT_V = AGENT_V;
module.exports = { GizmoWebDriver };
