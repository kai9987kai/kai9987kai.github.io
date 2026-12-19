// Store small parameter sets. Previews are rendered locally when the book opens.
const key = 'digital-lab.sketchbook.v1';
const capacity = 32;
const starters = [
  ['Afterglow', 'helix', 'ember', '18', '38', '-35', '0.75'],
  ['Light well', 'prism', 'iris', '144', '38', '84', '0.5'],
  ['Sea glass', 'knot', 'aurora', '228', '28', '112', '1'],
  ['Solar flare', 'bloom', 'ember', '95', '45', '-108', '0.75'],
  ['Undertow', 'wave', 'iris', '270', '42', '62', '1'],
  ['Ice rings', 'orbit', 'aurora', '114', '30', '-78', '1.25'],
].map(([name, mode, palette, phase, layers, twist, speed]) =>
  ({ name, state: { mode, palette, phase, layers, twist, speed } }));

export function setupBook({ draw, readSketch, save, capture, load }) {
  const opener = document.querySelector('[data-sketchbook]');
  const badge = opener.querySelector('b');
  const book = document.querySelector('#sketchbook');
  const form = book.querySelector('form');
  const nameField = form.querySelector('#sketch-name');
  const choices = book.querySelectorAll('[data-book-list]');
  const count = book.querySelector('[data-book-list=saved] span');
  const list = book.querySelector('ul');
  const template = book.querySelector('template').content.firstElementChild;
  const status = book.querySelector('[role=status]');
  const undo = book.querySelector('[data-undo-remove]');
  const file = book.querySelector('[type=file]');
  const backup = book.querySelector('[data-export-book]');
  const storage = book.querySelector('[data-book-storage]');
  const image = document.createElement('canvas');
  image.width = 400;
  image.height = 240;
  const ctx = image.getContext('2d');
  if (!ctx) return;

  let current;
  let entries = [];
  let temporary = false;
  let section;
  let removed;
  const previews = new WeakMap();

  function preview(state) {
    if (!previews.has(state)) {
      ctx.clearRect(0, 0, image.width, image.height);
      draw(ctx, state);
      previews.set(state, image.toDataURL());
    }
    return previews.get(state);
  }

  function decode(text) {
    const { version, sketches } = JSON.parse(text);
    if (version !== 1 || !Array.isArray(sketches) || sketches.length > capacity) {
      throw new Error('Invalid sketchbook');
    }
    return sketches.map(entry => {
      const state = readSketch(entry.state);
      if (!state || typeof entry.name !== 'string' || !entry.name.trim() ||
          entry.name.length > nameField.maxLength) throw new Error('Invalid sketch');
      return { name: entry.name.trim(), state };
    });
  }

  function encode() {
    return JSON.stringify({ version: 1, sketches: entries });
  }

  function updateCount() {
    badge.hidden = !entries.length;
    badge.textContent = count.textContent = entries.length;
    backup.disabled = !entries.length;
    storage.textContent = temporary
      ? 'This tab only. Export your sketches before closing it.'
      : 'Saved in this browser. Export to keep a copy.';
  }

  function readStorage() {
    try {
      const stored = localStorage.getItem(key);
      entries = stored ? decode(stored) : [];
    } catch {
      // Keep the session usable and avoid overwriting unreadable data.
      temporary = true;
    }
    updateCount();
  }

  function persist() {
    if (!temporary) {
      try {
        localStorage.setItem(key, encode());
      } catch {
        temporary = true;
      }
    }
    updateCount();
  }

  function show(next, message = '') {
    section = next;
    const saved = section === 'saved';
    for (const button of choices) {
      button.setAttribute('aria-pressed', String(button.dataset.bookList === section));
    }
    list.replaceChildren();
    const designs = saved ? entries : starters;
    for (const [index, entry] of designs.entries()) {
      const row = template.cloneNode(true);
      const { name, state } = entry;
      row.querySelector('strong').textContent = name;
      row.querySelector('span').textContent = state.mode + ' · ' + state.palette;
      row.querySelector('img').src = preview(state);
      const apply = row.querySelector('.book-load');
      apply.setAttribute('aria-label', 'Open ' + name);
      apply.addEventListener('click', () => {
        load(state);
        book.close();
      });
      const remove = row.querySelector('.book-remove');
      if (saved) {
        remove.setAttribute('aria-label', 'Remove ' + name);
        remove.addEventListener('click', () => {
          removed = { entry, index };
          entries.splice(index, 1);
          persist();
          show('saved', 'Removed “' + name + '”.');
          undo.focus();
        });
      } else {
        remove.remove();
      }
      list.append(row);
    }
    status.textContent = message || (designs.length
      ? 'Open a sketch to edit it. You can undo the change in Studio.'
      : 'Save your first sketch above or explore the starters.');
    undo.hidden = !removed;
  }

  function add(items) {
    const known = new Set(entries.map(entry => JSON.stringify(entry)));
    const fresh = items.filter(entry => {
      const id = JSON.stringify(entry);
      if (known.has(id)) return false;
      known.add(id);
      return true;
    });
    if (!fresh.length) return show('saved', 'These sketches are already in your book.');
    if (entries.length + fresh.length > capacity) {
      return show('saved', 'The book holds 32 sketches. Export a copy and make space first.');
    }
    // Re-importing a removed sketch also restores it, so don't offer a
    // second copy through the removal undo action.
    if (removed && known.has(JSON.stringify(removed.entry))) removed = null;
    entries.unshift(...fresh);
    persist();
    show('saved', fresh.length > 1 ? 'Added ' + fresh.length + ' sketches.' : 'Added “' + fresh[0].name + '”.');
    nameField.value = '';
  }

  opener.addEventListener('click', () => {
    current = capture();
    form.querySelector('img').src = preview(current);
    nameField.value = '';
    nameField.placeholder = current.mode[0].toUpperCase() + current.mode.slice(1) + ' · ' + current.phase + '°';
    show(entries.length ? 'saved' : 'starters');
    book.showModal();
    book.scrollTop = 0;
  });
  book.querySelector('[data-close-book]').addEventListener('click', () => book.close());
  book.addEventListener('click', event => {
    if (event.target === book) book.close();
  });
  book.addEventListener('close', () => opener.focus({ preventScroll: true }));
  for (const button of choices) button.addEventListener('click', () => show(button.dataset.bookList));
  form.addEventListener('submit', event => {
    event.preventDefault();
    add([{ name: nameField.value.trim() || nameField.placeholder, state: current }]);
  });
  undo.addEventListener('click', () => {
    if (entries.length >= capacity) {
      status.textContent = 'The book is full. Export your sketches to keep a copy.';
      return;
    }
    const { entry, index } = removed;
    removed = null;
    entries.splice(index, 0, entry);
    persist();
    show('saved', 'Restored “' + entry.name + '”.');
    list.children[index].querySelector('.book-load').focus();
  });
  backup.addEventListener('click', () => {
    save(new Blob([encode()], { type: 'application/json' }), 'digital-lab-sketchbook.json');
  });
  book.querySelector('[data-import-book]').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const source = file.files[0];
    file.value = '';
    if (!source) return;
    try {
      if (source.size > 65536) throw new Error('File too large');
      const items = decode(await source.text());
      if (!items.length) throw new Error('Empty file');
      add(items);
    } catch {
      status.textContent = 'Choose a valid Sketchbook JSON export. Your sketches are unchanged.';
    }
  });
  window.addEventListener('storage', event => {
    if ((event.key === key || event.key === null) && !temporary) {
      readStorage();
      removed = null;
      if (book.open) show(section, 'Sketchbook updated in another tab.');
    }
  });
  readStorage();
  opener.hidden = false;
}
