import { render } from 'preact';
import { App } from './app';
import { init } from './store';
import './styles.css';

render(<App />, document.getElementById('app')!);
init().catch(err => {
  console.error(err);
  document.getElementById('app')!.innerHTML =
    '<div class="loading">Could not open local storage. Private browsing can block it; try a normal tab.</div>';
});
