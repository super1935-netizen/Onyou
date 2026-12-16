/** 작은 DOM 헬퍼: h('div.cls', {onclick}, children) */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K | `${K}.${string}`,
  props: Record<string, unknown> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name as K);
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2), v as EventListener);
    } else if (k === 'dataset') {
      Object.assign(el.dataset, v);
    } else {
      (el as unknown as Record<string, unknown>)[k] = v;
    }
  }
  for (const c of children) el.append(c);
  return el;
}

export function toast(msg: string): void {
  const el = h('div.toast', { textContent: msg });
  document.body.append(el);
  setTimeout(() => el.classList.add('hide'), 1800);
  setTimeout(() => el.remove(), 2200);
}

export function modal(title: string, body: (Node | string)[], buttons: { label: string; primary?: boolean; onClick?: () => void }[]): void {
  const overlay = h('div.overlay');
  const close = () => overlay.remove();
  const box = h('div.modal', {}, [
    h('h2', { textContent: title }),
    h('div.modal-body', {}, body),
    h(
      'div.modal-buttons',
      {},
      buttons.map((b) =>
        h(b.primary ? 'button.btn.primary' : 'button.btn', {
          textContent: b.label,
          onclick: () => {
            close();
            b.onClick?.();
          },
        }),
      ),
    ),
  ]);
  overlay.append(box);
  document.body.append(overlay);
}

export function floatText(parent: HTMLElement, x: number, y: number, text: string): void {
  const el = h('div.float-text', { textContent: text });
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  parent.append(el);
  setTimeout(() => el.remove(), 900);
}
