'use client';

import { useState } from 'react';
import { shrinkInputFile } from '@/lib/client-image';

/**
 * File input for an image upload. The picture is shrunk in the browser first;
 * if it is still over the limit it is refused here, with a message, instead
 * of letting the request fail at the host.
 */
export function ImageFileInput({
  name,
  maxBytes,
  tooLarge,
  className,
  maxSide = 1600,
}: {
  name: string;
  maxBytes: number;
  tooLarge: string;
  className?: string;
  maxSide?: number;
}) {
  const [error, setError] = useState(false);
  return (
    <>
      <input
        name={name}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        required
        className={className}
        onChange={async (event) => {
          const input = event.currentTarget;
          const file = await shrinkInputFile(input, maxSide);
          const big = Boolean(file && file.size > maxBytes);
          setError(big);
          if (big) input.value = '';
        }}
      />
      {error ? <p className="error-text w-full">{tooLarge}</p> : null}
    </>
  );
}
