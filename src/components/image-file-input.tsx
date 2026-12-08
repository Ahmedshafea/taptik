'use client';

import { useState } from 'react';

/**
 * File input for an image upload that refuses files over the limit in the
 * browser, with a message, instead of letting the request fail at the host.
 */
export function ImageFileInput({ name, maxBytes, tooLarge, className }: { name: string; maxBytes: number; tooLarge: string; className?: string }) {
  const [error, setError] = useState(false);
  return (
    <>
      <input
        name={name}
        type="file"
        accept="image/png,image/jpeg"
        required
        className={className}
        onChange={(event) => {
          const file = event.target.files?.[0];
          const big = Boolean(file && file.size > maxBytes);
          setError(big);
          if (big) event.target.value = '';
        }}
      />
      {error ? <p className="error-text w-full">{tooLarge}</p> : null}
    </>
  );
}
