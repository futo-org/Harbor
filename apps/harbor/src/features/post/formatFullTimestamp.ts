export function formatFullTimestamp(timestamp: number) {
  const date = new Date(timestamp);
  const timePart = date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  const datePart = date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return `${timePart} · ${datePart}`;
}
