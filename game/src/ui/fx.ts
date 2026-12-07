// 视觉特效层：盖章、横幅、骰子、粒子、震屏
import { $, esc, h, sleep } from './dom';
import { tileHTML } from './tiles';

class FX {
  get layer() {
    return $('#fx');
  }
  get stage() {
    return $('#stage');
  }

  shake(power = 6, ms = 320) {
    const st = this.stage;
    st.style.setProperty('--shake', `${power}px`);
    st.classList.remove('shaking');
    void st.offsetWidth;
    st.classList.add('shaking');
    setTimeout(() => st.classList.remove('shaking'), ms);
  }

  flash(color = 'rgba(255,220,140,.35)') {
    const el = h(`<div class="flash" style="background:${color}"></div>`);
    this.layer.appendChild(el);
    setTimeout(() => el.remove(), 500);
  }

  stamp(at: { x: number; y: number }, text: string, tone: 'gold' | 'jade' | 'red' = 'gold') {
    const el = h(`<div class="stamp ${tone}" style="left:${at.x}px;top:${at.y}px">${esc(text)}</div>`);
    this.layer.appendChild(el);
    this.burst(at.x, at.y, 14, tone === 'gold' ? '#f3d27a' : tone === 'red' ? '#ff6b5b' : '#7fe0b0');
    setTimeout(() => el.remove(), 1100);
  }

  floatTile(at: { x: number; y: number }, kind: number, label: string) {
    const el = h(`<div class="float-tile" style="left:${at.x}px;top:${at.y}px">${tileHTML(kind, 'ft')}<span>${esc(label)}</span></div>`);
    this.layer.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  toast(text: string) {
    const el = h(`<div class="toast">${esc(text)}</div>`);
    this.layer.appendChild(el);
    setTimeout(() => el.remove(), 1800);
  }

  async banner(text: string, sub?: string, tone: string = 'gold', who: string | null = null) {
    const el = h(`<div class="banner ${tone}"><div class="bn-inner">${who ? `<small>${esc(who)}</small>` : ''}<b>${esc(text)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div></div>`);
    this.layer.appendChild(el);
    await sleep(1350);
    el.classList.add('out');
    await sleep(250);
    el.remove();
  }

  async dice(d: [number, number], ok: boolean, label: string) {
    const pip = (n: number) => `<div class="die" data-n="${n}">${'<i></i>'.repeat(n)}</div>`;
    const el = h(`<div class="dice-box"><small>${esc(label)}</small><div class="dice-row">${pip(1)}${pip(1)}</div><b></b></div>`);
    this.layer.appendChild(el);
    const dies = el.querySelectorAll('.die');
    for (let i = 0; i < 10; i++) {
      dies.forEach((x) => {
        const n = 1 + Math.floor(Math.random() * 6);
        (x as HTMLElement).dataset.n = String(n);
        x.innerHTML = '<i></i>'.repeat(n);
      });
      await sleep(55 + i * 8);
    }
    dies.forEach((x, i) => {
      (x as HTMLElement).dataset.n = String(d[i]);
      x.innerHTML = '<i></i>'.repeat(d[i]);
    });
    const res = el.querySelector('b')!;
    res.textContent = `${d[0] + d[1]} 点 · ${ok ? '成功！' : '失败…'}`;
    el.classList.add(ok ? 'ok' : 'bad');
    if (ok) this.shake(3);
    await sleep(900);
    el.remove();
  }

  burst(x: number, y: number, n = 24, color = '#f3d27a', spread = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (60 + Math.random() * 140) * spread;
      const el = h(`<i class="spark" style="left:${x}px;top:${y}px;background:${color};--dx:${Math.cos(a) * v}px;--dy:${Math.sin(a) * v}px;--r:${Math.random() * 360}deg"></i>`);
      this.layer.appendChild(el);
      setTimeout(() => el.remove(), 900);
    }
  }

  confetti(n = 80) {
    const colors = ['#f3d27a', '#e0453a', '#3fbf85', '#5b9cf0', '#fff3cf'];
    const W = this.stage.offsetWidth;
    for (let i = 0; i < n; i++) {
      const el = h(
        `<i class="confetti" style="left:${Math.random() * W}px;background:${colors[i % colors.length]};animation-delay:${Math.random() * 0.8}s;--sx:${(Math.random() - 0.5) * 160}px;--rot:${Math.random() * 720}deg"></i>`,
      );
      this.layer.appendChild(el);
      setTimeout(() => el.remove(), 3200);
    }
  }

  pointAt(_id: number | null) {
    const el = document.querySelector('.river .tile.fresh');
    el?.classList.add('ask');
  }
}

export const fx = new FX();
