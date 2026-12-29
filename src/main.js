import './styles/main.css';
import { loadCompany } from './data/loadCompany.js';
import { renderCompany, renderError, renderLoading } from './ui/renderCompany.js';

const root = document.querySelector('#app');

async function start() {
  renderLoading(root);
  try {
    renderCompany(root, await loadCompany(import.meta.env.BASE_URL));
  } catch (error) {
    console.error(error);
    renderError(root, error, start);
  }
}

start();
