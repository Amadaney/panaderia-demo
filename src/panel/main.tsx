import { render } from 'preact';
import { App } from './App';

const root = document.getElementById('panel')!;
root.replaceChildren();
render(<App />, root);
