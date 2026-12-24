import TomSelect from 'tom-select/base';
import dropdownInput from 'tom-select/plugins/dropdown_input/plugin.js';
import 'tom-select/dist/css/tom-select.css';
import './select.css';
import { GROUPS } from './config.js';
import { element, seasonBadge } from './dom.js';

TomSelect.define('dropdown_input', dropdownInput);

/** Turn a <select> into a searchable list of cities, grouped by region. The search also finds countries. */
export function createCitySelect(select, cities, { placeholder = '', onChange }) {
  const control = new TomSelect(select, {
    plugins: ['dropdown_input'],
    options: cities.map(({ id, name, country, group }) => ({
      value: id,
      text: name,
      country,
      group,
    })),
    optgroups: Object.entries(GROUPS).map(([value, label]) => ({ value, label })),
    optgroupField: 'group',
    lockOptgroupOrder: true,
    searchField: ['text', 'country'],
    sortField: [{ field: '$score' }, { field: '$order' }],
    maxItems: 1,
    maxOptions: null,
    placeholder,
    onChange: (id) => {
      if (id) onChange(id);
    },
    // The search field takes the focus after this event and would scroll the list away again.
    onDropdownOpen: (dropdown) => setTimeout(() => dropdown.scrollIntoView({ block: 'nearest' })),
    render: {
      option: ({ value, text, country }) =>
        element(
          'div',
          {},
          element('span', { textContent: text }),
          ...seasonBadge(value),
          element('small', { textContent: country }),
        ),
      item: ({ value, text }) =>
        element('div', {}, element('span', { textContent: text }), ...seasonBadge(value)),
      no_results: () =>
        element('div', {
          className: 'no-results',
          textContent: 'Diese Stadt ist nicht in der Liste.',
        }),
    },
  });
  select.ariaHidden = 'true';
  control.control_input.placeholder = 'Stadt oder Land suchen';
  control.control_input.setAttribute('aria-label', 'Stadt oder Land suchen');
  return control;
}
