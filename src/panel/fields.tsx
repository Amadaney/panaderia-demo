// Piezas de formulario que se repiten en todo el panel.
import type { ComponentChildren } from 'preact';
import { useId, useRef, useState } from 'preact/hooks';
import { PhotoError, preparePhoto } from '../lib/photo';
import { say } from '../lib/store';
import type { Bi, Img } from '../lib/types';

export function Field(p: { label: string; help?: string; value: string; onInput: (v: string) => void; type?: 'text' | 'search' | 'date' | 'time' | 'url' | 'email'; max?: number; long?: boolean; inputMode?: 'numeric' | 'decimal' | 'tel'; placeholder?: string }) {
  const id = useId();
  const props = {
    id, value: p.value, maxLength: p.max, placeholder: p.placeholder, inputMode: p.inputMode,
    'aria-describedby': p.help ? `${id}h` : undefined,
    onInput: (e: Event) => p.onInput((e.target as HTMLInputElement).value),
  };
  return (
    <div class="field">
      <label for={id}>{p.label}</label>
      {p.long ? <textarea rows={3} {...props} /> : <input {...props} type={(p.type ?? 'text') as 'text'} />}
      {p.help && <small id={`${id}h`}>{p.help}</small>}
    </div>
  );
}

/** Español siempre a la vista; inglés plegado, porque es opcional. */
export function BiField(p: { label: string; help?: string; value: Bi; onInput: (v: Bi) => void; max: number; long?: boolean }) {
  const missing = !p.value.en.trim() && !!p.value.es.trim();
  return (
    <div class="bi">
      <Field label={p.label} help={p.help} value={p.value.es} max={p.max} long={p.long} onInput={(es) => p.onInput({ ...p.value, es })} />
      <details>
        <summary>En inglés{missing ? ' (falta: se mostrará en español)' : ''}</summary>
        <Field label={`${p.label} en inglés`} value={p.value.en} max={p.max} long={p.long} onInput={(en) => p.onInput({ ...p.value, en })} />
      </details>
    </div>
  );
}

const show = (n: number) => (n ? (Number.isInteger(n) ? String(n) : n.toFixed(2)) : '');

/** Precio: acepta "6,50" y "6.50". Guarda el número y deja escribir con calma. */
export function PriceInput(p: { value: number; onInput: (v: number) => void; label: string; hideLabel?: boolean }) {
  const id = useId();
  const [text, setText] = useState(show(p.value));
  const parsed = (s: string) => Math.round((Number(s.replace(',', '.')) || 0) * 100) / 100;
  // Si el precio cambió por fuera (Deshacer), se actualiza el cuadro.
  const shown = parsed(text) === p.value ? text : show(p.value);
  return (
    <div class={p.hideLabel ? 'field price' : 'field'}>
      <label for={id} class={p.hideLabel ? 'sr' : undefined}>{p.label}</label>
      <div class="money"><span aria-hidden="true">$</span>
        <input id={id} inputMode="decimal" autocomplete="off" value={shown}
          onInput={(e) => {
            const v = (e.target as HTMLInputElement).value.replace(/[^\d.,]/g, '').slice(0, 8);
            setText(v);
            (e.target as HTMLInputElement).value = v;
            p.onInput(parsed(v));
          }} />
      </div>
    </div>
  );
}

/** `state`: palabra corta bajo el interruptor cuando el nombre ya se lee al lado. */
export function Switch(p: { label: string; on: boolean; onChange: (v: boolean) => void; state?: string }) {
  return (
    <label class={p.state ? 'switch switch--mini' : 'switch'}>
      <input type="checkbox" role="switch" checked={p.on} onChange={(e) => p.onChange((e.target as HTMLInputElement).checked)} />
      <i aria-hidden="true" />
      <span class={p.state ? 'sr' : undefined}>{p.label}</span>
      {p.state && <small aria-hidden="true">{p.state}</small>}
    </label>
  );
}

export function Thumb({ img }: { img: Img | null }) {
  return <span class="thumb">{img && <img src={img.small ?? img.src} alt="" class={img.cutout ? 'cutout' : 'cover'} />}</span>;
}

export function Photo(p: { label: string; value: Img | null; upload: (b: Blob, cutout: boolean) => Promise<Img>; onChange: (v: Img | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const { blob, cutout } = await preparePhoto(file);
      p.onChange(await p.upload(blob, cutout));
    } catch (e) {
      setError(e instanceof PhotoError ? e.message : say(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div class="field">
      <span class="label">{p.label}</span>
      <div class="photo">
        <Thumb img={p.value} />
        <div>
          <input ref={input} type="file" accept="image/*" hidden onChange={(e) => void pick((e.target as HTMLInputElement).files?.[0])} />
          <button type="button" class="b" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Preparando…' : p.value ? 'Cambiar foto' : 'Elegir foto'}</button>
          {p.value && <button type="button" class="b b--text" onClick={() => p.onChange(null)}>Quitar</button>}
          <small>Sirve la foto del celular, tal como sale. En la web sale redonda, como un plato. Si no tiene fondo, se ve el pan recortado.</small>
        </div>
      </div>
      {error && <p class="bad" role="alert">{error}</p>}
    </div>
  );
}

export function Moves({ i, n, name, move }: { i: number; n: number; name: string; move: (to: number) => void }) {
  return (
    <span class="moves">
      <button type="button" class="ico" disabled={i === 0} aria-label={`Subir ${name}`} onClick={() => move(i - 1)}>↑</button>
      <button type="button" class="ico" disabled={i === n - 1} aria-label={`Bajar ${name}`} onClick={() => move(i + 1)}>↓</button>
    </span>
  );
}

export function Card({ title, children }: { title: string; children: ComponentChildren }) {
  return <section class="box"><h2>{title}</h2>{children}</section>;
}

export const moved = <T,>(list: T[], from: number, to: number) => {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};
export const swap = <T extends { id: string }>(list: T[], item: T) => list.map((x) => (x.id === item.id ? item : x));
export const newId = () => crypto.randomUUID().slice(0, 8);
