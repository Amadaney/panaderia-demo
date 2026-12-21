// Contenido con el que se construye la página. Con Supabase usa lo último publicado; si falla, el de fábrica.
import factory from '../data/contenido.json';
import { clean } from './rules';
import { isDemo, readPublished } from './store';

export const factoryContent = clean(factory);

export async function initialContent() {
  if (isDemo) return factoryContent;
  try {
    return (await readPublished())?.content ?? factoryContent;
  } catch {
    console.warn('No se pudo leer Supabase: la página se construye con el contenido de fábrica.');
    return factoryContent;
  }
}
