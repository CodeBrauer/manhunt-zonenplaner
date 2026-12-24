import { $, element, loadJson } from './dom.js';
import { createCitySelect } from './select.js';

const SEARCH_URL = 'https://nominatim.openstreetmap.org/search';

const message = (textContent) => element('li', { textContent });

/** The list of community ideas and the free search. onPick(center) gets the chosen place as [lon, lat]. */
export function setUpSearch(ideas, onPick) {
  const showResults = (...items) => $('results').replaceChildren(...items);

  const ideaSelect = createCitySelect($('ideas'), ideas, {
    placeholder: 'Stadt auswählen',
    onChange: (id) => {
      $('query').value = '';
      showResults();
      onPick(ideas.find((city) => city.id === id).center);
    },
  });

  function resultItem({ display_name: name, lat, lon }) {
    const button = element('button', { type: 'button', textContent: name });
    button.onclick = () => {
      showResults();
      $('query').value = name.split(',')[0];
      ideaSelect.clear(true);
      onPick([Number(lon), Number(lat)]);
    };
    return element('li', {}, button);
  }

  $('search').onsubmit = async (event) => {
    event.preventDefault();
    const query = $('query').value.trim();
    if (!query) return;
    showResults(message('Suche …'));
    try {
      const params = new URLSearchParams({
        q: query,
        format: 'jsonv2',
        limit: 5,
        'accept-language': 'de',
      });
      const hits = await loadJson(`${SEARCH_URL}?${params}`);
      if (hits.length) showResults(...hits.map(resultItem));
      else showResults(message('Nichts gefunden. Versuch es mit dem Namen der Stadt.'));
    } catch (error) {
      console.error('Search failed', error);
      showResults(
        message(
          'Die Suche ist gerade nicht erreichbar. Du kannst die Karte auch von Hand verschieben.',
        ),
      );
    }
  };
}
