import { approvedSites, listInvalidLines } from '@/consent.ts';

// All in index.html.
const list = document.querySelector('#list') as HTMLTextAreaElement;
const save = document.querySelector('#save') as HTMLButtonElement;
const status = document.querySelector('#status') as HTMLSpanElement;
const errors = document.querySelector('#errors') as HTMLUListElement;

approvedSites.getValue().then((value) => {
  list.value = value;
});
// The prompt's buttons add to the list while this page is open.
approvedSites.watch((value) => {
  list.value = value;
});
list.addEventListener('input', () => {
  status.textContent = '';
});
save.addEventListener('click', async () => {
  const problems = listInvalidLines(list.value);
  errors.replaceChildren(
    ...problems.map((problem) => {
      const item = document.createElement('li');
      item.textContent = problem;
      return item;
    }),
  );
  // Nothing is kept until every line is a pattern.
  if (problems.length > 0) return;
  await approvedSites.setValue(list.value);
  status.textContent = 'Saved';
});
