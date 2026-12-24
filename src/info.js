import './fonts.js';
import './info.css';
import { REPORT_URL, REPO_URL } from './config.js';
import { $ } from './dom.js';

const LINKS = {
  report: { base: REPORT_URL, path: '' },
  issues: { base: REPO_URL, path: '/issues/new' },
  source: { base: REPO_URL, path: '' },
};

for (const [id, { base, path }] of Object.entries(LINKS)) {
  $(id).hidden = !base;
  $(`${id}-link`).href = `${base}${path}`;
}
