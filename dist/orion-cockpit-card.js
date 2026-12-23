/* Orion cockpit card — a "control room" home dashboard in one card.
 * Plain web component, no dependencies. Use it in a `panel` view:
 *   type: custom:orion-cockpit-card
 * See examples/orion-cockpit-card.yaml for the options.
 */
const C = { cyan: '#5fe3e3', teal: '#3ddcae', amber: '#f5b335', blue: '#4cc2ff', violet: '#c49bff', green: '#8ef0a0', red: '#ff6b7a' };
const WEATHER = {
  'clear-night': ['mdi:weather-night', 'Αίθριος'], cloudy: ['mdi:weather-cloudy', 'Συννεφιά'], fog: ['mdi:weather-fog', 'Ομίχλη'],
  hail: ['mdi:weather-hail', 'Χαλάζι'], lightning: ['mdi:weather-lightning', 'Αστραπές'], 'lightning-rainy': ['mdi:weather-lightning-rainy', 'Καταιγίδα'],
  partlycloudy: ['mdi:weather-partly-cloudy', 'Λίγα σύννεφα'], pouring: ['mdi:weather-pouring', 'Δυνατή βροχή'], rainy: ['mdi:weather-rainy', 'Βροχή'],
  snowy: ['mdi:weather-snowy', 'Χιόνι'], 'snowy-rainy': ['mdi:weather-snowy-rainy', 'Χιονόνερο'], sunny: ['mdi:weather-sunny', 'Ηλιοφάνεια'],
  windy: ['mdi:weather-windy', 'Άνεμος'], 'windy-variant': ['mdi:weather-windy-variant', 'Άνεμος'], exceptional: ['mdi:alert', 'Έκτακτο'],
};
const STATES = {
  on: 'Ενεργό', off: 'Σβηστό', home: 'Σπίτι', not_home: 'Εκτός', unavailable: 'Μη διαθέσιμο', unknown: 'Άγνωστο',
  ready: 'Έτοιμο', running: 'Σε λειτουργία', idle: 'Αναμονή', printing: 'Εκτυπώνει', pause: 'Παύση', paused: 'Παύση',
  finish: 'Ολοκληρώθηκε', failed: 'Απέτυχε', prepare: 'Προετοιμασία', offline: 'Εκτός σύνδεσης',
};
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icon = (name, color, size = 24) => `<ha-icon icon="${esc(name)}" style="--mdc-icon-size:${size}px;color:${color}"></ha-icon>`;
const orionLine = (t) => { const i = String(t).indexOf(': '); return i > 0 ? `<i class="sn">${esc(t.slice(0, i + 2))}</i>${esc(t.slice(i + 2))}` : esc(t); };
const bad = (s) => !s || s.state === 'unavailable' || s.state === 'unknown';
/* Everything sizes itself by the room it actually has, not by the kind of device:
   a page under 560 px is 'phone', under 1250 px 'compact' (tablets), else 'normal'.
   A theme can force one with orion-density: phone | compact | normal. */
const orionVar = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
const orionModeFor = (w) => {
  const m = w < 560 ? 'phone' : w < 1250 ? 'compact' : 'normal';
  const d = orionVar('--orion-density');
  if (d === 'phone' || d === 'normal') return d;
  return d === 'compact' && m === 'normal' ? 'compact' : m;
};
const orionMode = () => orionModeFor(window.innerWidth);

class OrionCockpitCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._hours = null;
    this.shadowRoot.addEventListener('click', (e) => this._click(e));
    this.shadowRoot.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this._click(e); }
    });
  }

  setConfig(config) {
    if (!config) throw new Error('orion-cockpit-card: missing configuration');
    this._config = { persons: [], stats: [], tabs: [], devices: [], energy: {}, flow: {}, printer: {}, power: {}, ...config };
    this._sig = null;
  }

  getCardSize() { return 16; }

  set hass(hass) {
    this._hass = hass;
    if (!this._mode) this._setMode(orionMode());
    if (this._pop) this._fillPop();
    const sig = this._watched().map((id) => { const s = hass.states[id]; return s ? `${s.state}|${s.last_updated}` : '-'; }).join(';');
    if (sig !== this._sig) { this._sig = sig; this._render(); }
    if (!this._hoursAt || Date.now() - this._hoursAt > 300000) this._loadHours();
  }

  _setMode(m) {
    this._mode = m;
    this.toggleAttribute('compact', m !== 'normal');
    this.toggleAttribute('phone', m === 'phone');
  }

  /* called with the card's own width; the single-panel cards below refine it */
  _resized() { this._setMode(orionMode()); }

  connectedCallback() {
    this._ro = new ResizeObserver((es) => { const w = es[es.length - 1].contentRect.width; if (w > 0) this._resized(w); });
    this._ro.observe(this);
    this._timer = setInterval(() => {
      const el = this.shadowRoot.querySelector('.when');
      if (el) el.innerHTML = this._when();
    }, 15000);
  }

  disconnectedCallback() { clearInterval(this._timer); if (this._ro) this._ro.disconnect(); }

  _watched() {
    const ids = new Set();
    const walk = (v) => {
      if (typeof v === 'string') { if (/^[a-z_]+\.[a-z0-9_]+$/.test(v)) ids.add(v); }
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(this._config);
    return [...ids];
  }

  /* ---------- helpers ---------- */
  _s(id) { return id ? this._hass.states[id] : undefined; }

  _num(id) {
    const s = this._s(id);
    const n = s ? parseFloat(s.state) : NaN;
    return Number.isFinite(n) ? n : null;
  }

  _fmt(n, digits = 0) {
    return n === null ? '—' : n.toLocaleString('el-GR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  }

  _val(id, digits = 1) {
    const s = this._s(id);
    if (bad(s)) return '—';
    const n = parseFloat(s.state);
    const unit = s.attributes.unit_of_measurement || '';
    return Number.isFinite(n) ? `${this._fmt(n, digits)}${unit ? ' ' + unit : ''}` : this._text(id);
  }

  _text(id) {
    const s = this._s(id);
    if (!s) return 'Δεν βρέθηκε';
    return STATES[String(s.state).toLowerCase()] || s.state;
  }

  _name(id, fallback) { return fallback || this._s(id)?.attributes.friendly_name || id; }

  _when() {
    const now = new Date();
    const day = now.toLocaleDateString('el-GR', { weekday: 'long', day: 'numeric', month: 'long' });
    const time = now.toLocaleTimeString('el-GR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return `${esc(day.charAt(0).toUpperCase() + day.slice(1))}<br>${now.getFullYear()} · <b>${time}</b>`;
  }

  async _loadHours() {
    const ids = this._config.power.entities || [];
    if (!ids.length || !this._hass.callWS) return;
    this._hoursAt = Date.now();
    const start = new Date(Date.now() - 23 * 3600000);
    start.setMinutes(0, 0, 0);
    try {
      const res = await this._hass.callWS({
        type: 'recorder/statistics_during_period', start_time: start.toISOString(),
        statistic_ids: ids, period: 'hour', types: ['mean'],
      });
      const hours = Array.from({ length: 24 }, () => 0);
      Object.values(res || {}).forEach((rows) => rows.forEach((r) => {
        const i = Math.floor((new Date(r.start).getTime() - start.getTime()) / 3600000);
        if (i >= 0 && i < 24) hours[i] += r.mean || 0;
      }));
      this._hours = hours;
    } catch (e) {
      this._hours = null;
    }
    this._render();
  }

  _openPop(dev, power, only, title, cards) {
    this._closePop();
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;z-index:9999';
    const root = host.attachShadow({ mode: 'open' });
    root.addEventListener('click', (e) => {
      const el = e.composedPath().find((n) => n.dataset && (n.dataset.close || n.dataset.ent || n.dataset.tog || n.dataset.nav));
      if (!el) return;
      if (el.dataset.close) {
        if (el.dataset.close === 'x' || e.target === el) this._closePop();
        return;
      }
      if (el.dataset.tog) {
        this._hass.callService('homeassistant', 'toggle', { entity_id: el.dataset.tog });
        return;
      }
      this._closePop();
      if (el.dataset.nav) {
        history.pushState(null, '', el.dataset.nav);
        window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
        return;
      }
      this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: el.dataset.ent }, bubbles: true, composed: true }));
    });
    ['hass-more-info', 'hass-action', 'll-custom', 'hass-notification', 'show-dialog'].forEach((t) => host.addEventListener(t, (e) => {
      if (e.target === this) return;
      e.stopPropagation();
      if (t === 'hass-more-info' || t === 'show-dialog') this._closePop();
      this.dispatchEvent(new CustomEvent(t, { detail: e.detail, bubbles: true, composed: true }));
    }));
    this._popKey = (e) => { if (e.key === 'Escape') this._closePop(); };
    window.addEventListener('keydown', this._popKey);
    document.body.appendChild(host);
    this._pop = { host, root, dev: dev || '', power: power || '', only: !!only, title: title || '', sig: null, cards: Array.isArray(cards) && cards.length ? cards : null, els: [] };
    this._fillPop();
  }

  _closePop() {
    if (!this._pop) return;
    this._pop.host.remove();
    window.removeEventListener('keydown', this._popKey);
    this._pop = null;
  }

  async _mountPopCards(p) {
    const helpers = window.loadCardHelpers ? await window.loadCardHelpers() : null;
    const box = p.root.querySelector('.cards');
    for (const cfg of p.cards) {
      let el;
      try {
        el = helpers ? helpers.createCardElement(cfg) : document.createElement(String(cfg.type || '').replace(/^custom:/, ''));
        if (!helpers && el.setConfig) el.setConfig(cfg);
      } catch (e) { continue; }
      el.hass = this._hass;
      if (this._pop !== p) return;
      p.els.push(el);
      box.appendChild(el);
    }
  }

  _fillPop() {
    const p = this._pop;
    const h = this._hass;
    if (!p || !h) return;
    const devName = (id) => { const d = (h.devices || {})[id] || {}; return [d.name_by_user, d.name].filter(Boolean); };
    const of = (id) => Object.entries(h.entities || {}).filter(([eid, e]) => id && e.device_id === id && !e.hidden && h.states[eid]).map(([eid, e]) => ({ ...e, entity_id: eid }));
    const PK = ['current_consumption', 'consumption_today', 'consumption_this_month', 'voltage', 'current'];
    const PN = { current_consumption: 'Ισχύς τώρα', consumption_today: 'Κατανάλωση σήμερα', consumption_this_month: 'Κατανάλωση μήνα', voltage: 'Τάση', current: 'Ρεύμα' };
    const PC = ['power', 'energy', 'voltage', 'current'];
    const pkey = (e) => { const i = PK.indexOf(e.translation_key); return i >= 0 ? i : PK.length + PC.indexOf(h.states[e.entity_id].attributes.device_class); };
    const main = p.only ? [] : of(p.dev);
    const pow = of(p.power).filter((e) => e.entity_id.startsWith('sensor.') && (PK.includes(e.translation_key) || PC.includes(h.states[e.entity_id].attributes.device_class))).sort((a, b) => pkey(a) - pkey(b));
    const title = devName(p.dev)[0] || p.title || devName(p.power)[0] || '';
    p.els.forEach((c) => { c.hass = h; });
    const sig = [...main, ...pow].map((e) => `${e.entity_id}:${h.states[e.entity_id].state}`).join('|');
    if (sig === p.sig && p.built) return;
    p.sig = sig;
    main.sort((a, b) => (a.entity_category ? 1 : 0) - (b.entity_category ? 1 : 0) || a.entity_id.localeCompare(b.entity_id));
    const TOG = ['switch', 'light', 'fan', 'input_boolean', 'siren'];
    const ON = ['on', 'open', 'home', 'playing', 'active', 'running'];
    const row = (e, names, powRow) => {
      const s = h.states[e.entity_id];
      const dom = e.entity_id.split('.')[0];
      let name = (powRow && PN[e.translation_key]) || s.attributes.friendly_name || e.entity_id;
      if (!(powRow && PN[e.translation_key])) names.forEach((t) => { const i = name.indexOf(t); if (i >= 0 && name.length > i + t.length) name = name.slice(i + t.length).trim(); });
      const txt = h.formatEntityState ? h.formatEntityState(s) : s.state;
      const on = ON.includes(s.state);
      const tog = !powRow && TOG.includes(dom) && !bad(s) ? `<button class="tog${on ? ' on' : ''}" data-tog="${esc(e.entity_id)}" aria-label="${esc(name)}"><i></i></button>` : `<b class="${on || (powRow && parseFloat(s.state) > 0) ? 'on' : ''}">${esc(txt)}</b>`;
      return `<div class="row${e.entity_category && !powRow ? ' diag' : ''}" tabindex="0" data-ent="${esc(e.entity_id)}"><ha-state-icon data-sid="${esc(e.entity_id)}" class="${on ? 'on' : ''}"></ha-state-icon><span>${esc(name.charAt(0).toUpperCase() + name.slice(1))}</span>${tog}</div>`;
    };
    const rows = main.map((e) => row(e, devName(p.dev), false)).join('')
      + (pow.length ? `${main.length ? '<div class="sec">⚡ Κατανάλωση (πρίζα)</div>' : ''}${pow.map((e) => row(e, devName(p.power), true)).join('')}` : '');
    const links = [p.dev && !p.only ? [p.dev, 'Όλες οι ρυθμίσεις της συσκευής →'] : null, p.power ? [p.power, p.dev && !p.only ? 'Ρυθμίσεις πρίζας →' : 'Όλες οι ρυθμίσεις της πρίζας →'] : null].filter(Boolean);
    if (!p.built) {
      p.built = true;
      p.root.innerHTML = `<style>
.bg{position:fixed;inset:0;background:rgba(5,10,20,.62);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;font-family:var(--ha-font-family-body,Roboto,sans-serif)}
.pan{width:min(460px,92vw);max-height:82vh;overflow:auto;background:linear-gradient(160deg,#1d2a40,#141d2e);border:1px solid rgba(95,227,227,.45);border-radius:20px;box-shadow:0 0 28px rgba(95,227,227,.28),0 18px 50px rgba(0,0,0,.55);padding:18px 18px 12px;color:#dbe7f5}
.hd{display:flex;align-items:center;gap:10px;margin:0 2px 12px}
.hd h3{flex:1;margin:0;font-size:17px;letter-spacing:.04em;color:#fff;text-shadow:0 0 12px rgba(95,227,227,.5)}
.x{background:none;border:1px solid #33465f;border-radius:50%;width:32px;height:32px;color:#93a9c4;font-size:18px;cursor:pointer}
.row{display:grid;grid-template-columns:28px 1fr auto;align-items:center;gap:12px;padding:10px 12px;margin:6px 0;border-radius:12px;background:#121b2b;border:1px solid #24344d;cursor:pointer;transition:border-color .2s,box-shadow .2s}
.row:hover,.row:focus-visible{border-color:#5fe3e3;box-shadow:0 0 12px rgba(95,227,227,.25);outline:none}
.row.diag{opacity:.7}
.row span{font-size:14px}
.row b{font-size:14px;color:#9fb2c9;white-space:nowrap}
.row b.on{color:#5fe3e3}
ha-state-icon{color:#7f91aa;--mdc-icon-size:22px}
ha-state-icon.on{color:#5fe3e3;filter:drop-shadow(0 0 4px #5fe3e3)}
.tog{width:44px;height:24px;border-radius:12px;border:1px solid #3c5870;background:#0c1626;position:relative;cursor:pointer;padding:0}
.tog i{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#7f91aa;transition:left .2s,background .2s}
.tog.on{border-color:#5fe3e3;box-shadow:0 0 10px rgba(95,227,227,.45)}
.tog.on i{left:23px;background:#5fe3e3}
.ft{display:block;width:100%;margin-top:10px;padding:10px;border-radius:12px;border:1px dashed #33465f;background:none;color:#93a9c4;font-size:13px;cursor:pointer}
.ft:hover{color:#fff;border-color:#5fe3e3}
.sec{margin:14px 4px 4px;font-size:12px;font-weight:800;letter-spacing:.08em;color:#f5b335;text-transform:uppercase}
.pan.wide{width:min(660px,94vw)}
.cards{display:flex;flex-direction:column;gap:12px;margin:0 0 10px}
.cards:empty{display:none}
details summary{cursor:pointer;padding:10px 12px;border-radius:12px;border:1px solid #24344d;background:#121b2b;color:#93a9c4;font-size:13px;font-weight:700;list-style:none}
details summary::before{content:'▸ ';color:#5fe3e3}
details[open] summary::before{content:'▾ '}
</style><div class="bg" data-close="bg"><div class="pan${p.cards ? ' wide' : ''}" role="dialog"><div class="hd"><h3></h3><button class="x" data-close="x" aria-label="Κλείσιμο">✕</button></div><div class="cards"></div><div class="body"></div></div></div>`;
      if (p.cards) this._mountPopCards(p);
    }
    p.root.querySelector('.pan').setAttribute('aria-label', title);
    p.root.querySelector('.hd h3').textContent = title;
    const wasOpen = !!p.root.querySelector('.body details[open]');
    const list = p.cards && rows ? `<details${wasOpen ? ' open' : ''}><summary>Όλα τα στοιχεία της συσκευής (${main.length + pow.length})</summary>${rows}</details>` : rows;
    p.root.querySelector('.body').innerHTML = `${list || (p.cards ? '' : '<p>Δεν βρέθηκαν στοιχεία.</p>')}${links.map(([id, t]) => `<button class="ft" data-nav="/config/devices/device/${esc(id)}">${t}</button>`).join('')}`;
    p.root.querySelectorAll('ha-state-icon').forEach((el) => {
      el.hass = h;
      el.stateObj = h.states[el.dataset.sid];
    });
  }

  _click(e) {
    const el = e.composedPath().find((n) => n.dataset && (n.dataset.entity || n.dataset.path || n.dataset.popup));
    if (!el) return;
    const { entity, path, toggle, popup } = el.dataset;
    if (popup) {
      this._openPop(el.dataset.dev, el.dataset.power, el.dataset.only === '1', el.dataset.title, el.dataset.cards ? this._config.printer?.popup_cards : null);
    } else if (path) {
      history.pushState(null, '', path);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
    } else if (toggle) {
      this._hass.callService('homeassistant', 'toggle', { entity_id: entity });
    } else {
      this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: entity }, bubbles: true, composed: true }));
    }
  }

  /* ---------- sections ---------- */
  _welcome() {
    const w = this._s(this._config.weather);
    const [wi, wt] = WEATHER[w?.state] || ['mdi:weather-cloudy', w ? w.state : ''];
    const t = w?.attributes.temperature;
    return `<div class="box welcome" tabindex="0" data-entity="${esc(this._config.weather)}">
      <div class="hello">🏠 ${esc(this._config.title || 'ΚΑΛΩΣ ΗΡΘΕΣ')}</div>
      <div class="when">${this._when()}</div>
      <div class="wx">${icon(wi, '#e8f1fb', 22)}<b>${t === undefined ? '—' : this._fmt(t, 1) + ' °C'}</b> · ${esc(wt)}</div>
    </div>`;
  }

  _persons() {
    return this._config.persons.map((p) => {
      const id = p.entity || p;
      const s = this._s(id);
      const home = s?.state === 'home';
      const color = home ? C.teal : '#93a3b8';
      const where = bad(s) ? 'Άγνωστο' : STATES[s.state] || s.state;
      const pic = s?.attributes.entity_picture;
      return `<div class="box mini" tabindex="0" data-entity="${esc(id)}">
        ${pic ? `<img class="face" src="${esc(pic)}" alt="" style="border-color:${color}">` : icon('mdi:account-circle', color, 34)}
        <div class="n">${esc(this._name(id, p.name).split(' ')[0])}</div><div class="s" style="color:${color}">${esc(where)}</div></div>`;
    }).join('');
  }

  _stats() {
    return this._config.stats.map((st) => {
      const color = C[st.color] || st.color || C.amber;
      return `<div class="box mini" tabindex="0" data-entity="${esc(st.entity)}">${icon(st.icon || 'mdi:chart-line', color, 32)}
        <div class="n">${esc(st.name)}</div><div class="v" style="color:${color}">${esc(this._val(st.entity, st.digits ?? 1))}</div>
        <div class="s">${st.sub_entity ? esc((st.sub || '') + ' ' + this._val(st.sub_entity, 1)) : esc(st.sub || '')}</div></div>`;
    }).join('');
  }

  _tabs() {
    return this._config.tabs.map((t) => {
      const color = C[t.color] || t.color || C.cyan;
      return `<button class="tab${t.active ? ' on' : ''}" style="--c:${color}" data-path="${esc(t.path)}">${icon(t.icon, color, 22)}<span>${esc(t.name)}</span></button>`;
    }).join('');
  }

  _energy() {
    const e = this._config.energy;
    if (!e.boxes) return '';
    const boxes = e.boxes.map((b) => {
      const color = C[b.color] || C.teal;
      return `<div class="tariff" style="--c:${color}" tabindex="0" data-entity="${esc(b.entity)}">
        <div class="th"><span class="badge">${icon(b.icon || 'mdi:flash', color, 18)}</span><span><b>${esc(b.title)}</b><small>${esc(b.sub || '')}</small></span></div>
        <div class="big">${esc(this._val(b.entity, 3))}</div></div>`;
    }).join('');
    const f = e.footer;
    const foot = f ? `<div class="foot" tabindex="0" data-entity="${esc(f.entity)}"><div><b>⚡ ${esc(f.title)} <em>${esc(this._val(f.entity, 3))}</em></b><small>${esc(f.sub || '')}</small></div></div>` : '';
    return `<section class="panel"><h2>${esc(e.title || 'ΚΑΤΑΝΑΛΩΣΗ')}</h2><div class="two">${boxes}</div>${foot}</section>`;
  }

  _devices() {
    const list = this._config.devices.map((d, i) => {
      const s = this._s(d.entity);
      const domain = d.entity.split('.')[0];
      const toggle = ['switch', 'light', 'fan', 'input_boolean'].includes(domain);
      const w = d.power ? this._num(d.power) : null;
      const active = toggle ? s?.state === 'on' : d.active_states ? d.active_states.includes(s?.state) : w > 1;
      const color = [C.blue, C.amber, C.violet, C.teal][i % 4];
      const flag = bad(s) ? '—' : active ? 'ON' : 'OFF';
      const value = d.power ? `${this._fmt(w, 1)} W` : d.value ? this._val(d.value, 0) : '';
      return `<div class="dev${active ? ' on' : ''}" style="--c:${color}" tabindex="0" data-entity="${esc(d.entity)}" ${toggle ? 'data-toggle="1"' : ''}>
        <div class="dh"><b>${esc(this._name(d.entity, d.name))}</b><em>${flag}</em></div>
        <div class="dv">${value ? `<span>${esc(value)}</span> · ` : ''}${esc(domain === 'sensor' && d.power === d.entity ? (active ? 'Ενεργό' : 'Αδρανές') : this._text(d.entity))}</div>
        <div class="bar"></div></div>`;
    }).join('');
    return list ? `<section class="panel"><h2>ΣΥΣΚΕΥΕΣ &amp; ΕΞΥΠΝΕΣ ΠΡΙΖΕΣ</h2><div class="two">${list}</div></section>` : '';
  }

  _flow() {
    const f = this._config.flow;
    const total = this._num(f.total);
    const slots = {
      left: { x: 72, y: 210, lx: 72, ly: 270, path: 'M110 214 C 150 228, 150 262, 188 268' },
      top: { x: 205, y: 78, lx: 345, ly: 62, path: 'M225 98 C 300 140, 330 170, 270 216' },
      right: { x: 410, y: 320, lx: 410, ly: 382, path: 'M366 270 C 420 270, 420 290, 414 300' },
      bottom: { x: 245, y: 420, lx: 245, ly: 484, path: 'M196 300 C 90 340, 150 392, 205 408' },
      corner: { x: 70, y: 390, lx: 70, ly: 452, path: 'M188 288 C 110 300, 70 320, 72 366' },
      topleft: { x: 72, y: 66, lx: 72, ly: 128, path: 'M214 244 C 196 180, 156 110, 118 90' },
      topright: { x: 420, y: 160, lx: 420, ly: 222, path: 'M345 244 C 380 236, 404 220, 414 200' },
      bottomright: { x: 404, y: 482, lx: 404, ly: 544, path: 'M318 308 C 348 360, 366 430, 392 466' },
    };
    const wide = f.layout === 'wide';
    const WS = {
      left: { x: 120, y: 266, lx: 120, ly: 326, rp: [[236, 266]], pts: [[510, 266], [172, 266]] },
      right: { x: 1080, y: 266, lx: 1080, ly: 326, rp: [[964, 266]], pts: [[690, 266], [1028, 266]] },
      topleft: { x: 330, y: 96, lx: 270, ly: 84, a: 'end', pts: [[540, 234], [330, 234], [330, 142]] },
      top: { x: 600, y: 90, lx: 655, ly: 74, a: 'start', pts: [[600, 220], [600, 136]] },
      topright: { x: 870, y: 96, lx: 930, ly: 84, a: 'start', pts: [[660, 234], [870, 234], [870, 142]] },
      corner: { x: 330, y: 440, lx: 270, ly: 428, a: 'end', pts: [[540, 298], [330, 298], [330, 394]] },
      bottom: { x: 600, y: 444, lx: 655, ly: 432, a: 'start', pts: [[600, 312], [600, 398]] },
      bottomright: { x: 870, y: 440, lx: 930, ly: 428, a: 'start', pts: [[660, 298], [870, 298], [870, 394]] },
    };
    const NS = {
      topleft: { x: 80, y: 62, lx: 80, ly: 126, pts: [[200, 292], [200, 236], [80, 236], [80, 178]] },
      top: { x: 240, y: 62, lx: 240, ly: 126, pts: [[240, 284], [240, 178]] },
      topright: { x: 400, y: 62, lx: 400, ly: 126, pts: [[280, 292], [280, 236], [400, 236], [400, 178]] },
      left: { x: 58, y: 322, lx: 58, ly: 384, rp: [], pts: [[150, 330], [104, 330]] },
      right: { x: 422, y: 322, lx: 422, ly: 384, rp: [], pts: [[330, 330], [376, 330]] },
      corner: { x: 80, y: 540, lx: 80, ly: 604, pts: [[200, 372], [200, 452], [80, 452], [80, 494]] },
      bottom: { x: 240, y: 540, lx: 240, ly: 604, pts: [[240, 380], [240, 494]] },
      bottomright: { x: 400, y: 540, lx: 400, ly: 604, pts: [[280, 372], [280, 452], [400, 452], [400, 494]] },
    };
    const narrow = wide && this._narrow;
    const tall = (f.nodes || []).some((n) => n.slot === 'bottomright');
    const nodes = (f.nodes || []).map((n) => {
      const p = narrow ? NS[n.slot] : wide ? WS[n.slot] : slots[n.slot];
      if (p && p.pts) p.path = `M${p.pts.map((q) => q.join(' ')).join(' L')}`;
      if (!p) return '';
      const color = C[n.color] || C.cyan;
      const w = n.power ? this._num(n.power) : null;
      const s = this._s(n.entity || n.power);
      const live = w !== null ? w > 0.5 : ['on', 'printing', 'running', 'home'].includes(s?.state);
      const main = n.power ? `${this._fmt(w, 1)} W` : n.entity ? this._val(n.entity, 0) : '';
      const sub = n.sub_entity ? this._val(n.sub_entity, 3) : n.sub || '';
      const reps = !p.pts ? '' : (p.rp || (p.pts.length > 2 ? p.pts.slice(1, -1) : [[(p.pts[0][0] + p.pts[1][0]) / 2, (p.pts[0][1] + p.pts[1][1]) / 2]]))
        .map(([x, y]) => `<g class="rep${live ? ' on' : ''}" transform="translate(${x} ${y})"><circle class="rr" r="9"/><circle r="3.5"/></g>`).join('');
      const anchor = p.a ? ` style="text-anchor:${p.a}"` : '';
      if (wide) {
        const mini = n.art ? orionMini(n.art, color, live) : `<foreignObject x="-26" y="-28" width="52" height="56"><div class="nic" xmlns="http://www.w3.org/1999/xhtml">${icon(n.icon, color, 44)}</div></foreignObject>`;
        return `<g class="node" tabindex="0" data-entity="${esc(n.entity || n.power)}" style="--c:${color}">
        <path class="wire${live ? '' : ' dim'} ortho" d="${p.path}"/>${live ? `<path class="pulse" d="${p.path}"/>` : ''}${reps}
        <g class="mini${live ? ' on' : ''}" transform="translate(${p.x} ${p.y})">${mini}</g>
        <g transform="translate(${p.lx} ${p.ly})" class="lbl">
          <text class="t"${anchor}>${esc(String(n.name).toLocaleUpperCase('el-GR'))}</text><text class="m" y="22"${anchor}>${esc(main)}</text><text class="u" y="38"${anchor}>${esc(sub)}</text>
        </g></g>`;
      }
      return `<g class="node" tabindex="0" data-entity="${esc(n.entity || n.power)}" style="--c:${color}">
        <path class="wire${live ? '' : ' dim'}${p.pts ? ' ortho' : ''}" d="${p.path}"/>${live ? `<path class="pulse" d="${p.path}"/>` : ''}${reps}
        <g transform="translate(${p.x} ${p.y})">
          <path class="base" d="M0 6 L44 26 L0 46 L-44 26 Z"/><path class="base top" d="M0 0 L44 20 L0 40 L-44 20 Z"/>
          <foreignObject x="-26" y="-34" width="52" height="56"><div class="nic" xmlns="http://www.w3.org/1999/xhtml">${icon(n.icon, color, 44)}</div></foreignObject>
        </g>
        <g transform="translate(${p.lx} ${p.ly})" class="lbl">
          <text class="t">${esc(String(n.name).toLocaleUpperCase('el-GR'))}</text><text class="m" y="22">${esc(main)}</text><text class="u" y="38">${esc(sub)}</text>
        </g></g>`;
    }).join('');
    return `<section class="panel flow">${f.title === false ? '' : `<h3>${esc(f.title || 'ΖΩΝΤΑΝΗ ΕΝΕΡΓΕΙΑ & ΡΟΕΣ')}</h3>`}
      <svg${narrow ? ' class="nr"' : ''} viewBox="${narrow ? '0 0 480 652' : wide ? '0 0 1200 530' : `0 0 480 ${tall ? 590 : 540}`}" role="img" aria-label="Ροή ενέργειας">
        <defs><linearGradient id="ring" x1="0" x2="1"><stop offset="0" stop-color="${C.cyan}"/><stop offset=".5" stop-color="${C.violet}"/><stop offset="1" stop-color="${C.amber}"/></linearGradient></defs>
        ${nodes}
        <g class="hub" tabindex="0" data-entity="${esc(f.total)}"${narrow ? ' transform="translate(-37 64)"' : wide ? ' transform="translate(323 0)"' : ''}>
          <ellipse cx="277" cy="272" rx="90" ry="46" class="halo"/>
          <ellipse cx="277" cy="280" rx="90" ry="46" fill="none" stroke="url(#ring)" stroke-width="5" opacity=".45"/>
          <ellipse cx="277" cy="266" rx="90" ry="46" fill="#0d1b2e" stroke="url(#ring)" stroke-width="9"/>
          <ellipse cx="277" cy="266" rx="66" ry="31" fill="none" stroke="#2b6f80" stroke-width="1.5"/>
          <text x="277" y="258" class="h1">ΜΕΤΡΗΜΕΝΑ:</text>
          <text x="277" y="284" class="h2">${total === null ? '—' : total >= 1000 ? this._fmt(total / 1000, 2) + ' kW' : this._fmt(total, 1) + ' W'}</text>
        </g>
      </svg></section>`;
  }

  _printer() {
    const p = this._config.printer;
    if (!p.status) return '';
    const status = this._s(p.status);
    const off = bad(status);
    const progress = this._num(p.progress);
    const st = String(status?.state || '').toLowerCase();
    const printing = !off && !['idle', 'offline', 'unknown', 'failed', 'finish', 'init'].includes(st);
    const done = st === 'finish' || (progress !== null && progress >= 100);
    const pct = done ? 100 : Math.max(0, Math.min(100, progress ?? 0));
    const tray = this._s(p.tray);
    const ink = /^#[0-9a-f]{6}/i.test(tray?.attributes?.color || '') ? tray.attributes.color.slice(0, 7) : C.cyan;
    const cam = this._s(p.camera);
    const img = this._s(p.image);
    let art;
    if (!off && cam && !bad(cam) && cam.attributes.entity_picture) {
      art = `<img class="shot" src="${esc(cam.attributes.entity_picture)}" alt="">`;
    } else if (!off && (printing || done) && img && !bad(img) && img.attributes.entity_picture) {
      const src = esc(img.attributes.entity_picture);
      art = `<div class="pm">${this._printerSvg(off, printing, pct, ink, true)}<div class="win"><div class="pv" style="--pct:${pct};--ink:${ink}"><div class="pvi">
        <img class="shot cover ghost" src="${src}" alt="">
        <div class="fill"><img class="shot cover" src="${src}" alt=""><i class="tint" style="-webkit-mask-image:url('${src}');mask-image:url('${src}')"></i></div>
        ${done ? '' : '<i class="scan"></i>'}</div></div></div></div>`;
    } else {
      art = this._printerSvg(off, printing, pct, ink);
    }
    const temps = [['Ακροφύσιο', p.nozzle], ['Πλάκα', p.bed], ['Θάλαμος', p.chamber]].filter(([, id]) => id)
      .map(([n, id]) => `${n} ${this._val(id, 0)}`).join(' · ');
    return `<section class="panel hero"><h2>${esc(p.name || '3D PRINTER')}</h2>
      <div class="art" tabindex="0" ${this._popAttr(p) || `data-entity="${esc(p.status)}"`}>${art}</div>
      <div class="kv"><span>ΠΡΟΟΔΟΣ: <b>${progress === null || off ? '—' : this._fmt(progress) + '%'}</b></span>
        <span>ΑΠΟΜΕΝΕΙ: <b class="blue">${off ? '—' : esc(this._val(p.remaining, 1))}</b></span></div>
      <div class="status ${off ? 'idle' : 'live'}" style="--lc:${C.cyan}" tabindex="0" data-entity="${esc(p.status)}"><span class="spin${off ? ' still' : ''}" style="--p:${off || progress === null ? 0 : progress}%"></span>
        <span><b><i class="sn">${esc(p.short || 'Εκτυπωτής')}: </i>${esc(off ? 'Εκτός λειτουργίας' : this._text(p.status))}</b><small>${esc(off ? 'Άναψέ τον για ζωντανά στοιχεία' : temps)}</small></span>${this._areaTag({ ...p, entity: p.status })}</div>
    </section>`;
  }

  _printerSvg(off, printing, pct, ink, slot) {
    const live = printing && !off;
    const h = slot ? 0 : Math.round(46 * (live ? pct : 0) / 100);
    const top = 124 - h;
    return `<svg class="machine${live ? ' live' : ''}" viewBox="0 0 220 180" aria-hidden="true">
      <ellipse cx="110" cy="166" rx="92" ry="11" fill="${C.cyan}" opacity=".18"/>
      <rect x="62" y="8" width="96" height="30" rx="9" fill="#1b2c45" stroke="#3c5c80"/>
      <g fill="${C.teal}" opacity=".8"><circle cx="80" cy="23" r="8"/><circle cx="100" cy="23" r="8" fill="${C.amber}"/><circle cx="120" cy="23" r="8" fill="${C.violet}"/><circle cx="140" cy="23" r="8" fill="${C.blue}"/></g>
      <rect x="44" y="40" width="132" height="124" rx="12" fill="#16243a" stroke="#48688f" stroke-width="2"/>
      <rect x="56" y="54" width="108" height="88" rx="5" fill="#081324" stroke="${C.cyan}" stroke-opacity=".45"/>
      ${live ? `<rect x="57" y="55" width="106" height="86" rx="4" fill="${ink}" opacity=".07" class="glowbox"/>` : ''}
      <path d="M70 126 H150" stroke="#8aa4c6" stroke-width="4" stroke-linecap="round"/>
      ${h > 0 ? `<rect x="92" y="${top}" width="36" height="${h}" rx="2" fill="${ink}" opacity=".85"/><rect x="92" y="${top}" width="36" height="2" fill="#fff" opacity=".7"/>` : ''}
      ${slot ? '' : `<g class="${live ? 'gantry' : ''}" style="--gy:${live ? top - 92 : 0}px"><path d="M60 74 H160" stroke="#6b86a8" stroke-width="3"/>
        <g class="${live ? 'head' : ''}"><rect x="96" y="68" width="28" height="20" rx="4" fill="#31486a"/><path d="M106 88 L110 96 L114 88 Z" fill="${C.amber}"/>
        ${live ? `<circle cx="110" cy="97" r="2.4" fill="${ink}" class="drop"/>` : ''}</g></g>`}
      ${live || slot ? '' : `<path d="M96 124 h28 l-4-18 h-20 Z" fill="${C.cyan}" opacity=".55"/>`}
      <rect x="90" y="149" width="40" height="7" rx="3.5" fill="#31486a"/></svg>`;
  }

  _netRow(p) {
if (!p.rx && !p.tx) return '';
const F = { 'bit/s': 1e-6, 'B/s': 8e-6, 'kbit/s': 0.001, 'kB/s': 0.008, 'KiB/s': 0.008192, 'Mbit/s': 1, 'MB/s': 8, 'MiB/s': 8.388608, 'Gbit/s': 1000, 'GB/s': 8000, 'GiB/s': 8589.934592 };
const mbps = (id) => {
const s = this._s(id);
if (bad(s)) return null;
const n = parseFloat(s.state);
return Number.isFinite(n) ? n * (F[s.attributes.unit_of_measurement] ?? 8) : null;
};
const rx = mbps(p.rx), tx = mbps(p.tx);
const max = p.net_max || 100;
const pct = Math.min(100, (((rx || 0) + (tx || 0)) / max) * 100);
const col = pct > 80 ? C.red : pct > 50 ? C.amber : C.teal;
const f = (v) => (v === null ? '—' : this._fmt(v, v >= 100 ? 0 : v >= 10 ? 1 : 2));
return `<div class="net" tabindex="0" data-entity="${esc(p.rx || p.tx)}" title="${esc(`Κλίμακα μπάρας: ${max} Mbps`)}"><span class="nl">ΚΙΝΗΣΗ</span><span class="nv">↓ <b>${f(rx)}</b> ↑ <b>${f(tx)}</b> Mbps</span><span class="nb"><i style="width:${Math.max(2, pct)}%;background:${col};box-shadow:0 0 8px ${col}"></i></span></div>`;
}
_popAttr(p) {
return p.device || p.power_device || p.popup_cards ? `data-popup="1"${p.popup_cards ? ' data-cards="1"' : ''} data-dev="${esc(p.device || '')}" data-power="${esc(p.power_device || '')}" data-only="${p.power_only ? 1 : 0}" data-title="${esc(p.popup_title || p.short || '')}"` : '';
}
_areaTag(p) {
if (!this._hass || p.show_area === false) return '';
const id = orionAreaOf(this._hass, p.entity || p.status);
const a = p.area_name || (id && this._hass.areas && this._hass.areas[id] ? this._hass.areas[id].name : '');
return a ? `<em class="area">${esc(a)}</em>` : '';
}
_hero(p) {
const main = this._s(p.entity);
const conn = p.connection ? this._s(p.connection) : null;
const off = bad(main) || (conn && conn.state === 'off');
const mins = (m) => m >= 60 ? `${Math.floor(m / 60)} ω ${Math.round(m % 60)} λ` : `${Math.round(m)} λεπτά`;
let art, k1, k2, line, sub, ring, glow, act = false;
if (p.kind === 'washer') {
const st = String(main?.state || '').toLowerCase();
const run = !off && ['running', 'pause', 'ending', 'test'].includes(st);
const spinning = !off && st === 'running';
act = !off;
const rem = this._num(p.remaining);
const prog = this._s(p.program);
const progTxt = !prog || bad(prog) || /no program/i.test(prog.state) ? '—' : String(prog.state).replace(/^iot_(wash_|dry_)?/, '').replace(/_/g, ' ');
const words = { scheduled: 'Προγραμματισμένο', ending: 'Τελειώνει', error: 'Σφάλμα', test: 'Δοκιμή' };
const clock = run && rem !== null ? `${Math.floor(rem / 60)}:${String(Math.round(rem % 60)).padStart(2, '0')}` : '--:--';
glow = C.blue;
k1 = ['ΠΡΟΓΡΑΜΜΑ', run ? progTxt : '—', '#fff'];
k2 = ['ΑΠΟΜΕΝΕΙ', run && rem !== null ? mins(rem) : '—', C.blue];
line = `${p.short || 'Πλυντήριο'}: ${off ? 'Εκτός σύνδεσης' : words[st] || this._text(p.entity)}`;
sub = off ? 'Δεν επικοινωνεί με το Home Assistant' : run ? `${this._val(p.temperature, 0)} · ${this._val(p.spin, 0)}` : 'Έτοιμο για νέο πρόγραμμα';
ring = spinning ? '<span class="spin busy"></span>' : '<span class="spin" style="--p:0%"></span>';
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="168" rx="80" ry="9" fill="${C.blue}" opacity=".2"/>
<rect x="46" y="6" width="128" height="158" rx="14" fill="#16243a" stroke="#48688f" stroke-width="2"/>
<path d="M47 38 H173" stroke="#48688f" stroke-width="1.5"/>
<rect x="58" y="15" width="40" height="15" rx="3" fill="#081324" stroke="${C.blue}" stroke-opacity=".5"/>
<text x="78" y="26" text-anchor="middle" font-size="9" font-weight="700" fill="${spinning ? C.blue : '#5d7896'}">${clock}</text>
<circle cx="118" cy="22" r="3" fill="${run ? C.teal : '#31486a'}"/>
<circle cx="152" cy="22" r="9" fill="#0d1b2e" stroke="#6b86a8" stroke-width="2"/>
<path d="M152 15 v6" stroke="${C.blue}" stroke-width="2" stroke-linecap="round"/>
<circle cx="110" cy="100" r="50" fill="#0d1b2e" stroke="#6b86a8" stroke-width="5"/>
<circle cx="110" cy="100" r="40" fill="#081324" stroke="${C.blue}" stroke-opacity=".55" stroke-width="2"/>
<clipPath id="drum"><circle cx="110" cy="100" r="38"/></clipPath>
<g clip-path="url(#drum)">
<path class="${spinning ? 'wave' : ''}" d="M40 114 Q 55 106 70 114 T 100 114 T 130 114 T 160 114 T 190 114 T 220 114 V 150 H 40 Z" fill="${C.blue}" opacity="${run ? 0.45 : 0.12}"/>
<g class="${spinning ? 'drum' : ''}" style="transform-box:view-box;transform-origin:110px 100px">
<circle cx="95" cy="113" r="10" fill="${C.violet}" opacity=".55"/><circle cx="123" cy="117" r="8" fill="${C.amber}" opacity=".5"/><circle cx="112" cy="84" r="7" fill="${C.teal}" opacity=".4"/>
</g></g>
<path d="M84 74 A 36 36 0 0 1 130 68" stroke="#fff" stroke-opacity=".16" stroke-width="4" fill="none" stroke-linecap="round"/>
</svg>`;
} else if (p.kind === 'paper') {
const text = String(main?.state || '').replace(/^Κατάσταση εκτυπωτή\s*/i, '').replace(/^Printer status\s*/i, '') || '—';
const busy = !off && /εκτύπ|printing|busy|processing/i.test(text);
act = !off;
const err = !off && /σφάλμα|error|εμπλοκ|jam|χαρτ|paper|out of/i.test(text);
const ink = this._num(p.ink);
const pages = this._num(p.pages);
const clean = this._num(p.cleaning);
const ic = ink === null ? '#93a9c4' : ink < 10 ? C.red : ink < 25 ? C.amber : C.teal;
glow = C.violet;
k1 = ['ΜΕΛΑΝΙ', ink === null ? '—' : `${this._fmt(ink)}%`, ic];
k2 = ['ΣΕΛΙΔΕΣ', pages === null ? '—' : this._fmt(pages), C.blue];
line = `${p.short || 'Εκτυπωτής'}: ${off ? 'Μη διαθέσιμος' : text}`;
sub = off ? 'Δεν επικοινωνεί με το Home Assistant' : [clean === null ? '' : `Επίπεδο καθαρισμού ${this._fmt(clean)}%`, ink !== null && ink < 10 ? 'Αλλαγή μελανιού' : ''].filter(Boolean).join(' · ') || 'Έτοιμος';
ring = busy ? '<span class="spin busy"></span>' : `<span class="spin lvl" style="--p:${ink === null ? 0 : Math.max(0, Math.min(100, ink))}%;--rc:${ic}"></span>`;
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="168" rx="86" ry="9" fill="${C.violet}" opacity=".2"/>
<path d="M64 26 l10 -14 h72 l10 14 Z" fill="#16243a" stroke="#48688f" stroke-width="2"/>
<rect x="40" y="26" width="140" height="20" rx="6" fill="#1b2c45" stroke="#48688f" stroke-width="2"/>
<rect x="36" y="46" width="148" height="92" rx="10" fill="#16243a" stroke="#48688f" stroke-width="2"/>
<rect x="48" y="56" width="46" height="22" rx="4" fill="#081324" stroke="${C.violet}" stroke-opacity=".5"/>
<text x="71" y="71" text-anchor="middle" font-size="8" font-weight="700" fill="${off ? '#5d7896' : C.violet}">${off ? '--' : busy ? 'PRINT' : 'READY'}</text>
<circle cx="106" cy="67" r="3" fill="${off ? '#31486a' : err ? C.red : C.teal}"/>
<rect x="46" y="96" width="128" height="8" rx="3" fill="#081324"/>
<rect x="36" y="138" width="148" height="22" rx="8" fill="#1b2c45" stroke="#48688f" stroke-width="2"/>
<path d="M96 149 h28" stroke="#6b86a8" stroke-width="3" stroke-linecap="round"/>
<g class="${busy ? 'sheet' : ''}" style="transform-box:view-box;transform-origin:110px 100px">
<rect x="64" y="100" width="92" height="42" rx="2" fill="#e8f1fb" opacity="${off ? 0.25 : 0.85}"/>
<path d="M74 112 h60 M74 120 h70 M74 128 h50" stroke="#93a9c4" stroke-width="2"/>
</g>
</svg>`;
} else if (p.kind === 'fridge') {
const onl = p.online ? this._s(p.online) : null;
const offl = off || (onl && onl.state === 'off');
const open = !offl && main.state === 'on';
const ft = this._num(p.fridge_temp);
const zt = this._num(p.freezer_temp);
const isOn = (id) => !!id && this._s(id)?.state === 'on';
const exc = isOn(p.express_cool);
const exf = isOn(p.express_freeze);
const eco = isOn(p.eco);
act = !offl;
glow = open ? C.amber : C.cyan;
k1 = ['ΨΥΓΕΙΟ', ft === null ? '—' : `${this._fmt(ft)} °C`, C.cyan, p.fridge_temp];
k2 = ['ΚΑΤΑΨΥΞΗ', zt === null ? '—' : `${this._fmt(zt)} °C`, C.blue, p.freezer_temp];
line = `${p.short || 'Ψυγείο'}: ${offl ? 'Μη διαθέσιμο' : open ? 'Πόρτα ανοιχτή!' : 'Σε λειτουργία'}`;
sub = offl ? 'Δεν απαντά' : [exc ? 'Express ψύξη' : '', exf ? 'Express κατάψυξη' : '', eco ? 'Eco' : ''].filter(Boolean).join(' · ') || (open ? 'Κλείσε την πόρτα' : 'Πόρτα κλειστή');
ring = `<span class="spin lvl" style="--p:${offl ? 0 : 100}%;--rc:${open ? C.amber : C.teal}"></span>`;
const disp = offl ? '#0b1119' : '#06121f';
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<defs><linearGradient id="fst" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2d333d"/><stop offset=".55" stop-color="#3c4350"/><stop offset="1" stop-color="#262b33"/></linearGradient></defs>
<ellipse cx="110" cy="170" rx="62" ry="7" fill="${glow}" opacity="${offl ? 0.08 : 0.24}"/>
<rect x="64" y="4" width="92" height="164" rx="7" fill="#1c2027" stroke="#5c6574" stroke-width="2"/>
${open ? `<rect x="67" y="7" width="86" height="100" rx="4" fill="#fff4d8" style="filter:drop-shadow(0 0 10px ${C.amber})"/>
<g stroke="#e2cfa0" stroke-width="2"><path d="M70 32 h80 M70 56 h80 M70 80 h80"/></g>
<rect x="76" y="84" width="16" height="20" rx="2" fill="#8fd3a8"/><rect x="98" y="62" width="12" height="16" rx="2" fill="#e99a7a"/><rect x="118" y="38" width="20" height="16" rx="3" fill="#a9c7ef"/>
<path d="M67 7 L40 16 L40 100 L67 107 Z" fill="url(#fst)" stroke="#5c6574" stroke-width="1.5"/><rect x="44" y="26" width="3" height="60" rx="1.5" fill="#a7b0bd"/>` : `<rect x="67" y="7" width="86" height="100" rx="4" fill="url(#fst)"/>
<rect x="143" y="22" width="4" height="74" rx="2" fill="#a7b0bd"/>
<rect x="76" y="18" width="26" height="14" rx="3" fill="${disp}" stroke="#4b5563"/>
<text x="89" y="28" text-anchor="middle" font-size="8" font-weight="800" fill="${offl ? '#3a4658' : C.cyan}">${ft === null ? '--' : Math.round(ft)}°</text>
<text x="110" y="100" text-anchor="middle" font-size="7" font-weight="800" fill="#8d96a3" letter-spacing=".5">LG</text>`}
<rect x="67" y="111" width="86" height="54" rx="4" fill="url(#fst)"/>
<rect x="82" y="116" width="56" height="4" rx="2" fill="#a7b0bd"/>
${!offl && (exc || exf) ? `<g stroke="${C.cyan}" stroke-width="1.6" stroke-linecap="round" style="filter:drop-shadow(0 0 3px ${C.cyan})"><path d="M110 132 v18 M102 136 l16 10 M118 136 l-16 10"/></g>` : ''}
</svg>`;
} else if (p.kind === 'dehumidifier') {
const on = !off && main.state === 'on';
const w = this._num(p.power);
const kwh = this._num(p.energy);
const run = on && (w === null || w >= (p.run_threshold ?? 15));
act = on;
glow = C.blue;
k1 = ['ΙΣΧΥΣ', w === null || !on ? (on ? '—' : '0 W') : `${this._fmt(w, w >= 100 ? 0 : 1)} W`, run ? C.amber : '#fff', p.power];
k2 = ['ΣΗΜΕΡΑ', kwh === null ? '—' : `${this._fmt(kwh, 2)} kWh`, C.blue, p.energy];
line = `${p.short || 'Αφυγραντήρας'}: ${off ? 'Μη διαθέσιμος' : run ? 'Αφυγραίνει' : on ? 'Σε αναμονή' : 'Κλειστός'}`;
sub = off ? 'Η πρίζα δεν απαντά' : run ? 'Συμπιεστής σε λειτουργία' : on ? 'Έφτασε την υγρασία ή γέμισε το δοχείο' : 'Η πρίζα είναι κλειστή';
ring = run ? '<span class="spin busy"></span>' : `<span class="spin lvl" style="--p:${on ? 100 : 0}%;--rc:${C.teal}"></span>`;
const drops = run ? `<g fill="${C.blue}" style="filter:drop-shadow(0 0 3px ${C.blue})">${[96, 110, 124].map((x, i) => `<path class="drip" style="animation-delay:${i * 0.7}s" d="M${x} 112 q -4 6 0 9 q 4 -3 0 -9 Z"/>`).join('')}</g>` : '';
const air = run ? `<g class="air" fill="none" stroke="#9fd8ff" stroke-width="2.5" stroke-linecap="round">${[92, 110, 128].map((x, i) => `<path d="M${x} 12 q -5 -5 0 -10" style="animation-delay:${i * 0.6}s"/>`).join('')}</g>` : '';
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="170" rx="54" ry="7" fill="${C.blue}" opacity="${on ? 0.22 : 0.08}"/>
${air}
<rect x="66" y="14" width="88" height="150" rx="10" fill="#eef1f5" stroke="#c3cad3" stroke-width="2"/>
<path d="M66 26 q0 -12 12 -12 h64 q12 0 12 12 v6 h-88 Z" fill="#1d2129"/>
<g stroke="#3a404b" stroke-width="1.4"><path d="M76 22 h68 M76 27 h68"/></g>
<text x="110" y="58" text-anchor="middle" font-size="8.5" font-weight="700" fill="#2a2f38" letter-spacing=".3">✳Kullhaus</text>
<circle cx="140" cy="44" r="2.4" fill="${run ? C.blue : on ? C.teal : '#aab3bf'}" style="${on ? `filter:drop-shadow(0 0 4px ${run ? C.blue : C.teal})` : ''}"/>
<path d="M66 108 h88" stroke="#cfd6df" stroke-width="1.5"/>
<rect x="72" y="114" width="76" height="44" rx="4" fill="#e3e8ee" stroke="#cfd6df"/>
<rect x="76" y="${on ? 140 : 150}" width="68" height="${on ? 16 : 6}" rx="2" fill="${C.blue}" opacity=".28"/>
${drops}
<circle cx="76" cy="166" r="3" fill="#1d2129"/><circle cx="144" cy="166" r="3" fill="#1d2129"/>
</svg>`;
} else if (p.kind === 'pc') {
const on = !off && main.state === 'on';
act = on;
const ms = this._num(p.latency);
const lc = on ? C.cyan : '#31486a';
const glowf = on ? `filter:drop-shadow(0 0 3px ${C.cyan})` : '';
glow = C.blue;
k1 = ['IP', p.ip || '—', '#fff'];
k2 = ['PING', on && ms !== null ? `${this._fmt(ms, 1)} ms` : '—', C.blue];
line = `${p.short || (p.variant === 'laptop' ? 'Laptop' : 'Υπολογιστής')}: ${off ? 'Μη διαθέσιμος' : on ? 'Ανοιχτός' : 'Κλειστός'}`;
sub = off ? 'Δεν υπάρχει έλεγχος δικτύου' : on ? 'Απαντά στο δίκτυο' : 'Δεν απαντά στο δίκτυο';
ring = `<span class="spin lvl" style="--p:${on ? 100 : 0}%;--rc:${C.teal}"></span>`;
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="168" rx="86" ry="9" fill="${C.blue}" opacity="${on ? 0.25 : 0.1}"/>
<rect x="38" y="6" width="144" height="158" rx="8" fill="#0d1726" stroke="#48688f" stroke-width="2"/>
<rect x="46" y="14" width="128" height="142" rx="4" fill="#081324" stroke="${on ? C.blue : '#31486a'}" stroke-opacity=".7"/>
<g fill="none" stroke="${lc}" stroke-width="2.2" stroke-linejoin="round" style="${glowf}">
<path d="M52 22 h22 l4 5 h22 l4 -5 h22 l4 5 h16"/>
<path d="M156 30 l-8 12 l8 12 l-8 12 l8 12 l-8 12 l8 12 l-8 12 l8 12"/>
<path d="M52 150 l8 -8 h22 l6 6 h22 l6 -6 h20"/>
</g>
<g fill="#0d1b2e" stroke="${lc}" stroke-width="1.5">
<circle cx="164" cy="46" r="7"/><circle cx="164" cy="82" r="7"/><circle cx="164" cy="118" r="7"/>
</g>
<rect x="66" y="40" width="30" height="34" rx="3" fill="#0d1b2e" stroke="${lc}" stroke-width="1.5"/>
<text x="81" y="61" text-anchor="middle" font-size="9" font-weight="800" fill="${on ? '#fff' : '#5d7896'}">${on ? 'ON' : 'OFF'}</text>
<rect x="104" y="36" width="8" height="44" rx="2" fill="#16243a" stroke="#31486a"/><rect x="116" y="36" width="8" height="44" rx="2" fill="#16243a" stroke="#31486a"/>
<rect x="56" y="94" width="84" height="18" rx="3" fill="#16243a" stroke="#48688f"/>
<text x="98" y="106" text-anchor="middle" font-size="7" font-weight="700" fill="#6b86a8">GEFORCE</text>
<circle cx="132" cy="30" r="2.2" fill="${on ? C.red : '#31486a'}"/>
</svg>`;
if (p.variant === 'nzxt') {
const red = on ? '#e5323b' : '#5a2a2f';
const rg = on ? 'filter:drop-shadow(0 0 4px #ff4d5a)' : '';
let holes = '';
for (let r = 0; r < 15; r++) for (let c = 0; c < 2; c++) holes += `<circle cx="${166 + c * 6}" cy="${20 + r * 9}" r="1.6"/>`;
glow = C.red;
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="168" rx="86" ry="9" fill="${C.red}" opacity="${on ? 0.22 : 0.08}"/>
<rect x="38" y="6" width="144" height="158" rx="6" fill="#121418" stroke="#4a4f58" stroke-width="2"/>
<rect x="46" y="14" width="112" height="142" rx="3" fill="#07090d" stroke="${on ? '#ff6b7a' : '#3a3f48'}" stroke-opacity=".6"/>
<rect x="162" y="14" width="14" height="142" rx="2" fill="${red}" style="${rg}"/>
<g fill="#121418">${holes}</g>
<circle cx="70" cy="40" r="16" fill="#0d0f14" stroke="#3a3f48" stroke-width="2"/><circle cx="70" cy="40" r="5" fill="#1b1e24"/>
<rect x="96" y="24" width="6" height="40" rx="2" fill="#d8dce3" opacity="${on ? 0.85 : 0.35}"/><rect x="105" y="24" width="6" height="40" rx="2" fill="#d8dce3" opacity="${on ? 0.85 : 0.35}"/>
<rect x="124" y="18" width="12" height="72" rx="2" fill="${red}" style="${rg}"/>
<rect x="52" y="88" width="96" height="20" rx="3" fill="#1b1e24" stroke="#4a4f58"/>
<text x="100" y="101.5" text-anchor="middle" font-size="7" font-weight="800" fill="${on ? '#e8f1fb' : '#6b7280'}">GEFORCE RTX</text>
<rect x="46" y="126" width="112" height="30" fill="#0d0f14"/>
<rect x="86" y="118" width="28" height="38" rx="2" fill="${red}" style="${rg}"/>
<circle cx="169" cy="158" r="2" fill="${on ? '#fff' : '#3a3f48'}"/>
</svg>`;
}
if (p.variant === 'laptop') {
const sc = on ? C.cyan : '#31486a';
const sg = on ? `filter:drop-shadow(0 0 6px ${C.cyan})` : '';
glow = C.cyan;
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="146" rx="94" ry="9" fill="${C.cyan}" opacity="${on ? 0.22 : 0.08}"/>
<rect x="44" y="20" width="132" height="94" rx="7" fill="#1a2535" stroke="#7d93b0" stroke-width="2"/>
<rect x="52" y="28" width="116" height="78" rx="3" fill="${on ? '#0a2340' : '#070d16'}" stroke="${sc}" stroke-opacity=".8" style="${sg}"/>
${on ? `<g fill="none" stroke="${C.cyan}" stroke-width="1.6" opacity=".9"><path d="M62 92 q24 -30 48 -14 t48 -22"/><path d="M62 98 q30 -18 56 -6 t40 -14" opacity=".5"/></g>
<g fill="${C.cyan}" opacity=".85"><rect x="62" y="38" width="10" height="10" rx="1"/><rect x="74" y="38" width="10" height="10" rx="1"/><rect x="62" y="50" width="10" height="10" rx="1"/><rect x="74" y="50" width="10" height="10" rx="1"/></g>` : ''}
<circle cx="110" cy="24" r="1.6" fill="${on ? C.teal : '#31486a'}"/>
<path d="M30 122 L44 114 H176 L190 122 Z" fill="#2a3a52" stroke="#7d93b0" stroke-width="1.5"/>
<rect x="26" y="122" width="168" height="14" rx="5" fill="#33465f" stroke="#7d93b0" stroke-width="1.5"/>
<g fill="#1a2535">${Array.from({ length: 12 }, (_, i) => `<rect x="${56 + i * 9}" y="116.5" width="7" height="3" rx=".6"/>`).join('')}</g>
<rect x="94" y="126" width="32" height="6" rx="2" fill="#26364d"/>
<circle cx="110" cy="67" r="${on ? 0 : 9}" fill="none" stroke="#31486a" stroke-width="2"/>
<text x="110" y="70.5" text-anchor="middle" font-size="${on ? 0 : 8}" font-weight="800" fill="#3f5677">DELL</text>
<circle cx="186" cy="129" r="2" fill="${on ? C.teal : '#31486a'}"/>
</svg>`;
}
if (p.variant === 'micro') {
const led = on ? C.blue : '#2b3a52';
let mesh = '';
for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) mesh += `<path d="M${152 + c * 8 + (r % 2) * 4} ${80 + r * 8} l4 4 l-4 4 l-4 -4 z"/>`;
let top = '';
for (let c = 0; c < 22; c++) top += `<path d="M${22 + c * 8} 66 l4 3 l-4 3 l-4 -3 z"/>`;
glow = C.blue;
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="146" rx="98" ry="8" fill="${C.blue}" opacity="${on ? 0.22 : 0.08}"/>
<path d="M14 72 L26 60 H206 L206 128 L196 138 H14 Z" fill="#101318" stroke="#434b5a" stroke-width="1.5"/>
<rect x="14" y="72" width="182" height="66" rx="3" fill="#15191f" stroke="#4a5263" stroke-width="2"/>
<g fill="#262c36">${top}</g>
<g fill="#262c36">${mesh}</g>
<circle cx="30" cy="88" r="6" fill="#0b0d11" stroke="${led}" stroke-width="2" style="${on ? `filter:drop-shadow(0 0 5px ${C.blue})` : ''}"/>
<circle cx="48" cy="88" r="3" fill="#0b0d11" stroke="#3a4250"/><circle cx="60" cy="88" r="3" fill="#0b0d11" stroke="#3a4250"/>
<rect x="74" y="106" width="16" height="8" rx="1" fill="#0b0d11" stroke="#3a4250"/><rect x="96" y="106" width="16" height="8" rx="1" fill="#0b0d11" stroke="#3a4250"/>
<rect x="120" y="96" width="24" height="28" rx="3" fill="#0d1014" stroke="#3a4250"/>
<circle cx="132" cy="110" r="8" fill="none" stroke="#8b95a5" stroke-width="1.5"/><text x="132" y="112.5" text-anchor="middle" font-size="5.5" font-weight="800" fill="#8b95a5">DELL</text>
</svg>`;
} else if (p.variant === 'minipc') {
const led = on ? C.blue : '#2b3a52';
let dots = '';
for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) dots += `<circle cx="${84 + c * 6 + (r % 2) * 3}" cy="${24 + r * 5}" r="1.4"/>`;
glow = C.violet;
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="160" rx="66" ry="8" fill="${C.violet}" opacity="${on ? 0.22 : 0.08}"/>
<path d="M60 160 L74 118 H90 L84 160 Z M160 160 L146 118 H130 L136 160 Z" fill="#7d838d" opacity=".85"/>
<rect x="76" y="14" width="68" height="136" rx="6" fill="#121418" stroke="#454b56" stroke-width="2"/>
<g fill="#2a2f38">${dots}</g>
<rect x="102" y="56" width="16" height="9" rx="1.5" fill="#0b0d11" stroke="#3a4250"/><rect x="105" y="58" width="10" height="3" fill="${on ? '#3d7bff' : '#1d2a44'}"/>
<rect x="102" y="74" width="16" height="9" rx="1.5" fill="#0b0d11" stroke="#3a4250"/><rect x="105" y="76" width="10" height="3" fill="${on ? '#3d7bff' : '#1d2a44'}"/>
<rect x="105" y="92" width="10" height="5" rx="2.5" fill="#0b0d11" stroke="#3a4250"/>
<circle cx="110" cy="108" r="3" fill="#0b0d11" stroke="#3a4250"/>
<circle cx="110" cy="128" r="7" fill="#0b0d11" stroke="${led}" stroke-width="2" style="${on ? `filter:drop-shadow(0 0 6px ${C.blue})` : ''}"/>
<path d="M110 124 v4 M107 126 a4 4 0 1 0 6 0" fill="none" stroke="${led}" stroke-width="1.3"/>
</svg>`;
} else if (p.variant === 'nas') {
const g = on ? C.green : '#2b3a2f';
const a = on ? C.amber : '#3a3320';
const bay = (x) => `<rect x="${x}" y="78" width="40" height="72" rx="3" fill="#0a0b0e" stroke="#2c3038"/><rect x="${x + 4}" y="82" width="32" height="64" rx="2" fill="#121418"/><circle cx="${x + 20}" cy="134" r="4" fill="#0a0b0e" stroke="#2c3038"/><rect class="${on ? 'blink' : ''}" x="${x + 15}" y="86" width="10" height="2.5" rx="1" fill="${g}"/>`;
glow = C.teal;
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="162" rx="70" ry="8" fill="${C.teal}" opacity="${on ? 0.22 : 0.08}"/>
<rect x="52" y="8" width="116" height="150" rx="7" fill="#111317" stroke="#3f4550" stroke-width="2"/>
<rect x="132" y="16" width="28" height="16" rx="2" fill="#cfd6df" opacity=".85"/><rect x="135" y="20" width="22" height="3" fill="#5b7fa8"/><rect x="135" y="25" width="16" height="2" fill="#8a96a6"/>
<circle cx="66" cy="50" r="2.4" fill="${g}" style="${on ? `filter:drop-shadow(0 0 3px ${C.green})` : ''}"/><circle cx="66" cy="58" r="2.4" fill="${g}"/><circle cx="76" cy="58" r="2.4" fill="${a}"/>
<text x="118" y="62" text-anchor="middle" font-size="13" font-weight="900" letter-spacing="1" fill="${on ? '#e8edf3' : '#6b7280'}">QNAP</text>
${bay(64)}${bay(116)}
</svg>`;
} else if (p.variant === 'gateway') {
const cpu = this._num(p.cpu);
const ram = this._num(p.ram);
const cl = (p.clients || []).map((id) => this._num(id)).filter((n) => n !== null);
const clients = cl.length ? cl.reduce((s, n) => s + n, 0) : null;
const lcd = on ? '#2a63ff' : '#263142';
glow = C.cyan;
if (on && (cpu !== null || ram !== null)) sub = [cpu !== null ? `CPU ${this._fmt(cpu)}%` : '', ram !== null ? `RAM ${this._fmt(ram)}%` : ''].filter(Boolean).join(' · ');
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="164" rx="60" ry="8" fill="${C.cyan}" opacity="${on ? 0.22 : 0.08}"/>
<path d="M72 164 L82 130 H96 L92 164 Z M148 164 L138 130 H124 L128 164 Z" fill="#7d838d" opacity=".85"/>
<rect x="66" y="8" width="88" height="150" rx="16" fill="#e7ebf0" stroke="#bcc4cf" stroke-width="2"/>
<rect x="140" y="14" width="10" height="138" rx="5" fill="#d3d9e1"/>
<circle cx="104" cy="44" r="7" fill="none" stroke="#c2c9d3" stroke-width="2"/><path d="M101 41 v4 a3 3 0 0 0 6 0 v-4" fill="none" stroke="#c2c9d3" stroke-width="1.6"/>
<rect x="88" y="78" width="32" height="50" rx="9" fill="${lcd}" stroke="${on ? '#6f9bff' : '#3a4658'}" style="${on ? 'filter:drop-shadow(0 0 6px #2a63ff)' : ''}"/>
${on ? `<text x="104" y="92" text-anchor="middle" font-size="5.5" font-weight="700" fill="#cfe0ff">Clients</text>
<text x="104" y="105" text-anchor="middle" font-size="11" font-weight="900" fill="#fff">${clients === null ? '—' : Math.round(clients)}</text>
<text x="104" y="114" text-anchor="middle" font-size="4.8" fill="#cfe0ff">CPU ${cpu === null ? '—' : Math.round(cpu)}%</text>
<text x="104" y="121" text-anchor="middle" font-size="4.8" fill="#cfe0ff">RAM ${ram === null ? '—' : Math.round(ram)}%</text>` : ''}
</svg>`;
} else if (p.variant === 'hub') {
const ring = on ? C.cyan : '#b6bfca';
glow = C.cyan;
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="146" rx="86" ry="10" fill="${C.cyan}" opacity="${on ? 0.22 : 0.08}"/>
<path d="M34 104 L110 136 L186 104 L186 116 L110 148 L34 116 Z" fill="#c7cdd6" stroke="#c7cdd6" stroke-width="10" stroke-linejoin="round"/>
<path d="M110 72 L186 104 L110 136 L34 104 Z" fill="#eef1f5" stroke="#eef1f5" stroke-width="12" stroke-linejoin="round"/>
<path d="M110 72 L186 104 L110 136 L34 104 Z" fill="none" stroke="#d5dbe3" stroke-width="1"/>
<ellipse cx="110" cy="104" rx="36" ry="15" fill="none" stroke="${ring}" stroke-width="${on ? 3 : 2}" style="${on ? `filter:drop-shadow(0 0 6px ${C.cyan})` : ''}"/>
</svg>`;
} else if (p.variant === 'macbook') {
const scr = on ? '#0d2a4a' : '#05080d';
glow = C.blue;
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="146" rx="94" ry="9" fill="${C.blue}" opacity="${on ? 0.22 : 0.08}"/>
<rect x="42" y="22" width="136" height="92" rx="6" fill="#c9ced6" stroke="#aeb5bf" stroke-width="1.5"/>
<rect x="46" y="26" width="128" height="84" rx="4" fill="#0b0d11"/>
<rect x="50" y="30" width="120" height="76" rx="2" fill="${scr}" style="${on ? `filter:drop-shadow(0 0 6px ${C.blue})` : ''}"/>
<rect x="102" y="26" width="16" height="4" rx="2" fill="#0b0d11"/>
${on ? `<defs><linearGradient id="mbw" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b6fd8"/><stop offset=".5" stop-color="#7b5cd6"/><stop offset="1" stop-color="#2ab6c9"/></linearGradient></defs>
<rect x="50" y="30" width="120" height="76" rx="2" fill="url(#mbw)" opacity=".55"/>
<rect x="50" y="30" width="120" height="5" fill="#ffffff" opacity=".18"/>
<rect x="88" y="98" width="44" height="6" rx="3" fill="#ffffff" opacity=".35"/>` : `<path d="M110 60 c-2 -4 1 -8 4 -8 c0 3 -2 6 -4 8 z M104 64 c3 -2 9 -2 12 0 c-3 2 -2 7 1 9 c-1 4 -4 9 -7 9 c-2 0 -3 -1 -5 -1 c-2 0 -3 1 -5 1 c-4 0 -8 -10 -7 -15 c1 -4 5 -5 7 -4 c2 0 3 1 4 1 z" fill="#2a3340"/>`}
<path d="M26 118 L42 114 H178 L194 118 Z" fill="#d7dce3"/>
<rect x="22" y="118" width="176" height="8" rx="4" fill="#c3c9d1" stroke="#a9b0ba" stroke-width="1"/>
<rect x="96" y="118" width="28" height="3" rx="1.5" fill="#a9b0ba"/>
</svg>`;
} else if (p.variant === 'fan') {
const fs = p.fan ? this._s(p.fan) : null;
const spin = !!fs && fs.state === 'on';
const pct = fs && Number.isFinite(parseFloat(fs.attributes.percentage)) ? parseFloat(fs.attributes.percentage) : null;
glow = C.teal;
if (fs) {
act = spin;
line = `${p.short || 'Ανεμιστήρας'}: ${bad(fs) ? 'Μη διαθέσιμος' : spin ? 'Σε λειτουργία' : 'Κλειστός'}`;
sub = spin ? [pct !== null ? `Ταχύτητα ${Math.round(pct)}%` : '', fs.attributes.preset_mode || '', fs.attributes.oscillating ? 'Περιστροφή' : ''].filter(Boolean).join(' · ') : on ? 'Σε αναμονή' : sub;
if (spin && pct !== null) k2 = ['ΤΑΧΥΤΗΤΑ', `${Math.round(pct)}%`, C.teal];
} else {
line = `${p.short || 'Ανεμιστήρας'}: ${off ? 'Μη διαθέσιμος' : on ? 'Συνδεδεμένος' : 'Εκτός δικτύου'}`;
}
const blades = Array.from({ length: 5 }, (_, i) => `<ellipse cx="110" cy="42" rx="9" ry="20" transform="rotate(${i * 72} 110 62)"/>`).join('');
const dur = spin ? (pct ? Math.max(0.25, 1.6 - pct / 80) : 0.8) : 0;
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="164" rx="48" ry="9" fill="${C.teal}" opacity="${act || on ? 0.22 : 0.08}"/>
<ellipse cx="110" cy="158" rx="38" ry="8" fill="#e6eaef" stroke="#c3cad3" stroke-width="1.5"/>
<rect x="106" y="96" width="8" height="62" rx="3" fill="#eef1f5" stroke="#c9cfd8"/>
<circle cx="110" cy="62" r="46" fill="#f3f5f8" stroke="#cfd6df" stroke-width="3"/>
<circle cx="110" cy="62" r="40" fill="#e3e8ee"/>
<g fill="${spin ? '#b8c8d6' : '#c9d2dc'}" opacity=".95">${dur ? `<g style="transform-origin:110px 62px;animation:orion-rot ${dur.toFixed(2)}s linear infinite">${blades}</g>` : blades}</g>
<g fill="none" stroke="#cfd6df" stroke-width="1" opacity=".9"><circle cx="110" cy="62" r="30"/><circle cx="110" cy="62" r="20"/></g>
<circle cx="110" cy="62" r="8" fill="#f7f9fb" stroke="#c3cad3"/>
<circle cx="110" cy="62" r="2.4" fill="${act || (on && !fs) ? C.teal : '#9aa6b4'}" style="${act ? `filter:drop-shadow(0 0 4px ${C.teal})` : ''}"/>
</svg>`;
}
} else {
const on = !off && main.state === 'on';
act = on;
const pm = this._num(p.pm25);
const fl = this._num(p.filter);
const q = pm === null ? ['—', '#93a9c4'] : pm <= 12 ? ['Καλή', C.teal] : pm <= 35 ? ['Μέτρια', C.amber] : ['Κακή', C.red];
const fc = fl === null ? '#93a9c4' : fl < 10 ? C.red : fl < 30 ? C.amber : C.teal;
const modes = { Auto: 'Αυτόματη', Silent: 'Αθόρυβη', Favorite: 'Αγαπημένη' };
const preset = main?.attributes.preset_mode;
glow = C.teal;
k1 = ['PM2.5', pm === null ? '—' : `${this._fmt(pm)} µg/m³`, q[1]];
k2 = ['ΦΙΛΤΡΟ', fl === null ? '—' : `${this._fmt(fl)}%`, fc];
line = `${p.short || 'Ιονιστής'}: ${off ? 'Μη διαθέσιμος' : on ? 'Ενεργός' : 'Σβηστός'}`;
sub = [on && preset ? `Λειτουργία: ${modes[preset] || preset}` : '', `Ποιότητα αέρα: ${q[0]}`, fl !== null && fl < 10 ? 'Αλλαγή φίλτρου' : ''].filter(Boolean).join(' · ');
ring = `<span class="spin lvl" style="--p:${fl === null ? 0 : Math.max(0, Math.min(100, fl))}%;--rc:${fc}"></span>`;
let dots = '';
for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) dots += `<circle cx="${86 + c * 8}" cy="${108 + r * 9}" r="1.7"/>`;
const air = on ? `<g class="air" fill="none" stroke="${C.teal}" stroke-width="3" stroke-linecap="round">${[90, 110, 130].map((x, i) => `<path d="M${x} 34 q -6 -7 0 -14 q 6 -7 0 -14" style="animation-delay:${i * 0.6}s"/>`).join('')}</g>` : '';
art = `<svg class="machine" viewBox="0 0 220 180" aria-hidden="true">
<ellipse cx="110" cy="168" rx="62" ry="9" fill="${C.teal}" opacity=".2"/>
${air}
<rect x="72" y="36" width="76" height="128" rx="24" fill="#16243a" stroke="#48688f" stroke-width="2"/>
<ellipse cx="110" cy="44" rx="30" ry="6" fill="#0d1b2e" stroke="#6b86a8"/>
<path d="M88 44 h44 M92 41 h36 M92 47 h36" stroke="#31486a" stroke-width="1.5"/>
<circle cx="110" cy="80" r="18" fill="#081324" stroke="${q[1]}" stroke-opacity="${on ? 0.9 : 0.4}" stroke-width="2.5"/>
<text x="110" y="83" text-anchor="middle" font-size="12" font-weight="800" fill="${on ? '#fff' : '#5d7896'}">${pm === null ? '--' : esc(this._fmt(pm))}</text>
<text x="110" y="92" text-anchor="middle" font-size="5.5" fill="#7f91aa">PM2.5</text>
<g fill="${on ? C.teal : '#31486a'}" opacity="${on ? 0.7 : 1}">${dots}</g>
</svg>`;
}
return `<section class="panel hero" style="--g:${glow}"><h2>${esc(p.name || '')}</h2>
<div class="art" tabindex="0" ${this._popAttr(p) || `data-entity="${esc(p.entity)}"`}>${art}</div>
<div class="kv"><span${k1[3] ? ` tabindex="0" data-entity="${esc(k1[3])}"` : ''}>${esc(k1[0])}: <b style="color:${k1[2]}">${esc(k1[1])}</b></span><span${k2[3] ? ` tabindex="0" data-entity="${esc(k2[3])}"` : ''}>${esc(k2[0])}: <b style="color:${k2[2]}">${esc(k2[1])}</b></span></div>
${this._netRow(p)}<div class="status ${act ? 'live' : 'idle'}" style="--lc:${glow || C.cyan}" tabindex="0" data-entity="${esc(p.entity)}">${ring}<span><b>${orionLine(line)}</b><small>${esc(sub)}</small></span>${this._areaTag(p)}</div>
</section>`;
}
_power() {
    const p = this._config.power;
    if (!p.entities) return '';
    const h = this._hours;
    const now = p.entities.reduce((a, id) => a + (this._num(id) || 0), 0);
    let body = '<div class="empty">Φόρτωση ιστορικού…</div>';
    let max = 0;
    if (h) {
      max = Math.max(...h);
      const avg = h.reduce((a, b) => a + b, 0) / h.length;
      const first = new Date(Date.now() - 23 * 3600000).getHours();
      body = `<div class="bars">${h.map((v, i) => {
        const color = max && v === max ? '#ffc93c' : v <= avg ? C.teal : '#c48a1f';
        const hour = String((first + i) % 24).padStart(2, '0');
        return `<i title="${hour}:00 — ${this._fmt(v, 1)} W" style="height:${max ? Math.max(4, (v / max) * 100) : 4}%;background:${color}"></i>`;
      }).join('')}</div><div class="axis"><span>-24h</span><span>-12h</span><span>τώρα</span></div>`;
    }
    return `<section class="panel chart"><div class="ch"><h2>ΙΣΧΥΣ · ΑΝΑ ΩΡΑ</h2>
      <span><i style="background:#ffc93c"></i>Top <i style="background:${C.teal}"></i>Χαμηλή · Max <b>${h ? this._fmt(max, 1) : '—'} W</b></span></div>
      <div class="now">Τώρα: ${this._fmt(now, 1)} W</div>${body}</section>`;
  }

  _render() {
    if (!this._hass || !this._config) return;
    const top = 1 + this._config.persons.length + this._config.stats.length;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><ha-card><div class="wrap">
      <div class="top" style="--n:${top - 1}">${this._welcome()}${this._persons()}${this._stats()}</div>
      <nav class="tabs">${this._tabs()}</nav>
      <div class="cols">
        <div class="col">${this._energy()}${this._devices()}</div>
        <div class="col">${this._flow()}</div>
        <div class="col">${this._printer()}${this._power()}</div>
      </div></div></ha-card>`;
    orionLiftShots(this.shadowRoot);
  }
}

const STYLE = `
:host{display:block;container-type:inline-size}
.sn{font-style:normal}
:host([compact]){--oc-art:104px;--oc-title:13px;--oc-gap:8px;--oc-label:11px;--oc-value:14px;--oc-kv:6px 2px;--oc-pad:7px 10px;--oc-status:12.5px;--oc-area:none}
:host([phone]){--oc-art:76px;--oc-title:11.5px;--oc-gap:6px;--oc-label:10px;--oc-value:12.5px;--oc-kv:4px 0;--oc-pad:6px 8px;--oc-status:11.5px}
:host([snug]:not([phone])){--oc-label:9.5px;--oc-value:12.5px}:host([snug]:not([phone])) .kv{gap:4px;letter-spacing:-.01em}
:host([compact]) .hero h2{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.03em}
:host([compact]) .status small{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
:host([snug]) .status .sn{display:none}:host([phone]) .status>span:not(.spin){min-width:0}:host([phone]) .status b{white-space:nowrap}:host([phone]) .status small{font-size:10.5px}
:host([phone]) .hero h2{letter-spacing:0}
:host([phone]) .kv{flex-direction:column;align-items:flex-start;gap:2px}
:host([phone]) .status{gap:8px}:host([phone]) .spin{width:26px;height:26px;-webkit-mask:radial-gradient(circle,transparent 9px,#000 10px);mask:radial-gradient(circle,transparent 9px,#000 10px)}
:host([phone]) .panel{padding:10px}
:host([phone]) .net{margin:0 0 8px;font-size:10.5px;gap:4px 6px}:host([phone]) .net .nl{display:none}:host([phone]) .net .nv{text-align:left}:host([phone]) .net .nv b{font-size:12px;margin-right:2px}
ha-card{display:block;background:radial-gradient(90% 60% at 50% 30%,#273550 0%,#232e42 60%,#212b3e 100%);border:0;border-radius:0;box-shadow:none;color:#e8f1fb;min-height:calc(100vh - var(--header-height,56px));backdrop-filter:none;font-family:var(--ha-font-family-body,Roboto,system-ui,sans-serif)}
.wrap{max-width:1560px;margin:0 auto;padding:16px;display:flex;flex-direction:column;gap:14px}
*{box-sizing:border-box}
[tabindex],button{cursor:pointer;outline-offset:2px}
[tabindex]:focus-visible,button:focus-visible{outline:2px solid #5fe3e3}
.box{background:linear-gradient(160deg,#18304a,#10202f);border:1px solid #46647c;border-radius:12px;box-shadow:0 0 14px #3fa8e033,0 0 2px #5fe3e340,0 6px 16px #0005}
.top{display:grid;grid-template-columns:minmax(230px,1.35fr) repeat(var(--n),minmax(0,1fr));gap:12px;align-items:start}
.welcome{padding:14px 16px;min-height:150px}
.hello{font-weight:800;font-size:20px;color:#fff;letter-spacing:.02em}
.when{margin-top:12px;font-size:16px;line-height:1.55}
.wx{margin-top:12px;display:flex;align-items:center;gap:8px;font-size:15px}
.mini{min-height:108px;padding:14px 6px 10px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:2px;min-width:0}
.mini .n{font-size:15px;font-weight:600;color:#fff;margin-top:6px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mini .s{font-size:12.5px;color:#c4d2e4}
.mini .v{font-size:14.5px;font-weight:800}
.face{width:34px;height:34px;border-radius:50%;border:2px solid;object-fit:cover}
.tabs{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(118px,1fr);gap:12px;overflow-x:auto;padding:10px 8px;margin:-6px -6px}
.tab{display:flex;align-items:center;justify-content:center;gap:10px;height:50px;border-radius:12px;border:1px solid #3c5870;background:linear-gradient(160deg,#18304a,#10202f);color:var(--c);font-family:inherit;font-size:15px;font-weight:800;white-space:nowrap;box-shadow:0 0 12px #3fa8e02e,0 4px 12px #0004;transition:box-shadow .2s,border-color .2s}
.tab:hover{border-color:color-mix(in srgb,var(--c) 70%,transparent);box-shadow:0 0 16px color-mix(in srgb,var(--c) 40%,transparent)}
.tab.on{border-color:var(--c);background:linear-gradient(160deg,color-mix(in srgb,var(--c) 18%,#14304a),#0f2233);box-shadow:0 0 20px color-mix(in srgb,var(--c) 60%,transparent),0 0 4px var(--c),inset 0 0 16px color-mix(in srgb,var(--c) 25%,transparent)}
.cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px;align-items:start;margin-top:6px}
.col{display:flex;flex-direction:column;gap:18px;min-width:0}
.panel{border-radius:16px;padding:16px;border:1px solid #4d8aa6;background:radial-gradient(120% 80% at 50% 0%,#1e3f5e 0%,#132842 55%,#0f1f33 100%);box-shadow:0 0 0 1px #5fe3e31a,0 0 26px #3fa8ff55,0 0 8px #5fe3e340,inset 0 0 18px #4fd1ff1a,0 10px 24px #0005}
h2{margin:0 0 var(--orion-gap,var(--oc-gap,14px));text-align:center;font-size:var(--orion-title-size,var(--oc-title,16px));font-weight:800;letter-spacing:.08em;color:#fff;text-shadow:0 0 10px #5fe3e340}
h3{margin:0;font-size:13.5px;font-weight:800;letter-spacing:.04em}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.tariff{border-radius:12px;padding:12px;border:1px solid color-mix(in srgb,var(--c) 70%,transparent);box-shadow:0 0 12px color-mix(in srgb,var(--c) 25%,transparent);background:linear-gradient(160deg,color-mix(in srgb,var(--c) 14%,#0f2033),#0c1a2b)}
.th{display:flex;gap:10px;align-items:center}
.th b{display:block;font-size:13px;letter-spacing:.03em}
.th small,.foot small,.status small{display:block;font-size:11.5px;color:#93a9c4}
.badge{width:30px;height:30px;border-radius:8px;display:grid;place-items:center;background:color-mix(in srgb,var(--c) 22%,transparent);flex:none}
.big{margin-top:14px;font-size:23px;font-weight:800;text-align:center;white-space:nowrap}
.foot{margin-top:12px;border-radius:12px;padding:10px 14px;border:1px solid #b08636;background:#2d2618cc;font-size:13px;box-shadow:0 0 12px #f5b33526}
.foot em{color:#f5b335;font-style:normal}
.dev{border-radius:12px;padding:12px;border:1px solid #39536e;background:#12233acc;min-width:0;box-shadow:0 0 8px #3fa8e01f}
.dev.on{border-color:#5fe3e3;box-shadow:0 0 16px #3fd8c866,0 0 3px #5fe3e3;background:#10303c}
.dh{display:flex;justify-content:space-between;gap:8px;font-size:14.5px;color:#fff}
.dh b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dh em{font-style:normal;font-weight:800;font-size:12px;color:#7f91aa}
.dev.on .dh em{color:#5fe3e3}
.dv{text-align:center;margin:8px 0 14px;font-size:12.5px;color:#93a9c4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dv span{color:var(--c);font-weight:800}
.bar{height:2px;border-radius:2px;background:var(--c)}
.flow{border-color:#4a6a86;background:radial-gradient(90% 70% at 55% 50%,#1d3350 0%,#172a42 60%,#13233a 100%)}
.flow svg{display:block;width:100%;height:auto;margin-top:6px;overflow:visible}
.wire{fill:none;stroke:var(--c);stroke-width:3.5;stroke-linecap:round;filter:drop-shadow(0 0 5px var(--c))}
.wire.dim{opacity:.4;filter:none}
.wire.ortho{stroke-linejoin:miter}
.rep .rr{fill:#0c1a2d;stroke:var(--c);stroke-width:2;stroke-opacity:.55}
.rep circle:not(.rr){fill:#31486a}
.rep.on .rr{stroke-opacity:1;filter:drop-shadow(0 0 6px var(--c))}
.rep.on circle:not(.rr){fill:var(--c);filter:drop-shadow(0 0 5px var(--c));animation:orion-blink 1.6s ease-in-out infinite}
.mini{opacity:.78;transition:opacity .3s}
.mini.on{opacity:1;filter:drop-shadow(0 0 10px var(--c))}
.pulse{fill:none;stroke:#fff;stroke-width:4;stroke-linecap:round;stroke-dasharray:2 26;animation:run 1.1s linear infinite}
@keyframes run{to{stroke-dashoffset:-28}}
.base{fill:#0c1a2d;stroke:var(--c);stroke-opacity:.35}
.base.top{fill:#173049;stroke-opacity:.8}
.nic{width:52px;height:56px;display:grid;place-items:center;filter:drop-shadow(0 0 8px var(--c))}
.lbl text{text-anchor:middle;fill:#e8f1fb;paint-order:stroke;stroke:#13233b;stroke-width:4px;stroke-linejoin:round}
.lbl .t{font-size:13px;font-weight:800;letter-spacing:.03em}
.lbl .m{font-size:19px;font-weight:800;fill:var(--c)}
.lbl .u{font-size:11.5px;fill:#a9bdd6}
.halo{fill:#5fe3e3;opacity:.35;filter:blur(18px)}
.h1,.h2{text-anchor:middle;fill:#fff;font-weight:800}
.h1{font-size:13px}.h2{font-size:24px}
.art{height:var(--orion-art-height,var(--oc-art,178px));display:grid;place-items:center;border-radius:12px;background:radial-gradient(60% 60% at 50% 55%,#2aa8c977,transparent 72%)}
.machine{height:100%;width:auto;max-width:100%}
.art{overflow:hidden;min-height:0}.shot{height:100%;width:100%;min-height:0;border-radius:10px;object-fit:contain}.shot.cover{filter:var(--shot-gray,) var(--shot-lift,) drop-shadow(0 0 1px #9fe6ff) drop-shadow(0 0 8px #2aa8c999)}.pv{position:relative;height:100%;aspect-ratio:1;max-width:100%}.pvi{position:absolute;inset:0;transform:var(--zt,none);transform-origin:50% 50%}.pm{position:relative;height:100%;aspect-ratio:220/180;max-width:100%}.pm .machine{position:absolute;inset:0;width:100%;height:100%}.pm .win{position:absolute;left:25.9%;width:48.2%;top:30.5%;height:48.3%;overflow:hidden;border-radius:4px}.pm .pv{position:absolute;height:auto;left:5.6%;width:88.8%;top:-24%;aspect-ratio:1}.pm .pvi{transform:var(--ztb,none)}.pm .pv .scan{height:3px}.pv .shot{position:absolute;inset:0}.pv .ghost{opacity:.22;--shot-gray:grayscale(1)}.pv .fill{position:absolute;inset:0;clip-path:inset(calc(var(--b0,0%) + (100% - var(--b0,0%) - var(--b1,0%)) * (1 - var(--pct) / 100)) 0 0 0);transition:clip-path 1.2s ease}.pv .tint{position:absolute;inset:0;background:var(--ink);opacity:.45;mix-blend-mode:color;-webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center}.pv .scan{position:absolute;left:var(--x0,15%);right:var(--x1,15%);height:2px;border-radius:2px;top:calc(var(--b0,0%) + (100% - var(--b0,0%) - var(--b1,0%)) * (1 - var(--pct) / 100));background:linear-gradient(90deg,transparent,var(--ink) 20%,#fff 50%,var(--ink) 80%,transparent);box-shadow:0 0 8px var(--ink),0 0 16px #5fe3e3aa;animation:orion-scan 2.4s ease-in-out infinite}@keyframes orion-scan{0%,100%{opacity:.55;transform:scaleX(.92)}50%{opacity:1;transform:scaleX(1)}}.machine.live .head{animation:orion-head 1.6s ease-in-out infinite alternate}.machine.live .gantry{transform:translateY(var(--gy));transition:transform 1.2s ease}.machine.live .drop{animation:orion-drip 1.2s linear infinite}.machine.live .glowbox{animation:orion-blink 3s ease-in-out infinite}@keyframes orion-head{from{transform:translateX(-26px)}to{transform:translateX(26px)}}
.kv{display:flex;justify-content:space-between;margin:var(--orion-kv-margin,var(--oc-kv,10px 4px));font-size:var(--orion-label-size,var(--oc-label,13px));color:#93a9c4;font-weight:700}
.kv b{color:#fff;font-size:var(--orion-value-size,var(--oc-value,17px))}.kv b.blue{color:#4cc2ff}
.status{display:flex;gap:14px;align-items:center;border-radius:12px;padding:var(--orion-status-pad,var(--oc-pad,12px 16px));border:1px solid #46647c;background:#10203a;box-shadow:0 0 10px #3fa8e026}
.status b{font-size:var(--orion-status-size,var(--oc-status,14px))}
.spin{width:36px;height:36px;border-radius:50%;flex:none;background:conic-gradient(#4cc2ff var(--p),#24405f 0);-webkit-mask:radial-gradient(circle,transparent 13px,#000 14px);mask:radial-gradient(circle,transparent 13px,#000 14px)}
.ch{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px}
.ch h2{margin:0;text-align:left}
.ch span{font-size:11.5px;color:#a9bdd6}.ch span b{color:#f5b335}
.ch i{display:inline-block;width:8px;height:8px;border-radius:2px;margin:0 4px 0 6px}
.now{color:#f5d76e;font-size:12.5px;margin:6px 0 12px}
.bars{display:flex;align-items:flex-end;gap:4px;height:120px}
.bars i{flex:1;border-radius:3px 3px 0 0;min-width:3px}
.axis{display:flex;justify-content:space-between;font-size:10.5px;color:#7f91aa;margin-top:4px}
.empty{height:136px;display:grid;place-items:center;color:#7f91aa;font-size:12px}
@container (max-width:1100px){.cols{grid-template-columns:repeat(2,minmax(0,1fr))}.cols .col:last-child{grid-column:1/-1}.top{grid-template-columns:repeat(4,minmax(0,1fr))}.welcome{grid-column:1/-1;min-height:0}}
@container (max-width:700px){.wrap{padding:10px}.cols{grid-template-columns:minmax(0,1fr)}.top{grid-template-columns:repeat(2,minmax(0,1fr))}}
.hero .art{background:radial-gradient(60% 60% at 50% 55%,color-mix(in srgb,var(--g,#2aa8c9) 45%,transparent),transparent 72%)}
.spin.lvl{background:conic-gradient(var(--rc) var(--p),#24405f 0)}
.spin.busy{background:conic-gradient(#4cc2ff 0 28%,#24405f 0);animation:spinR 1.1s linear infinite}
@keyframes spinR{to{transform:rotate(360deg)}}
.drum{animation:spinR 2.6s linear infinite}
.wave{animation:wave 2.8s ease-in-out infinite alternate}
@keyframes wave{to{transform:translateX(-28px)}}
.air path{animation:rise 2.4s ease-in-out infinite;opacity:0}
@keyframes rise{0%{transform:translateY(8px);opacity:0}40%{opacity:.9}100%{transform:translateY(-12px);opacity:0}}
.net{display:grid;grid-template-columns:auto 1fr;gap:5px 10px;align-items:center;margin:0 4px 10px;font-size:12.5px;color:#93a9c4;cursor:pointer}
.net .nl{font-weight:700;font-size:13px}
.net .nv{text-align:right;white-space:nowrap}
.net .nv b{color:#fff;font-size:14px;margin-right:4px}
.net .nb{grid-column:1/-1;height:5px;border-radius:3px;background:#24405f;overflow:hidden}
.net .nb i{display:block;height:100%;border-radius:3px;transition:width .6s}
.machine .blink{animation:orion-blink 1.4s steps(2,end) infinite}
@keyframes orion-rot{to{transform:rotate(360deg)}}
@keyframes orion-blink{50%{opacity:.2}}
.drip{animation:orion-drip 2.1s ease-in infinite;opacity:0}
@keyframes orion-drip{0%{transform:translateY(-6px);opacity:0}30%{opacity:1}100%{transform:translateY(18px);opacity:0}}
.status{transition:border-color .3s,box-shadow .3s,background .3s,opacity .3s}
.status.live{border-color:var(--lc);background:linear-gradient(90deg,color-mix(in srgb,var(--lc) 24%,#10203a),#10203a 75%);box-shadow:0 0 18px color-mix(in srgb,var(--lc) 45%,transparent),inset 0 0 14px color-mix(in srgb,var(--lc) 22%,transparent)}
.status.live b{color:#fff;text-shadow:0 0 10px color-mix(in srgb,var(--lc) 80%,transparent)}
.status.live small{color:#cfe6f5}
.status.idle{border-color:#2c3d55;background:#0c182b;box-shadow:none;opacity:.8}
.status.idle b{color:#9fb2c9}
.status > span:not(.spin){min-width:0;flex:1}
.status .area{display:var(--orion-area-display,var(--oc-area,inline));align-self:flex-end;font-style:normal;font-size:11px;color:#7f91aa;white-space:nowrap;padding-left:8px;margin-bottom:-4px}
.sheet{animation:feed 2.4s ease-in-out infinite}
@keyframes feed{0%{transform:scaleY(.05)}70%,100%{transform:scaleY(1)}}
@media (prefers-reduced-motion:reduce){.pulse,.drum,.wave,.air path,.spin.busy,.sheet,.drip{animation:none}.air path{opacity:.6}}
`;

customElements.define('orion-cockpit-card', OrionCockpitCard);
const SOLO = ':host{height:100%}ha-card{min-height:0;height:100%;background:none;padding:0}.solo>.panel{height:100%;display:flex;flex-direction:column}.solo>.panel.hero .status{margin-top:auto}.hero .kv{gap:12px}.hero .kv span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}';
class OrionFlowCard extends OrionCockpitCard {
setConfig(config) {
if (!config || !config.total) throw new Error('orion-flow-card: "total" is required');
super.setConfig({ flow: config });
}
getCardSize() { return 9; }
_resized(w) {
const n = w < 620;
if (n !== !!this._narrow) { this._narrow = n; this._render(); }
}
getGridOptions() { return { columns: 12, min_columns: 6 }; }
_render() {
if (!this._hass || !this._config) return;
this.shadowRoot.innerHTML = `<style>${STYLE}${SOLO}</style><ha-card class="solo">${this._flow()}</ha-card>`;
}
}
const ORION_LIFT = new Map();
function orionLiftShots(root) {
  root.querySelectorAll('img.shot.cover').forEach((img) => {
    const apply = (r) => {
      if (!r) return;
      if (r.lift) img.style.setProperty('--shot-lift', r.lift);
      const pv = img.closest('.pv');
      if (pv && r.box) for (const [k, v] of Object.entries(r.box)) pv.style.setProperty(k, v);
    };
    if (ORION_LIFT.has(img.src)) return apply(ORION_LIFT.get(img.src));
    const run = () => {
      let r = { lift: '', box: null };
      try {
        const n = 128; const c = document.createElement('canvas'); c.width = n; c.height = n;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, n, n);
        const d = g.getImageData(0, 0, n, n).data; let sum = 0, cnt = 0, x0 = n, x1 = -1, y0 = n, y1 = -1;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          const i = (y * n + x) * 4; if (d[i + 3] <= 128) continue;
          sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; cnt++;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        const mean = cnt ? sum / cnt : 128;
        r.lift = mean < 110 ? `brightness(${Math.min(4, 140 / Math.max(mean, 20)).toFixed(2)})` : '';
        if (cnt) {
          const pc = (v) => `${(100 * v / n).toFixed(1)}%`;
          const bw = (x1 - x0 + 1) / n, bh = (y1 - y0 + 1) / n, z = Math.min(2.6, 0.9 / Math.max(bw, bh));
          const cx = (x0 + x1 + 1) / 2 / n, cy = (y0 + y1 + 1) / 2 / n;
          r.box = { '--b0': pc(y0), '--b1': pc(n - 1 - y1), '--x0': pc(x0), '--x1': pc(n - 1 - x1),
            '--zt': `scale(${z.toFixed(3)}) translate(${((0.5 - cx) * 100).toFixed(1)}%, ${((0.5 - cy) * 100).toFixed(1)}%)`,
            '--ztb': `scale(${z.toFixed(3)}) translate(${((0.5 - cx) * 100).toFixed(1)}%, ${((0.46 / z + 0.5 - (y1 + 1) / n) * 100).toFixed(1)}%)` };
        }
      } catch (e) { /* image not readable: keep defaults */ }
      ORION_LIFT.set(img.src, r); apply(r);
    };
    if (img.complete && img.naturalWidth) run(); else img.addEventListener('load', run, { once: true });
  });
}
class OrionDeviceCard extends OrionCockpitCard {
setConfig(config) {
if (!config || !(config.entity || config.status)) throw new Error('orion-device-card: "entity" is required');
const kind = config.kind || 'printer';
super.setConfig(kind === 'printer' ? { printer: { ...config, status: config.status || config.entity } } : { device: { ...config, kind } });
}
getCardSize() { return 7; }
_resized(w) {
const d = orionVar('--orion-density');
this._setMode(w < 215 || d === 'phone' ? 'phone' : d !== 'normal' && (w < 290 || d === 'compact') ? 'compact' : 'normal');
this.toggleAttribute('snug', w < 262);
}
getGridOptions() { return { columns: 12, min_columns: 6 }; }
_render() {
if (!this._hass || !this._config) return;
const body = this._config.device ? this._hero(this._config.device) : this._printer();
this.shadowRoot.innerHTML = `<style>${STYLE}${SOLO}</style><ha-card class="solo">${body}</ha-card>`;
orionLiftShots(this.shadowRoot);
}
}
customElements.define('orion-flow-card', OrionFlowCard);
customElements.define('orion-device-card', OrionDeviceCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'orion-flow-card', name: 'Orion Flow', description: 'Glowing live energy flow' }, { type: 'orion-device-card', name: 'Orion Device', description: '3D printer, washing machine or air purifier hero card' });
window.customCards = window.customCards || [];
window.customCards.push({ type: 'orion-cockpit-card', name: 'Orion Cockpit', description: 'Control-room home dashboard in one card' });
const GLOW_COLORS = { amber: '#f5b335', yellow: '#ffe066', orange: '#ffa94d', 'deep-orange': '#ff8a50', red: '#ff6b7a', pink: '#ff8fc8', purple: '#c49bff', 'deep-purple': '#b39dff', indigo: '#8c9eff', blue: '#4cc2ff', 'light-blue': '#7fd4ff', cyan: '#5fe3e3', teal: '#3ddcae', green: '#3ddcae', 'light-green': '#9be37a', lime: '#d4ec6b' };
const GLOW_DOMAIN = { light: '#f5b335', person: '#3ddcae', device_tracker: '#3ddcae', switch: '#5fe3e3', input_boolean: '#5fe3e3', fan: '#3ddcae', script: '#c49bff', media_player: '#4cc2ff', siren: '#ff6b7a', camera: '#4cc2ff' };
const GLOW_ON = ['on', 'home', 'open', 'opening', 'playing', 'running', 'cleaning', 'heat', 'cool', 'heat_cool', 'unlocked', 'active', 'printing', 'recording', 'streaming'];
const ORION_FILTER = { floor: null, area: null, cat: null };
const orionSetFilter = (f) => {
ORION_FILTER.floor = f.floor || null;
ORION_FILTER.area = f.area || null;
ORION_FILTER.cat = f.cat || null;
window.dispatchEvent(new CustomEvent('orion-filter', { detail: { ...ORION_FILTER } }));
};
const orionCandidates = (cfg) => {
const out = new Set();
const walk = (v) => {
if (typeof v === 'string') { if (/^[a-z_]+\.[a-z0-9_]+$/.test(v)) out.add(v); }
else if (Array.isArray(v)) v.forEach(walk);
else if (v && typeof v === 'object') Object.values(v).forEach(walk);
};
walk(cfg);
return [...out];
};
const orionAreaOf = (hass, id) => {
const e = hass.entities && hass.entities[id];
if (!e) return null;
const d = e.device_id && hass.devices ? hass.devices[e.device_id] : null;
return e.area_id || (d && d.area_id) || null;
};
const orionMatch = (hass, ids) => {
if (!ORION_FILTER.floor && !ORION_FILTER.area) return true;
if (!ids.length) return true;
const areas = ids.map((id) => orionAreaOf(hass, id)).filter(Boolean);
if (!areas.length) return true;
return areas.some((a) => {
if (ORION_FILTER.area) return a === ORION_FILTER.area;
return !!(hass.areas && hass.areas[a] && hass.areas[a].floor_id === ORION_FILTER.floor);
});
};
/* --- miniature device drawings for the wide flow layout --- */
function orionMini(kind, c, on) {
const glow = on ? c : '#3c5573';
switch (kind) {
case 'tower':
return `<g fill="none" stroke="${c}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M0 -42 L-20 40 M0 -42 L20 40 M-12 -6 L12 -6 M-16 14 L16 14 M-26 -26 L26 -26 M-12 -6 L16 14 M12 -6 L-16 14 M-20 40 L20 40"/><path d="M-26 -26 v8 M26 -26 v8 M-16 14 v7 M16 14 v7" stroke-width="2"/></g>`;
case 'lamp':
return `<g><path d="M0 -44 V-22" stroke="#8aa0b8" stroke-width="2.5"/><path d="M-30 6 Q-26 -24 0 -24 Q26 -24 30 6 Z" fill="${on ? c : '#5b6b7e'}" stroke="#1a2738" stroke-width="2"/><rect x="-30" y="4" width="60" height="5" rx="2" fill="#2a3a50"/>${on ? `<path d="M-26 9 L-40 42 H40 L26 9 Z" fill="${c}" opacity=".22"/><circle cy="12" r="7" fill="#fff6d6"/>` : '<circle cy="12" r="6" fill="#9aa6b4"/>'}</g>`;
case 'dehumidifier':
return `<g><rect x="-22" y="-40" width="44" height="80" rx="7" fill="#eef1f5" stroke="#c3cad3" stroke-width="2"/><path d="M-22 -33 q0 -7 7 -7 h30 q7 0 7 7 v5 h-44 Z" fill="#1d2129"/><path d="M-16 -36 h32" stroke="#4a515c" stroke-width="1.3"/><circle cx="12" cy="-18" r="2.4" fill="${glow}"/><path d="M-22 12 h44" stroke="#cfd6df" stroke-width="1.5"/><rect x="-17" y="${on ? 24 : 32}" width="34" height="${on ? 12 : 4}" rx="2" fill="${c}" opacity=".35"/>${on ? `<path d="M0 -4 q-6 9 0 13 q6 -4 0 -13 Z" fill="${c}"/>` : ''}</g>`;
case 'printer3d':
return `<g><rect x="-34" y="-36" width="68" height="74" rx="6" fill="#1c222b" stroke="#3a4350" stroke-width="2"/><rect x="-27" y="-26" width="54" height="50" rx="3" fill="${on ? '#2b3644' : '#202833'}" stroke="#56606e" stroke-width="1.5"/>${on ? `<rect x="-27" y="-26" width="54" height="6" fill="${c}" opacity=".55"/>` : ''}<path d="M-16 -12 h32" stroke="#8a97a8" stroke-width="3"/><rect x="-4" y="-10" width="8" height="8" fill="#8a97a8"/><path d="M-20 16 h40" stroke="#6c7684" stroke-width="3"/><rect x="-8" y="8" width="16" height="7" fill="${on ? c : '#4c5664'}"/><rect x="-34" y="30" width="68" height="8" rx="2" fill="#11151b"/></g>`;
case 'charger':
return `<g><rect x="-26" y="-40" width="52" height="78" rx="9" fill="#2b2f36" stroke="#4b525c" stroke-width="2"/><rect x="-17" y="-30" width="34" height="18" rx="3" fill="#0b0f14" stroke="${glow}" stroke-width="1.5"/><text y="-17" text-anchor="middle" font-size="10" font-weight="800" fill="${glow}">${on ? 'W' : '—'}</text>${[-4, 6, 16, 26].map((y) => `<rect x="-13" y="${y}" width="26" height="5" rx="2.5" fill="#0d1116" stroke="#5c6470" stroke-width="1"/>`).join('')}</g>`;
case 'washer':
return `<g><rect x="-30" y="-40" width="60" height="80" rx="6" fill="#eef1f5" stroke="#c3cad3" stroke-width="2"/><path d="M-30 -24 h60" stroke="#cfd6df" stroke-width="1.5"/><rect x="-24" y="-35" width="16" height="6" rx="2" fill="#c9d0d9"/><circle cx="18" cy="-32" r="3.5" fill="${glow}"/><circle cy="10" r="20" fill="#c3cad3"/><circle cy="10" r="15" fill="${on ? '#2d7fd6' : '#5b6d82'}" stroke="#3d4a5a" stroke-width="2"/>${on ? '<path d="M-10 14 q5 -6 10 0 t10 0" stroke="#bfe0ff" stroke-width="2" fill="none"/>' : ''}</g>`;
case 'blanket':
return `<g><path d="M-38 -16 h66 q10 0 10 10 v26 q0 10 -10 10 h-66 Z" fill="#4a3b5e" stroke="#2c2340" stroke-width="2"/><path d="M-38 -28 h62 q10 0 10 10 v6 h-72 Z" fill="#6a5486" stroke="#2c2340" stroke-width="2"/>${[-6, 6, 18].map((y) => `<path d="M-30 ${y} q8 -6 16 0 t16 0 t16 0 t16 0" fill="none" stroke="${on ? c : '#7a6c90'}" stroke-width="2.2"/>`).join('')}<path d="M38 22 q10 6 6 18" fill="none" stroke="#8aa0b8" stroke-width="2"/><rect x="36" y="36" width="12" height="9" rx="2" fill="#1d2129" stroke="${glow}" stroke-width="1.3"/></g>`;
case 'pc':
return `<g><rect x="-22" y="-42" width="44" height="84" rx="4" fill="#15191f" stroke="#3a4350" stroke-width="2"/><rect x="-16" y="-34" width="26" height="68" rx="2" fill="#0b1016" stroke="#56606e" stroke-width="1.2"/>${[-20, 0, 20].map((y) => `<circle cx="-3" cy="${y}" r="7.5" fill="none" stroke="${glow}" stroke-width="2"/><circle cx="-3" cy="${y}" r="2" fill="${glow}"/>`).join('')}<rect x="13" y="-34" width="4" height="12" rx="1.5" fill="${glow}"/></g>`;
default:
return '';
}
}

class OrionGlowCard extends HTMLElement {
setConfig(config) {
if (!config || !config.card) throw new Error('orion-glow-card: "card" is required');
this._config = config;
this.style.display = 'block';
this.style.height = '100%';
this.style.transition = 'opacity .3s';
this._card = null;
this._sig = null;
this.connectedWhileHidden = true;
this._cand = orionCandidates(config.filter_entities || config.card);
this._make();
}
async _make() {
const cfg = this._config.card;
const inline = this._wasInline = this._inline();
let el;
try {
const helpers = window.loadCardHelpers ? await window.loadCardHelpers() : null;
if (!helpers) return;
el = helpers.createCardElement(inline ? { ...cfg, features_position: 'inline' } : cfg);
} catch (e) {
return;
}
if (this._config.card !== cfg || inline !== this._wasInline) return;
el.style.display = 'block';
el.style.height = '100%';
if (this._layout !== undefined) el.layout = this._layout;
if (this._preview !== undefined) el.preview = this._preview;
if (this._hass) el.hass = this._hass;
this._card = el;
this.replaceChildren(el);
this._paint();
this._filter();
this.dispatchEvent(new Event('ll-upgrade'));
}
set hass(hass) {
this._hass = hass;
if (this._card) this._card.hass = hass;
this._paint();
this._filter();
}
set layout(v) {
this._layout = v;
if (this._card) this._card.layout = v;
}
set preview(v) {
this._preview = v;
if (this._card) this._card.preview = v;
}
connectedCallback() {
if (!this._onFilter) this._onFilter = () => this._filter();
window.addEventListener('orion-filter', this._onFilter);
this._filter();
const box = this.closest('.container');
if (box) {
this._ro = new ResizeObserver(() => this._measure());
this._ro.observe(box);
this._measure();
}
}
disconnectedCallback() {
if (this._ro) this._ro.disconnect();
if (this._onFilter) window.removeEventListener('orion-filter', this._onFilter);
}
_filter() {
if (!this._hass || !this._cand) return;
const ids = this._cand.filter((id) => (this._hass.entities && this._hass.entities[id]) || this._hass.states[id]);
const c = this._config.category;
const hide = !orionMatch(this._hass, ids) || !!(ORION_FILTER.cat && c && c !== ORION_FILTER.cat);
if (hide === this.hidden) return;
this.hidden = hide;
this.dispatchEvent(new Event('card-visibility-changed'));
}
_fallbackGrid() {
const t = this._config && this._config.card ? String(this._config.card.type || '') : '';
if (t === 'heading') return { columns: 'full', rows: 'auto', min_columns: 3 };
if (/graph|map|picture|calendar|orion-device|orion-flow/.test(t)) return { columns: 'full' };
return { columns: 6, rows: 1 };
}
getCardSize() { return this._card && this._card.getCardSize ? this._card.getCardSize() : 1; }
_measure() {
const box = this.closest('.container');
if (!box || !box.clientWidth) return;
const units = getComputedStyle(box).gridTemplateColumns.split(' ').length;
const g = { w: box.clientWidth, units, mode: orionModeFor(box.clientWidth) };
const old = this._g;
this._g = g;
this._density();
if (this._config.category && (!old || JSON.stringify(this._fit(old)) !== JSON.stringify(this._fit(g)))) this.dispatchEvent(new Event('card-updated', { bubbles: true, composed: true }));
}
/* phone: small tiles get a smaller font; switches show their control beside the name */
_density() {
const m = this._g ? this._g.mode : orionMode();
if (m === this._dm) return;
this._dm = m;
const v = (k, val) => (val ? this.style.setProperty(k, val) : this.style.removeProperty(k));
const small = m === 'phone';
v('--ha-tile-info-primary-font-size', small ? '12.5px' : m === 'compact' ? '13px' : '');
v('--ha-tile-info-secondary-font-size', small ? '11px' : '');
v('--ha-tile-info-primary-letter-spacing', m === 'normal' ? '' : '0');
if (this._card && this._inline() !== this._wasInline) this._make();
}
_inline() {
const c = this._config.card;
return !!this._config.category && c.type === 'tile' && !!(c.features || []).length && !c.features_position && (this._g ? this._g.mode : orionMode()) === 'phone';
}
/* how many cards fit side by side, as a share of the grid columns the section really has */
_fit(g) {
const cat = this._config.category;
const dev = cat === 'devices';
const min = parseInt(orionVar(dev ? '--orion-device-min' : '--orion-switch-min'), 10);
let per;
if (min > 0) per = Math.floor(g.w / min);
else if (g.mode === 'phone') per = dev ? 2 : 1;
else per = Math.floor(g.w / (g.mode === 'normal' ? 320 : 215));
per = Math.max(1, per);
while (g.units % per) per--;
return { columns: g.units / per, ...(dev ? {} : { rows: g.mode === 'phone' ? 1 : 2 }) };
}
getGridOptions() {
const base = this._config.grid || (this._card && this._card.getGridOptions ? this._card.getGridOptions() : this._fallbackGrid());
if (!this._config.category || String(this._config.card.type) === 'heading') return base;
const w = window.innerWidth;
return { ...base, ...this._fit(this._g || { w, mode: orionMode(), units: w < 700 ? 12 : w < 1300 ? 24 : 48 }) };
}
_paint() {
if (!this._hass || !this._config) return;
const id = this._config.entity || this._config.card.entity;
const s = id ? this._hass.states[id] : null;
const domain = id ? id.split('.')[0] : '';
const st = s ? String(s.state) : '';
const on = GLOW_ON.includes(st);
const away = (domain === 'person' || domain === 'device_tracker') && !!s && !['home', 'unavailable', 'unknown'].includes(st);
const sig = `${st}|${on}|${away}`;
if (sig === this._sig) return;
this._sig = sig;
const name = this._config.color || this._config.card.color;
const c = GLOW_COLORS[name] || (/^#[0-9a-f]{3,8}$/i.test(name || '') ? name : null) || GLOW_DOMAIN[domain] || '#5fe3e3';
const v = (k, val) => (val === null ? this.style.removeProperty(k) : this.style.setProperty(k, val));
v('--ha-card-border-color', on ? c : null);
v('--ha-card-box-shadow', on ? `0 0 18px color-mix(in srgb, ${c} 55%, transparent), 0 0 3px ${c}, inset 0 0 14px color-mix(in srgb, ${c} 18%, transparent)` : null);
v('--ha-card-background', on ? `linear-gradient(160deg, color-mix(in srgb, ${c} 20%, #14304a), #0f2233)` : null);
this.style.opacity = away ? '0.5' : '';
this.style.filter = away ? 'saturate(.4)' : '';
}
}
customElements.define('orion-glow-card', OrionGlowCard);
const FILTER_STYLE = ':host{display:block}.row{display:flex;flex-wrap:wrap;gap:10px}.rooms{margin-top:10px;padding:10px;border-radius:14px;background:#0f1f33aa;border:1px solid #2e4a66}.chip{display:inline-flex;align-items:center;gap:8px;height:42px;padding:0 16px;border-radius:12px;border:1px solid #3c5870;background:linear-gradient(160deg,#18304a,#10202f);color:#cfe0f2;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 0 10px #3fa8e026;transition:box-shadow .2s,border-color .2s}.chip ha-icon{--mdc-icon-size:20px;color:#5fe3e3}.chip:hover{border-color:#5fe3e3aa}.chip.on{border-color:#5fe3e3;color:#fff;background:linear-gradient(160deg,#164a5a,#0f2233);box-shadow:0 0 18px #5fe3e399,0 0 3px #5fe3e3,inset 0 0 14px #5fe3e333}.chip.sm{height:36px;font-size:13px;padding:0 12px}.chip.sm ha-icon{--mdc-icon-size:18px;color:#f5b335}.chip:focus-visible{outline:2px solid #5fe3e3;outline-offset:2px}.top{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px}.top>.row{flex:1 1 auto}.badges{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-left:auto}.badges:empty{display:none}:host{container-type:inline-size}@container (max-width: 1700px){.top>.row{flex-basis:100%}.badges{margin-left:0;justify-content:flex-start;flex-basis:100%}}.sep{width:1px;align-self:stretch;margin:4px 2px;background:#3c5870}.chip.cat ha-icon{color:#f5b335}@container (max-width: 940px){.row{gap:7px}.chip{padding:0 10px;font-size:13px;gap:6px}}@container (max-width: 750px){.top>.row .chip:not(.cat) ha-icon{display:none}}@container (max-width: 560px){.top{gap:8px}.row{gap:6px}.top>.row .chip{flex:1 1 auto;justify-content:center;height:38px;padding:0 8px;font-size:12.5px;gap:6px}.top>.row .chip:not(.cat) ha-icon{display:none}.sep{flex:0 0 100%;height:0;margin:0}.badges{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.rooms{margin-top:8px;padding:8px}}.chip.cat.on{border-color:#f5b335;box-shadow:0 0 18px #f5b33599,0 0 3px #f5b335,inset 0 0 14px #f5b33333;background:linear-gradient(160deg,#4a3a16,#1f1a10)}';
class OrionFilterCard extends HTMLElement {
constructor() {
super();
this.attachShadow({ mode: 'open' });
this.shadowRoot.addEventListener('click', (e) => {
const b = e.composedPath().find((n) => n.dataset && n.dataset.k);
if (!b) return;
const k = b.dataset.k;
const id = b.dataset.id || null;
const cat = ORION_FILTER.cat;
if (k === 'all') orionSetFilter({});
else if (k === 'cat') orionSetFilter({ floor: ORION_FILTER.floor, area: ORION_FILTER.area, cat: cat === id ? null : id });
else if (k === 'floor') orionSetFilter(ORION_FILTER.floor === id && !ORION_FILTER.area ? { cat } : { floor: id, cat });
else if (k === 'floorall') orionSetFilter({ floor: ORION_FILTER.floor, cat });
else orionSetFilter(ORION_FILTER.area === id ? { floor: ORION_FILTER.floor, cat } : { floor: ORION_FILTER.floor, area: id, cat });
});
this._onFilter = () => this._render();
}
setConfig(config) {
this._config = config || {};
this._bEls = null;
}
getCardSize() { return 2; }
getGridOptions() { return { columns: 'full', rows: 'auto' }; }
connectedCallback() {
window.addEventListener('orion-filter', this._onFilter);
this._render();
}
disconnectedCallback() { window.removeEventListener('orion-filter', this._onFilter); }
set hass(hass) {
this._hass = hass;
(this._bEls || []).forEach((b) => { b.hass = hass; });
const sig = JSON.stringify([hass.floors, hass.areas]);
if (sig !== this._sig) {
this._sig = sig;
this._render();
}
}
_render() {
const h = this._hass;
if (!h || !this._config) return;
const f = ORION_FILTER;
const chip = (k, id, name, ic, on, small) => `<button class="chip${on ? ' on' : ''}${small ? ' sm' : ''}" data-k="${k}" data-id="${esc(id || '')}" aria-pressed="${on}"><ha-icon icon="${esc(ic)}"></ha-icon><span>${esc(name)}</span></button>`;
const floors = Object.values(h.floors || {}).sort((a, b) => (b.level ?? 0) - (a.level ?? 0));
let html = chip('all', '', this._config.all_label || 'Όλα', 'mdi:home-city', !f.floor && !f.area && !f.cat);
html += floors.map((fl) => chip('floor', fl.floor_id, fl.name, fl.icon || 'mdi:floor-plan', f.floor === fl.floor_id)).join('');
const cats = this._config.categories || [];
if (cats.length) html += `<span class="sep"></span>${cats.map((c) => chip('cat', c.id, c.name, c.icon || 'mdi:shape', f.cat === c.id).replace('class="chip', 'class="chip cat')).join('')}`;
let rooms = '';
if (f.floor) {
const areas = Object.values(h.areas || {}).filter((a) => a.floor_id === f.floor).sort((a, b) => String(a.name).localeCompare(String(b.name), 'el'));
rooms = `<div class="row rooms">${chip('floorall', '', 'Όλος ο όροφος', 'mdi:select-all', !f.area, true)}${areas.map((a) => chip('area', a.area_id, a.name, a.icon || 'mdi:door', f.area === a.area_id, true)).join('')}</div>`;
}
this.shadowRoot.innerHTML = `<style>${FILTER_STYLE}</style><div class="top"><div class="row">${html}</div><div class="badges"></div></div>${rooms}`;
if (!this._bEls) {
this._bEls = (this._config.badges || []).map((bc) => {
const el = document.createElement('orion-badge');
el.setConfig(bc);
return el;
});
}
const slot = this.shadowRoot.querySelector('.badges');
this._bEls.forEach((el) => {
el.hass = h;
slot.appendChild(el);
});
}
}
customElements.define('orion-filter-card', OrionFilterCard);
window.customCards.push({ type: 'orion-filter-card', name: 'Orion Filter', description: 'Floor and room filter for the cards wrapped in orion-glow-card' });
window.customCards.push({ type: 'orion-glow-card', name: 'Orion Glow', description: 'Wraps any card and makes it glow while its entity is active' });
const MOON = { new_moon: 'mdi:moon-new', waxing_crescent: 'mdi:moon-waxing-crescent', first_quarter: 'mdi:moon-first-quarter', waxing_gibbous: 'mdi:moon-waxing-gibbous', full_moon: 'mdi:moon-full', waning_gibbous: 'mdi:moon-waning-gibbous', last_quarter: 'mdi:moon-last-quarter', waning_crescent: 'mdi:moon-waning-crescent' };
const BADGE_ON = ['home', 'on', 'open', 'playing', 'active'];
class OrionBadge extends HTMLElement {
setConfig(config) {
if (!config.entity && !config.presence) throw new Error('orion-badge: entity or presence is required');
this._config = config;
if (!this.shadowRoot) {
this.attachShadow({ mode: 'open' });
this.addEventListener('click', () => this._tap());
}
this._render();
}
set hass(hass) {
this._hass = hass;
this._render();
}
_tap() {
const c = this._config || {};
const t = c.tap_action || {};
if (t.action === 'navigate' && t.navigation_path) {
history.pushState(null, '', t.navigation_path);
window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
} else if (t.action !== 'none') {
const id = c.entity || (c.presence || [])[0];
if (id) this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: id }, bubbles: true, composed: true }));
}
}
_render() {
if (!this._hass || !this._config || !this.shadowRoot) return;
const c = this._config;
const h = this._hass;
const s = c.entity ? h.states[c.entity] : null;
const domain = c.entity ? c.entity.split('.')[0] : '';
let ic = c.icon;
let label = c.name || '';
let col = c.color;
let on;
if (c.presence) {
on = c.presence.some((id) => BADGE_ON.includes(h.states[id]?.state));
ic = ic || (on ? 'mdi:account' : 'mdi:account-outline');
label = label || (s ? s.attributes.friendly_name : '');
col = col || C.teal;
} else {
on = !bad(s) && (domain === 'weather' || domain === 'sensor' || BADGE_ON.includes(s.state));
const txt = bad(s) ? '—' : h.formatEntityState ? h.formatEntityState(s) : s.state;
if (domain === 'weather') {
ic = ic || (WEATHER[s?.state] || ['mdi:weather-partly-cloudy'])[0];
col = col || C.amber;
} else if (s && MOON[s.state]) {
ic = ic || MOON[s.state];
col = col || C.cyan;
}
ic = ic || s?.attributes.icon || 'mdi:information-outline';
col = col || C.cyan;
label = c.show_name && c.name ? `${c.name}: ${txt}` : c.name && c.show_state === false ? c.name : txt;
}
this.shadowRoot.innerHTML = `<style>
:host{display:inline-flex;min-width:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
.b>span{overflow:hidden;text-overflow:ellipsis;line-height:1.5}
@media (max-width:599px){.b{width:100%;justify-content:center;padding:0 10px 0 8px!important;gap:6px!important;font-size:12px!important}}
.b{max-width:100%;--c:${col};display:inline-flex;align-items:center;gap:8px;height:36px;box-sizing:border-box;padding:0 16px 0 10px;border-radius:18px;background:#1b2639;border:1px solid #33465f;color:#8ea3bd;font:600 13px/1 var(--ha-font-family-body,Roboto,sans-serif);white-space:nowrap;transition:box-shadow .3s,border-color .3s,opacity .3s}
.b.on{color:#fff;border-color:var(--c);background:linear-gradient(180deg,color-mix(in srgb,var(--c) 22%,#1b2639),#1b2639);box-shadow:0 0 14px color-mix(in srgb,var(--c) 60%,transparent),0 0 3px var(--c),inset 0 0 10px color-mix(in srgb,var(--c) 25%,transparent)}
.b.off{opacity:.55}
.b ha-icon{filter:none;flex:none}
.b.on ha-icon{filter:drop-shadow(0 0 4px var(--c))}
</style><span class="b ${on ? 'on' : 'off'}" title="${esc(on ? label : `${label} · εκτός`)}">${icon(ic, on ? col : '#5d7896', 20)}<span>${esc(label)}</span></span>`;
}
}
customElements.define('orion-badge', OrionBadge);
window.customBadges = window.customBadges || [];
window.customBadges.push({ type: 'orion-badge', name: 'Orion Badge', description: 'Glowing badge for weather, moon and presence (any of the listed trackers at home)' });
