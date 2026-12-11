/**
 * 旧版 WebView（Chrome < 84，常见于电视）的 el.animate() 返回的动画没有 finished Promise，
 * 代码里 await anim.finished 会直接抛错、整局卡住。这里补一个：动画结束或被取消时 resolve。
 */
export function patchAnimationFinished() {
  if (typeof document === 'undefined' || typeof Element === 'undefined' || !Element.prototype.animate) return;
  let probe: Animation;
  try { probe = document.createElement('i').animate([{ opacity: 1 }, { opacity: 1 }], 1); } catch { return; }
  if ('finished' in probe) return;
  const proto = Object.getPrototypeOf(probe);
  const key = '__smFinished';
  Object.defineProperty(proto, 'finished', {
    configurable: true,
    get(this: Animation & { [key]?: Promise<Animation> }) {
      if (this[key]) return this[key];
      const anim = this;
      this[key] = new Promise<Animation>((resolve) => {
        let done = false;
        const end = () => { if (!done) { done = true; resolve(anim); } };
        const prev = anim.onfinish;
        anim.onfinish = function (this: Animation, ev: AnimationPlaybackEvent) { if (prev) prev.call(this, ev); end(); };
        // 兜底：被 cancel 或旧内核不触发 onfinish 时，靠轮询 playState 结束
        const poll = () => {
          if (done) return;
          const st = anim.playState as string;
          if (st === 'finished' || st === 'idle') end();
          else window.setTimeout(poll, 100);
        };
        window.setTimeout(poll, 100);
      });
      return this[key];
    },
  });
}
