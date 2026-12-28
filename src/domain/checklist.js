import { badRequest } from '../utils/httpError.js';
import { optionalText, requireText } from '../utils/request.js';

const ITEM_TYPES = ['boolean', 'text', 'number'];
const MAX_ITEMS = 100;

export function normalizeTemplateItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) {
    throw badRequest(`Câmpul items trebuie să conțină între 1 și ${MAX_ITEMS} de itemi.`);
  }

  const keys = new Set();
  return items.map((item, index) => {
    const at = `items[${index}]`;
    const key = requireText(item?.key, `${at}.key`, 100);
    if (!/^[a-z0-9_]+$/i.test(key)) {
      throw badRequest(`Câmpul ${at}.key poate conține doar litere, cifre și „_”.`);
    }
    if (keys.has(key)) throw badRequest(`Cheia „${key}” apare de mai multe ori în items.`);
    keys.add(key);

    if (!ITEM_TYPES.includes(item.type)) {
      throw badRequest(`Câmpul ${at}.type trebuie să fie unul dintre: ${ITEM_TYPES.join(', ')}.`);
    }
    if (item.required !== undefined && typeof item.required !== 'boolean') {
      throw badRequest(`Câmpul ${at}.required trebuie să fie true sau false.`);
    }
    return {
      key,
      label: requireText(item.label, `${at}.label`),
      type: item.type,
      required: item.required ?? false,
    };
  });
}

// Coloana answers.value este TEXT, deci valorile sunt aduse la o formă text unică
// (true -> "true"). Fără asta, aceeași inspecție retrimisă ar părea modificată.
function normalizeValue(item, value) {
  if (value === undefined || value === null || value === '') return null;

  if (item.type === 'boolean') {
    if (!['true', 'false'].includes(String(value))) {
      throw badRequest(`Răspunsul „${item.key}” trebuie să fie true sau false.`);
    }
    return String(value);
  }
  if (item.type === 'number') {
    const isNumeric = typeof value === 'number' || (typeof value === 'string' && value.trim());
    if (!isNumeric || !Number.isFinite(Number(value))) {
      throw badRequest(`Răspunsul „${item.key}” trebuie să fie un număr.`);
    }
    return String(Number(value));
  }
  return optionalText(value, `answers.${item.key}`);
}

export function normalizeAnswer(templateItems, answer) {
  const item = templateItems.find((candidate) => candidate.key === answer?.itemKey);
  if (!item) {
    throw badRequest(`Itemul „${answer?.itemKey}” nu există în șablonul inspecției.`);
  }
  return {
    itemKey: item.key,
    value: normalizeValue(item, answer.value),
    photoPath: optionalText(answer.photoPath, 'photoPath', 255),
  };
}

export function normalizeAnswers(templateItems, answers) {
  if (answers === undefined) return [];
  if (!Array.isArray(answers)) throw badRequest('Câmpul answers trebuie să fie o listă.');

  const normalized = answers.map((answer) => normalizeAnswer(templateItems, answer));
  if (new Set(normalized.map((a) => a.itemKey)).size !== normalized.length) {
    throw badRequest('Același item apare de mai multe ori în answers.');
  }
  return normalized;
}

export function missingRequiredKeys(templateItems, answers) {
  const answered = new Set(
    answers.filter((a) => a.value !== null && a.value.trim() !== '').map((a) => a.itemKey)
  );
  return templateItems.filter((i) => i.required && !answered.has(i.key)).map((i) => i.key);
}

// Compară conținutul completat, indiferent de ordine. Un răspuns gol e echivalent cu unul lipsă.
export function sameContent(a, b) {
  const signature = ({ notes, answers }) =>
    JSON.stringify([
      notes || null,
      answers
        .filter((x) => x.value !== null || x.photoPath !== null)
        .map((x) => [x.itemKey, x.value, x.photoPath])
        .sort(([x], [y]) => (x < y ? -1 : 1)),
    ]);
  return signature(a) === signature(b);
}
