import './styles/main.css';
import { loadCompany } from './data/loadCompany.js';
import { renderError, renderLoading } from './ui/renderCompany.js';
import { mountHeadquarters } from './ui/headquarters.js';

const root = document.querySelector('#app');
const debug = new URLSearchParams(location.search).has('debug');

async function start() {
  root.classList.remove('is-hq');
  renderLoading(root);
  let data;
  try {
    data = await loadCompany(import.meta.env.BASE_URL);
  } catch (error) {
    console.error(error);
    renderError(root, error, start);
    return;
  }
  const timings = { dataMs: performance.now() };
  await mountHeadquarters(root, data, { debug, timings, buildId: __BUILD_ID__ });
}

start();
