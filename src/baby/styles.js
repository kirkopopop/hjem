// Styles for the baby views. They live inside a shadow root, so hjem's global classes
// can't collide with them; colours, font and radii come from hjem's tokens, which inherit in.
export const STYLES = /* css */ `
:host{display:block;
  --bg:var(--ground); --sunk:var(--ground-2); --line2:var(--line-strong);
  --ink-3:color-mix(in srgb,var(--muted) 70%,var(--faint));
  --scrim:var(--backdrop);
  --night:#1c5cab; --nap:#86b6ef; --bottle:#e2622c; --solid:#1baf7a; --nurse:#7f72d9;
  --nappy:#c98500; --med:#d55181; --growth:#5a4ab8; --mile:#1e6b5c; --bath:#1baf7a; --walk:#6f7c95;
  --band-out:#e4ebf3; --band-in:#cfdcee; --median:#6f7c95;
  --good:var(--success); --good-bg:var(--success-soft); --bad:var(--danger); --bad-bg:var(--danger-soft);
  --warn:color-mix(in srgb,var(--gold) 70%,var(--ink)); --warn-bg:var(--gold-soft); --info:var(--accent-ink); --info-bg:var(--accent-soft);
  --night-a:#173a6e; --night-b:#0e2448;
  font-family:var(--font); color:var(--ink); line-height:1.45; font-size:15px;
}
:host([data-theme="dark"]){
  --night:#4a8fe6; --nap:#2b5a96; --bottle:#e2733f; --solid:#2bb784; --nurse:#9085e9;
  --nappy:#e2a531; --med:#e66f9b; --growth:#9085e9; --mile:#5cc1a8; --walk:#8d99b3;
  --band-out:#1c2a35; --band-in:#243a52; --median:#8d99b3;
  --warn:var(--gold); --night-a:#16305a; --night-b:#0b1a33;
}
*{box-sizing:border-box}
button,input,select,textarea{font:inherit;color:inherit}
button{cursor:pointer}
h1,h2,h3{margin:0;letter-spacing:-.015em;text-wrap:balance}
h2{font-size:18px;font-weight:700}
h3{font-size:15px;font-weight:700}
p{margin:0}
a{color:var(--accent)}
.num,.mono{font-variant-numeric:tabular-nums}
.muted{color:var(--muted)} .faint{color:var(--ink-3)}
.small{font-size:13px}
[hidden]{display:none!important}
:focus-visible{outline:2.5px solid var(--accent);outline-offset:2px;border-radius:8px}

section{display:grid;gap:12px;margin-top:22px}
.sec-head{display:flex;align-items:baseline;justify-content:space-between;gap:4px 12px;flex-wrap:wrap}
.sec-head p{font-size:13px;color:var(--muted);font-weight:500}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-lg);box-shadow:var(--shadow-sm);padding:18px;min-width:0}
.panel h3{margin-bottom:2px}
.panel .sub{font-size:13px;color:var(--muted);margin-bottom:10px;font-weight:500}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}

/* small drawings, and rings with one inside */
.pic{display:block;flex:none}
.sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.dial{position:relative;display:inline-grid;place-items:center;flex:none}
.dial>svg{position:absolute;inset:0}
.dial::before{content:"";position:absolute;inset:5px;border-radius:50%;background:color-mix(in srgb,var(--k) 12%,transparent)}
.dial>:last-child{position:relative}
.dial-track{stroke:color-mix(in srgb,var(--k) 22%,var(--surface))}
.dial-value{stroke:var(--k)}

/* status hero: hjem's dark hero with Home's hills and sky; night blue while asleep */
.hero{position:relative;isolation:isolate;overflow:hidden;display:grid;gap:18px;padding:20px;border-radius:30px;color:var(--hero-ink);background:linear-gradient(170deg,var(--hero-b),var(--hero-a));box-shadow:var(--shadow-md)}
.hero.asleep{--hero-a:var(--night-a);--hero-b:var(--night-b);--hero-glow:#a9c3f3;--hero-muted:#bcc7dc}
.hero-scene{position:absolute;right:0;bottom:0;height:100%;width:auto;z-index:-1}
.scene-glow{fill:var(--peach);opacity:.2} .is-night .scene-glow{fill:var(--hero-glow);opacity:.12}
.scene-far{fill:color-mix(in srgb,var(--hero-a) 88%,var(--hero-glow))} .scene-near{fill:color-mix(in srgb,var(--hero-a) 76%,var(--hero-glow))}
.hero .state{display:flex;align-items:center;gap:16px}
.hero .dial-track{stroke:rgba(255,255,255,.16)}
.hero .dial::before{inset:8px;background:color-mix(in srgb,var(--hero-a) 70%,transparent)}
.hero-ic{display:grid;color:var(--k)} .hero-ic svg{width:34px;height:34px}
.hero .big{font-size:36px;font-weight:650;letter-spacing:-.035em;line-height:1.05;font-variant-numeric:tabular-nums}
.hero-sub{margin-top:2px;font-size:14px;font-weight:500;color:var(--hero-muted)}
.hero-next{margin-top:2px;font-size:14px;font-weight:500}
.since{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px;padding:14px 12px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-lg);box-shadow:var(--shadow-sm)}
.since>div{display:flex;align-items:center;gap:8px;min-width:0}
.since>div>span{display:grid;min-width:0}
.since .l,.since .x{font-size:13px;color:var(--muted);font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.since .x{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.since .v{font-size:15px;font-weight:650;white-space:nowrap;font-variant-numeric:tabular-nums}

.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;background:var(--accent);color:var(--on-accent);border-radius:999px;padding:0 20px;font-weight:700;font-size:15px;min-height:48px;box-shadow:0 4px 14px -6px var(--accent-ring);transition:transform var(--dur-1) var(--ease-out),background-color var(--dur-2)}
.btn:hover:not(:disabled){background:var(--accent-hover)}
.btn:active:not(:disabled){transform:scale(.97)}
.btn.secondary{background:var(--surface);color:var(--ink);border:1.5px solid var(--line2);box-shadow:var(--shadow-xs)}
.btn.secondary:hover:not(:disabled){background:var(--sunken)}
.btn.light{background:#fff;color:#10231f;box-shadow:none}
.btn.light:hover:not(:disabled){background:#eef3f1}
.btn.danger{background:transparent;color:var(--danger);border:1.5px solid var(--danger-line);box-shadow:none}
.btn.ghost{background:transparent;color:var(--ink-2);box-shadow:none}
.btn.ghost:hover:not(:disabled){background:var(--sunken)}
.btn:disabled{opacity:.5;cursor:default}
.btn svg{width:18px;height:18px}

.quick{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.qbtn{display:grid;justify-items:center;gap:4px;padding:10px 4px;border-radius:var(--radius-md);border:0;background:var(--art-bg);font-size:13px;font-weight:600;color:var(--ink);min-height:84px;transition:transform var(--dur-1) var(--ease-out)}
.qbtn:hover{background:color-mix(in srgb,var(--art-bg) 92%,var(--ink))}
.qbtn:active{transform:scale(.96)}

.totals{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.totals>div{display:grid;justify-items:center;text-align:center;align-content:start}
.totals b{margin-top:7px;font-size:15px;font-weight:650;white-space:nowrap}
.totals .l{font-size:13px;font-weight:500;color:var(--ink-2)}
.totals .x{font-size:12.5px;font-weight:500;color:var(--muted)}
.totals + .note{margin-top:12px;text-align:center}

.entries{display:grid}
.entry{display:grid;grid-template-columns:44px 46px 1fr auto;gap:10px;align-items:center;padding:8px 2px;border:0;border-bottom:1px solid var(--line);background:none;text-align:left;width:100%}
.entry:last-child{border-bottom:0}
.entry .t{font-size:13.5px;color:var(--muted);font-weight:500;font-variant-numeric:tabular-nums}
.pics{position:relative;width:46px;height:42px;border-radius:12px;background:var(--art-bg);display:grid;place-items:center}
.pics .pic + .pic{position:absolute;right:-3px;bottom:-3px;width:22px;height:22px;padding:1px;border-radius:8px;background:var(--surface)}
.pics .pic:first-child:not(:last-child){margin:-4px 8px 0 0}
.entry .txt{min-width:0}
.entry .txt b{font-weight:600}
.entry .txt .s{font-size:13px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.entry .by{display:flex;align-items:center;font-size:12px;color:var(--muted);font-weight:500}
.entry .by .avatar{width:22px;height:22px;font-size:11px;font-style:normal}
.daylabel{font-size:15px;font-weight:650;color:var(--ink);padding:20px 0 8px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 10px}
.daybits{display:flex;align-items:center;gap:10px;font-size:13px;font-weight:500;color:var(--ink-2);font-variant-numeric:tabular-nums}
.daybits>span{display:inline-flex;align-items:center;gap:3px}
.h-tools{margin-top:0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.h-tools input[type=date]{width:auto;min-height:44px;padding:4px 14px;font-size:16px}
@media (max-width:640px){.h-tools input[type=date]{width:100%}}
.h-tools .chip-btn .pic{margin-left:-4px}
.empty{padding:22px 8px;text-align:center;color:var(--muted);font-size:14px}
.dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.avatar{width:30px;height:30px;border-radius:50%;display:inline-grid;place-items:center;font-size:13px;font-weight:700;color:#fff;flex:none}

.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip-btn{border:1.5px solid var(--line2);background:var(--surface);border-radius:999px;padding:6px 12px;font-size:14px;font-weight:500;min-height:38px;display:inline-flex;align-items:center;gap:6px;position:relative}
/* a 44px hit area around the smaller chips */
.chip-btn::after{content:"";position:absolute;inset:-5px -2px}
.chip-btn.sm::after{inset:-7px -2px}
.chip-btn[aria-pressed="true"]{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.chip-btn.sm{min-height:34px;padding:4px 10px;font-size:13px}
.chip-btn.more{border-style:dashed;color:var(--accent);font-weight:600}
.tag-row{gap:6px 10px}
/* meal amounts: one row per picked food */
.amts{display:grid;gap:8px}
.amt{display:grid;grid-template-columns:minmax(0,1fr) 92px auto;gap:8px;align-items:center}
.amt-name{font-size:15px;font-weight:600;overflow-wrap:anywhere}
.amt input[type=text]{min-height:44px;padding:8px 12px;text-align:right;font-variant-numeric:tabular-nums}
.amt .seg{flex-wrap:nowrap;padding:2px;border-radius:var(--radius-md)}
.amt .seg button{min-height:38px;padding:0 10px;position:relative}
.amt .seg button::after{content:"";position:absolute;inset:-3px 0}
/* food meals in settings */
.food-meals{display:grid;gap:2px}
.food-meal{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid var(--line)}
.food-meal:last-child{border-bottom:0}
.food-meal b{flex:1;min-width:110px;font-weight:600}
.chip{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;padding:2px 9px;border-radius:999px;white-space:nowrap;line-height:1.6}
.chip::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.chip.good{color:var(--good);background:var(--good-bg)} .chip.warn{color:var(--warn);background:var(--warn-bg)}
.chip.bad{color:var(--bad);background:var(--bad-bg)} .chip.info{color:var(--info);background:var(--info-bg)}
.seg{display:flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:16px;background:var(--ground-2);border:1px solid var(--line)}
.seg button{flex:1 1 auto;min-width:44px;white-space:nowrap;border:0;background:transparent;padding:0 8px;min-height:44px;border-radius:12px;font-size:13.5px;font-weight:600;color:var(--muted)}
.seg button[aria-pressed="true"]{background:var(--surface);color:var(--ink);font-weight:700;box-shadow:var(--shadow-sm)}
:host([data-theme="dark"]) .seg button[aria-pressed="true"]{background:var(--line-strong)}

@media (max-width:640px){.row>.seg{width:100%}}
.field>span:empty{display:none}

/* sheet: same shape as hjem's sheets */
.scrim{position:fixed;inset:0;background:var(--scrim);z-index:40;opacity:0;transition:opacity var(--dur-2);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.scrim.open{opacity:1}
.sheet{position:fixed;left:0;right:0;bottom:0;margin:0 auto;z-index:41;width:100%;max-width:560px;max-height:92dvh;overflow:auto;overscroll-behavior:contain;background:var(--surface);border-radius:28px 28px 0 0;padding:26px 18px calc(18px + var(--safe-bottom));box-shadow:var(--shadow-lg);transform:translateY(100%);transition:transform 340ms var(--ease-out)}
.sheet::before{content:"";position:absolute;top:9px;left:50%;width:44px;height:5px;margin-left:-22px;border-radius:3px;background:var(--line-strong)}
.sheet.open{transform:none}
@media (min-width:640px){
  .sheet{top:50%;bottom:auto;left:50%;right:auto;margin:0;border-radius:28px;padding:22px;border:1px solid var(--line);transform:translate(-50%,-46%);opacity:0;transition:transform var(--dur-3) var(--ease-out),opacity var(--dur-2)}
  .sheet.open{transform:translate(-50%,-50%);opacity:1}
  .sheet::before{display:none}
}
.sheet header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px}
.sheet header h2{display:flex;align-items:center;gap:10px;font-size:21px;letter-spacing:-.02em}
.sheet header .ic{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;background:color-mix(in srgb,var(--k) 15%,transparent);color:var(--k)}
.sheet header .ic svg{width:18px;height:18px}
.sheet header .btn.ghost{min-height:44px;width:44px;padding:0;margin-right:-14px;color:var(--ink)}
.sheet header .btn.ghost svg{width:22px;height:22px}
.field{display:grid;gap:6px;margin-bottom:14px;align-content:start}
.check-row{display:flex;align-items:center;gap:10px;min-height:44px;font-size:14px;font-weight:500;color:var(--ink-2);cursor:pointer}
.check-row input{width:22px;height:22px;margin:0;flex:none}
.field > label,.field > .lbl{font-size:13px;font-weight:600;color:var(--ink-2)}
input[type=text],input[type=number],input[type=date],input[type=time],input[type=datetime-local],select,textarea{border:1.5px solid var(--line2);background:var(--surface);border-radius:var(--radius-md);padding:10px 14px;min-height:48px;width:100%;font-size:16px;font-weight:500}
select{-webkit-appearance:none;appearance:none;padding-right:30px;text-overflow:ellipsis;background:var(--surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none' stroke='%23857f75' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 4.5 6 8l3.5-3.5'/%3E%3C/svg%3E") no-repeat right 11px center}
input:focus,select:focus,textarea:focus{border-color:var(--accent);outline:none;box-shadow:0 0 0 4px var(--accent-ring)}
input[type=checkbox]{accent-color:var(--accent)}
.stepper{display:grid;grid-template-columns:52px 1fr 52px;gap:8px;align-items:center}
.stepper input{text-align:center;font-size:24px;font-weight:700;font-variant-numeric:tabular-nums}
.stepper button{height:52px;border-radius:14px;border:1.5px solid var(--line2);background:var(--sunken);font-size:24px;font-weight:600}
.actions{display:flex;gap:10px;justify-content:space-between;align-items:center;margin-top:6px;flex-wrap:wrap}
.actions .spacer{flex:1}
.err{color:var(--danger);font-size:14px;font-weight:600}

.kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--line);border:1px solid var(--line);border-radius:var(--radius-lg);overflow:hidden;box-shadow:var(--shadow-sm)}
@media (min-width:521px){.kpi:last-child:nth-child(3n+1){grid-column:span 3}.kpi:last-child:nth-child(3n+2){grid-column:span 2}}
@media (max-width:520px){.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.kpi:last-child:nth-child(odd){grid-column:span 2}}
.kpis.rhythm{grid-template-columns:repeat(2,minmax(0,1fr));box-shadow:none;margin:10px 0 14px}
.panel>.rhythm:first-child{margin-top:0}
.kpis.rhythm .kpi{grid-column:auto}
.kpi{background:var(--surface);padding:12px 14px;display:grid;gap:3px;align-content:start}
.kpi .label{font-size:12.5px;color:var(--muted);font-weight:600}
.kpi .val{font-size:24px;font-weight:700;line-height:1.1;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.kpi .val small{font-size:13px;color:var(--muted);margin-left:3px;font-weight:500;letter-spacing:0}
.kpi .delta{font-size:12px;color:var(--ink-3);font-weight:500}

/* targets: where things are, against the band to be in */
.score{display:grid;align-content:start}
.score h3{display:flex;align-items:center;gap:8px;margin:0 0 6px;font-size:16px}
.score .item{display:grid;grid-template-columns:1fr auto;gap:0 12px;padding:12px 0;align-items:baseline}
.score .item + .item{border-top:1px solid var(--line)}
.score .item b{font-weight:600}
.score .now{font-weight:650;text-align:right}
.score .aim{font-size:13px;color:var(--muted);font-weight:500}
.score .item .verdict{text-align:right}
.verdict{font-size:13px;font-weight:600;color:var(--ink-2)}
.verdict.is-good{color:var(--good)} .verdict.is-warn{color:var(--warn)} .verdict.is-bad{color:var(--bad)}
.gauge{--g:var(--accent);grid-column:1/-1;position:relative;height:8px;margin:10px 6px;border-radius:4px;background:var(--ground-2)}
.gauge.is-good,.gauge-dots.is-good{--g:var(--good)} .gauge.is-warn,.gauge-dots.is-warn{--g:var(--gold)} .gauge.is-bad,.gauge-dots.is-bad{--g:var(--bad)}
.gauge-band{position:absolute;top:0;bottom:0;border-radius:4px;min-width:6px;background:color-mix(in srgb,var(--good) 38%,var(--surface))}
.gauge-dot{position:absolute;top:50%;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:var(--g);box-shadow:0 0 0 3px var(--surface)}
.gauge-dots{--g:var(--accent);grid-column:1/-1;display:flex;gap:6px;margin:8px 0}
.gauge-dots i{width:14px;height:14px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--line2)}
.gauge-dots i.on{background:var(--g);box-shadow:none}

.chart{position:relative;width:100%;min-width:0}
.chart svg{display:block;overflow:visible}
.chart text{font-family:var(--font);font-size:11px;font-weight:500;fill:var(--ink-3)}
.chart .lbl-strong{fill:var(--ink);font-weight:700}
.chart .axis{stroke:var(--line2);stroke-width:1}
.chart .grid{stroke:var(--line);stroke-width:1;stroke-dasharray:2 3}
.m-night{fill:var(--night)} .m-nap{fill:var(--nap)} .m-bottle{fill:var(--bottle)} .m-solid{fill:var(--solid)} .m-nurse{fill:var(--nurse)} .m-nappy{fill:var(--nappy)} .m-med{fill:var(--med)} .m-accent{fill:var(--accent)}
.s-night{stroke:var(--night)} .s-nap{stroke:var(--nap)} .s-bottle{stroke:var(--bottle)} .s-solid{stroke:var(--solid)} .s-nurse{stroke:var(--nurse)} .s-nappy{stroke:var(--nappy)} .s-accent{stroke:var(--accent)} .s-ink{stroke:var(--ink-2)}
.ring{stroke:var(--surface);stroke-width:2}
.band-out{fill:var(--band-out)} .band-in{fill:var(--band-in)} .median{stroke:var(--median);stroke-dasharray:4 3;fill:none;stroke-width:1.5}
.ref-band{fill:var(--success-soft)}
.hit{fill:transparent;cursor:pointer}
.xh{stroke:var(--ink-3);stroke-width:1}
.legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12.5px;color:var(--muted);font-weight:500;margin-top:8px}
.legend span{display:inline-flex;align-items:center;gap:6px}
.sw{width:12px;height:12px;border-radius:3px;display:inline-block}
.sw.line{height:3px;border-radius:2px}
.sw.dot{border-radius:50%;width:9px;height:9px}
.sw.dia{width:9px;height:9px;border-radius:2px;transform:rotate(45deg)}
.tip{position:fixed;z-index:60;pointer-events:none;background:#18211f;color:#f3f7f5;font-size:13px;font-weight:500;padding:7px 10px;border-radius:10px;max-width:260px;line-height:1.35;opacity:0;transition:opacity .08s;box-shadow:var(--shadow-md)}
.tip b{font-weight:700}
.tip .t-sub{opacity:.75;font-size:12px}

table{border-collapse:collapse;width:100%;font-size:14px}
th{font-size:11.5px;color:var(--ink-3);font-weight:700;text-align:left;padding:8px;border-bottom:1px solid var(--line)}
td{padding:9px 8px;border-bottom:1px solid var(--line);vertical-align:top;font-variant-numeric:tabular-nums}
tr:last-child td{border-bottom:0}
.tbl-wrap{overflow-x:auto}

.foods{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:14px 6px}
.food{display:grid;justify-items:center;align-content:start;text-align:center;font-size:13px;line-height:1.25}
.food b{margin-top:4px;font-weight:600;overflow-wrap:anywhere}
.food .n{font-size:12.5px;color:var(--muted);font-variant-numeric:tabular-nums}
.allergens{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,140px),1fr));gap:8px}
.allergen{border:1px solid var(--line);background:var(--surface);border-radius:var(--radius);padding:12px;display:grid;justify-items:start;align-content:start;gap:1px}
.allergen.missing{border-style:dashed;background:transparent}
.allergen.missing .pic{opacity:.55;filter:saturate(.4)}
.allergen b{margin-top:6px;font-weight:650}
.allergen span:not(.verdict){font-size:12.5px;color:var(--muted)}

.callout{border-left:3px solid var(--accent);padding:4px 0 4px 12px;font-size:14px}
.note{font-size:13px;color:var(--muted)}

.toast{position:fixed;left:50%;bottom:calc(104px + var(--safe-bottom));transform:translateX(-50%);width:max-content;background:#18211f;color:#f3f7f5;padding:10px 16px;border-radius:999px;font-size:15px;font-weight:600;z-index:70;display:flex;gap:14px;align-items:center;box-shadow:var(--shadow-lg);max-width:calc(100vw - 32px)}
:host([data-theme="dark"]) .toast,:host([data-theme="dark"]) .tip{background:#26332f}
.toast button{background:none;border:0;color:#a3e5d4;font-weight:700;text-decoration:underline;padding:12px 6px;margin:-12px -6px}
@media (min-width:900px){.toast{bottom:32px}}

/* embedded (inside a hjem settings card) */
.embedded .block{padding:16px 0;border-top:1px solid var(--line)}
.embedded .block:first-child{border-top:0;padding-top:4px}
.embedded h3{margin-bottom:2px}
@media (prefers-reduced-motion:reduce){.sheet,.scrim,.tip{transition:none}}

/* bottle amount: a slider under the number */
.range{-webkit-appearance:none;appearance:none;width:100%;height:44px;margin:6px 0 -4px;background:transparent;touch-action:pan-y}
.range::-webkit-slider-runnable-track{height:10px;border-radius:5px;background:linear-gradient(to right,var(--bottle) var(--fill,0%),var(--ground-2) var(--fill,0%));box-shadow:inset 0 0 0 1px var(--line)}
.range::-moz-range-track{height:10px;border-radius:5px;background:var(--ground-2)}
.range::-moz-range-progress{height:10px;border-radius:5px;background:var(--bottle)}
.range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:28px;height:28px;margin-top:-9px;border-radius:50%;background:var(--surface);border:2px solid var(--bottle);box-shadow:0 2px 6px rgba(18,28,26,.22);transition:transform .2s cubic-bezier(.34,1.56,.64,1)}
.range::-moz-range-thumb{width:24px;height:24px;border-radius:50%;background:var(--surface);border:2px solid var(--bottle)}
.range:active::-webkit-slider-thumb{transform:scale(1.18)}
.range:focus-visible{outline:none}
.range:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 4px color-mix(in srgb,var(--bottle) 30%,transparent)}
.range-ticks{display:flex;justify-content:space-between;margin:-2px 2px 8px;font-size:12px;color:var(--ink-3);font-variant-numeric:tabular-nums}
.chip-btn[aria-pressed="true"]{background:var(--bottle);border-color:var(--bottle);color:#fff}
.h-tools .chip-btn[aria-pressed="true"]{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
h1,h2,.big,.hero-big{font-variation-settings:"CRSV" 1}
`;
