import { CONTACT_EMAIL, REPORT_URL, REPO_URL } from './config.js';
import { $, copyText } from './dom.js';

const TITLE = 'Fehlerbericht Manhunt Zonenplaner';

/** The ways to report a failed calculation. getDetails() returns the error message and the area in km². */
export function setUpReport(getDetails) {
  const reportText = () => {
    const { message, area } = getDetails();
    return [
      TITLE,
      `Fehler: ${message}`,
      `Fläche: ${Math.round(area)} km²`,
      `Plan: ${location.href}`,
      `Zeit: ${new Date().toISOString()}`,
      `Browser: ${navigator.userAgent}`,
    ].join('\n');
  };

  $('copy-report').onclick = () =>
    copyText($('copy-report'), reportText(), {
      done: 'Fehlerbericht kopiert',
      failed: 'Kopieren nicht möglich',
    });

  // The links get their text on the click, because the report contains the current time and plan.
  $('mail-report').onclick = () => {
    const body = reportText().replaceAll('\n', '\r\n');
    $('mail-report').href =
      `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(TITLE)}&body=${encodeURIComponent(body)}`;
  };

  $('issue-report').hidden = !REPO_URL;
  $('issue-report').href = `${REPO_URL}/issues/new`;
  $('issue-report').onclick = () => {
    const params = new URLSearchParams({ title: 'Berechnung schlägt fehl', body: reportText() });
    $('issue-report').href = `${REPO_URL}/issues/new?${params}`;
  };

  $('report-link').hidden = !REPORT_URL;
  $('report-link').href = REPORT_URL;
}
