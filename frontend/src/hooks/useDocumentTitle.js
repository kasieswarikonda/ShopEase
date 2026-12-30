import { useEffect } from 'react';

/** Set the browser tab title for a page. */
export default function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} | ShopEase` : 'ShopEase | Shop smarter, live better';
  }, [title]);
}
