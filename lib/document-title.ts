/**
 * Who owns the browser tab's title. A page with a title of its own (the
 * report: it is also the saved PDF's file name) claims it; the header's brand
 * title applies only while nothing has.
 */
let claims = 0;

export function claimDocumentTitle(title: string): () => void {
  const previous = document.title;
  claims++;
  document.title = title;
  return () => {
    claims--;
    document.title = previous;
  };
}

export function setBrandTitle(title: string): void {
  if (claims === 0) document.title = title;
}
