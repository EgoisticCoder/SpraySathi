document.getElementById('sourceSearch').addEventListener('submit', async (event) => {
  event.preventDefault();
  const query = document.getElementById('sourceQuery').value.trim();
  const output = document.getElementById('searchResults');
  if (!query) return;
  output.textContent = 'Searching public references…';
  try {
    const response = await fetch('./api/search?q=' + encodeURIComponent(query));
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Search is not available. Check the printed product label.');
    output.replaceChildren();
    const note = document.createElement('p');
    note.className = 'search-note';
    note.textContent = data.notice;
    output.append(note);
    for (const item of data.results) {
      const card = document.createElement('article');
      card.className = 'search-result';
      const link = document.createElement('a');
      link.href = item.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = item.title || item.url;
      const summary = document.createElement('p');
      summary.textContent = item.content;
      card.append(link, summary);
      output.append(card);
    }
    if (!data.results.length) output.append(document.createTextNode('No public reference links were found.'));
  } catch (error) {
    output.replaceChildren();
    const message = document.createElement('p');
    message.className = 'search-error';
    message.textContent = error.message;
    output.append(message);
  }
});
